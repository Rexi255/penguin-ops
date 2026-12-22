// `ping` from iputils 20240905 and `traceroute` 2.1.6, for the hosts that the network of the
// model knows. Without `-c`, `ping` runs until Ctrl+C, which the game does not simulate.

import type { CommandInvocation } from "../command-registry";
import type { CommandResult } from "../interpreter";
import type { OptionSpec } from "../options";
import { ENDLESS } from "./head-tail";
import { isIpv4, NetworkView, type Reachability, variedTime } from "./network-names";
import { defineUsageCommand, flag, notSimulated, withValue } from "./system-options";

const NO_REPLY = 1;
const ERROR = 2;

/** The bytes of an ICMP and of an IPv4 header. */
const ICMP_HEADER = 8;
const IP_HEADER = 20;

/** The samples that the statistics of a quiet run count at most. */
const MAX_SAMPLES = 1000;

type PingOption =
  | ("ipv4" | "count" | "interval" | "numeric" | "quiet" | "size" | "timeout" | "deadline")
  | "unsimulated";

const pingFlag = (short: string): OptionSpec<PingOption> => flag("unsimulated", short, "");
const pingValue = (short: string): OptionSpec<PingOption> => withValue("unsimulated", short, "");

const PING_USAGE = `
Usage
  ping [options] <destination>

Options:
  <destination>      DNS name or IP address
  -a                 use audible ping
  -A                 use adaptive ping
  -B                 sticky source address
  -c <count>         stop after <count> replies
  -C                 call connect() syscall on socket creation
  -D                 print timestamps
  -d                 use SO_DEBUG socket option
  -e <identifier>    define identifier for ping session, default is random for
                     SOCK_RAW and kernel defined for SOCK_DGRAM
                     Imply using SOCK_RAW (for IPv4 only for identifier 0)
  -f                 flood ping
  -h                 print help and exit
  -H                 force reverse DNS name resolution (useful for numeric
                     destinations or for -f), override -n
  -I <interface>     either interface name or address
  -i <interval>      seconds between sending each packet
  -L                 suppress loopback of multicast packets
  -l <preload>       send <preload> number of packages while waiting replies
  -m <mark>          tag the packets going out
  -M <pmtud opt>     define path MTU discovery, can be one of <do|dont|want|probe>
  -n                 no reverse DNS name resolution, override -H
  -O                 report outstanding replies
  -p <pattern>       contents of padding byte
  -q                 quiet output
  -Q <tclass>        use quality of service <tclass> bits
  -s <size>          use <size> as number of data bytes to be sent
  -S <size>          use <size> as SO_SNDBUF socket option value
  -t <ttl>           define time to live
  -U                 print user-to-user latency
  -v                 verbose output
  -V                 print version and exit
  -w <deadline>      reply wait <deadline> in seconds
  -W <timeout>       time to wait for response

IPv4 options:
  -4                 use IPv4
  -b                 allow pinging broadcast
  -R                 record route
  -T <timestamp>     define timestamp, can be one of <tsonly|tsandaddr|tsprespec>

IPv6 options:
  -6                 use IPv6
  -F <flowlabel>     define flow label, default is random
  -N <nodeinfo opt>  use IPv6 node info query, try <help> as argument

For more details see ping(8).
`;

export const ping = defineUsageCommand<PingOption>({
  name: "ping",
  options: [
    flag("ipv4", "4", ""),
    withValue("count", "c", ""),
    withValue("interval", "i", ""),
    flag("numeric", "n", ""),
    flag("quiet", "q", ""),
    withValue("size", "s", ""),
    withValue("timeout", "W", ""),
    withValue("deadline", "w", ""),
    ...[
      "6",
      "a",
      "A",
      "b",
      "B",
      "C",
      "d",
      "D",
      "f",
      "h",
      "H",
      "L",
      "O",
      "r",
      "R",
      "U",
      "v",
      "V",
    ].map(pingFlag),
    ...["e", "F", "I", "l", "m", "M", "N", "p", "Q", "S", "t", "T"].map(pingValue),
  ],
  simulated: ["ipv4", "count", "interval", "numeric", "quiet", "size", "timeout"],
  usageErrorStatus: ERROR,
  usage: () => PING_USAGE,
  run: runPing,
});

function runPing(invocation: CommandInvocation<PingOption>): CommandResult {
  const { world, session, clock, name, options, operands, stdout, stderr } = invocation;
  const fail = (message: string, exitStatus: number): CommandResult => {
    stderr(`${name}: ${message}\n`);
    return { exitStatus };
  };
  const has = (id: PingOption) => options.some((option) => option.id === id);
  const value = (id: PingOption) => options.findLast((option) => option.id === id)?.argument;

  const counts = [
    ["count", 1, "9223372036854775807"],
    ["size", 0, "127992"],
  ] as const;
  for (const [id, minimum, maximum] of counts) {
    const text = value(id);
    if (text !== undefined && !/^-?\d+$/u.test(text)) {
      return fail(`invalid argument: '${text}'`, NO_REPLY);
    }
    if (text !== undefined && (Number(text) < minimum || Number(text) > Number(maximum))) {
      const range = `${String(minimum)} <= value <= ${maximum}`;
      return fail(`invalid argument: '${text}': out of range: ${range}`, NO_REPLY);
    }
  }
  const interval = Number(value("interval") ?? "1");
  const timeout = Number(value("timeout") ?? "10");
  if (Number.isNaN(interval) || interval < 0) {
    return fail(`bad timing interval: ${value("interval") ?? ""}`, NO_REPLY);
  }
  if (interval < 0.002 && session.credentials.uid !== 0) {
    return fail(
      "cannot flood, minimal interval for user must be >= 2 ms, use -i 0.002 (or higher)",
      ERROR,
    );
  }
  if (Number.isNaN(timeout) || timeout < 0) {
    return fail(`bad linger time: ${value("timeout") ?? ""}`, NO_REPLY);
  }
  const [target] = operands;
  if (target === undefined) {
    return fail("usage error: Destination address required", NO_REPLY);
  }
  if (operands.length > 1) {
    // More operands are the hops of a source route.
    return notSimulated(operands[1] ?? "");
  }

  const view = new NetworkView(world, session, clock.now());
  const resolved = view.resolve(target);
  if (resolved === undefined) {
    return fail(`${target}: Name or service not known`, ERROR);
  }
  const address6 = has("ipv4") ? undefined : resolved.address6;
  const address = address6 ?? resolved.address;
  const reach: Reachability = view.reach(resolved.address);
  if (reach.kind === "network-unreachable") {
    return fail("connect: Network is unreachable", ERROR);
  }
  const countText = value("count");
  if (countText === undefined) {
    // It would run until Ctrl+C.
    return ENDLESS;
  }

  const count = Number(countText);
  const size = Number(value("size") ?? "56");
  const total =
    address6 === undefined ? `(${String(size + ICMP_HEADER + IP_HEADER)}) bytes of` : "";
  stdout(
    `PING ${target} (${address}) ${String(size)}${total} data${total === "" ? " bytes" : "."}\n`,
  );
  const quiet = has("quiet");
  const elapsed = Math.round((count - 1) * (interval * 1000 + 1.4));
  const summary = (received: number, errors: number) => {
    const loss = received === 0 ? 100 : 0;
    const errorText = errors === 0 ? "" : `+${String(errors)} errors, `;
    return (
      `\n--- ${target} ping statistics ---\n` +
      `${countText} packets transmitted, ${String(received)} received, ` +
      `${errorText}${String(loss)}% packet loss, time ${String(elapsed)}ms\n`
    );
  };

  switch (reach.kind) {
    case "answers": {
      const reverse = isIpv4(target) || has("numeric") ? undefined : view.nameOf(resolved.address);
      const from = reverse === undefined ? address : `${reverse} (${address})`;
      const times: number[] = [];
      for (let packet = 1; packet <= count; packet++) {
        if (packet > MAX_SAMPLES && quiet) {
          break;
        }
        const time = variedTime(reach.roundTrip, packet);
        times.push(time);
        if (!quiet) {
          stdout(
            `${String(size + ICMP_HEADER)} bytes from ${from}: icmp_seq=${String(packet)} ` +
              `ttl=${String(reach.ttl)} time=${timeText(time)} ms\n`,
          );
        }
      }
      stdout(`${summary(count, 0)}${statistics(times)}\n`);
      return { exitStatus: 0 };
    }
    case "host-unreachable": {
      if (!quiet) {
        for (let packet = 1; packet <= count; packet++) {
          stdout(
            `From ${view.ownAddress() ?? address} icmp_seq=${String(packet)} Destination Host Unreachable\n`,
          );
        }
      }
      const pipe = count === 1 ? "" : `pipe ${String(Math.min(count, 4))}`;
      stdout(`${summary(0, count)}${pipe}\n`);
      return { exitStatus: NO_REPLY };
    }
    case "silent":
      stdout(`${summary(0, 0)}\n`);
      return { exitStatus: NO_REPLY };
  }
}

/** Three digits after the point below 1 ms, two below 10 ms, one below 100 ms. */
function timeText(time: number): string {
  return time.toFixed(time < 1 ? 3 : time < 10 ? 2 : time < 100 ? 1 : 0);
}

function statistics(times: readonly number[]): string {
  const average = times.reduce((sum, time) => sum + time, 0) / times.length;
  const deviation = Math.sqrt(
    times.reduce((sum, time) => sum + (time - average) ** 2, 0) / times.length,
  );
  const numbers = [Math.min(...times), average, Math.max(...times), deviation];
  return `rtt min/avg/max/mdev = ${numbers.map((number) => number.toFixed(3)).join("/")} ms`;
}

type TracerouteOption = "ipv4" | "numeric" | "max-hops" | "queries" | "wait" | "unsimulated";

const TRACEROUTE_OPTIONS: readonly OptionSpec<TracerouteOption>[] = [
  flag("ipv4", "4", ""),
  flag("numeric", "n", ""),
  withValue("max-hops", "m"),
  withValue("queries", "q"),
  withValue("wait", "w"),
  ...["6", "d", "e", "F", "I", "T", "U", "V", "A", "r"].map((short) =>
    flag("unsimulated" as const, short, ""),
  ),
  ...["f", "g", "i", "l", "M", "N", "O", "p", "P", "s", "t", "z"].map((short) =>
    withValue("unsimulated" as const, short, ""),
  ),
  ...["help", "version", "icmp", "tcp", "udp", "mtu", "back"].map((long) =>
    flag("unsimulated" as const, undefined, long),
  ),
];

export const traceroute = defineUsageCommand<TracerouteOption>({
  name: "traceroute",
  options: TRACEROUTE_OPTIONS,
  simulated: ["ipv4", "numeric", "max-hops", "queries", "wait"],
  usageErrorStatus: ERROR,
  usage: () => "",
  run: runTraceroute,
});

function runTraceroute(invocation: CommandInvocation<TracerouteOption>): CommandResult {
  const { world, session, clock, options, operands, stdout, stderr } = invocation;
  const value = (id: TracerouteOption) => options.findLast((option) => option.id === id)?.argument;
  const maxHops = Number(value("max-hops") ?? "30");
  const queries = Number(value("queries") ?? "3");
  if (!Number.isInteger(maxHops) || maxHops < 1 || maxHops > 255) {
    stderr(maxHops > 255 ? "max hops cannot be more than 255\n" : "first hop out of range\n");
    return { exitStatus: ERROR };
  }
  if (!Number.isInteger(queries) || queries < 1 || queries > 10) {
    stderr("no more than 10 probes per hop\n");
    return { exitStatus: ERROR };
  }
  const [target, ...more] = operands;
  if (target === undefined) {
    return notSimulated("--help");
  }
  if (more.length > 0) {
    return notSimulated(more[0] ?? "");
  }
  const view = new NetworkView(world, session, clock.now());
  const address = view.resolve(target)?.address;
  if (address === undefined) {
    const position = String(invocation.args.indexOf(target) + 1);
    stderr(
      `${target}: Name or service not known\n` +
        `Cannot handle "host" cmdline arg \`${target}' on position ${position} (argc ${String(invocation.args.length)})\n`,
    );
    return { exitStatus: ERROR };
  }
  const reach = view.reach(address);
  if (reach.kind === "network-unreachable") {
    stderr("connect: Network is unreachable\n");
    return { exitStatus: NO_REPLY };
  }
  const numeric = options.some((option) => option.id === "numeric");
  const label = (hop: string, name: string | undefined) =>
    numeric ? hop : `${name ?? hop} (${hop})`;
  const silent = " *".repeat(queries);
  const probes = (time: number, hop: number, mark = "") =>
    Array.from(
      { length: queries },
      (_, probe) => `  ${variedTime(time, hop + probe).toFixed(3)} ms${mark}`,
    ).join("");

  stdout(`traceroute to ${target} (${address}), ${String(maxHops)} hops max, 60 byte packets\n`);
  const lines = view
    .hopsTo(address)
    .map((hop, index) =>
      hop.address === undefined
        ? silent
        : ` ${label(hop.address, hop.name ?? view.nameOf(hop.address))}${probes(hop.roundTrip, index)}`,
    );
  switch (reach.kind) {
    case "answers":
      lines.push(
        ` ${label(address, view.nameOf(address))}${probes(reach.roundTrip, lines.length)}`,
      );
      break;
    case "host-unreachable":
      lines.push(` ${label(view.ownAddress() ?? "", view.host.name)}${probes(3061, 0, " !H")}`);
      break;
    case "silent":
      while (lines.length < maxHops) {
        lines.push(silent);
      }
      break;
  }
  stdout(
    lines
      .slice(0, maxHops)
      .map((line, index) => `${String(index + 1).padStart(2)} ${line}\n`)
      .join(""),
  );
  return { exitStatus: 0 };
}
