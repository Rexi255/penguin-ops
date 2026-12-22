// `host` and `nslookup` from BIND 9.20: they ask the DNS server about a name or an address. Unlike
// `ping` they do not read `/etc/hosts`. The game knows the record types A, AAAA, MX and PTR, and
// only the server of `/etc/resolv.conf`.

import type { CommandInvocation, RegisteredCommand } from "../command-registry";
import type { NetworkHost } from "../host-system";
import type { CommandContext, CommandResult } from "../interpreter";
import type { OptionSpec } from "../options";
import { TERMINAL_INPUT } from "./head-tail";
import { isIpv4, NetworkView } from "./network-names";
import { defineUsageCommand, flag, notSimulated, withValue } from "./system-options";

const FAILURE = 1;
const NO_SERVER = ";; no servers could be reached\n";

type RecordType = "A" | "AAAA" | "MX" | "PTR";
const RECORD_TYPES: readonly RecordType[] = ["A", "AAAA", "MX", "PTR"];

function readRecordType(text: string): RecordType | undefined {
  return RECORD_TYPES.find((type) => type === text.toUpperCase());
}

/** `77.148.89.130.in-addr.arpa`: the name of the PTR record of `address`. */
function reverseName(address: string): string {
  return `${address.split(".").reverse().join(".")}.in-addr.arpa`;
}

type HostOption = "type" | "ipv4" | "unsimulated";

const HOST_OPTIONS: readonly OptionSpec<HostOption>[] = [
  withValue("type", "t", ""),
  flag("ipv4", "4", ""),
  ...["6", "a", "A", "C", "d", "h", "i", "l", "p", "r", "s", "T", "U", "v", "V", "w"].map((short) =>
    flag("unsimulated" as const, short, ""),
  ),
  ...["c", "m", "N", "R", "W"].map((short) => withValue("unsimulated" as const, short, "")),
];

const HOST_USAGE = `Usage: host [-aCdilrTvVw] [-c class] [-N ndots] [-t type] [-W time]
            [-R number] [-m flag] [-p port] hostname [server]
       -a is equivalent to -v -t ANY
       -A is like -a but omits RRSIG, NSEC, NSEC3
       -c specifies query class for non-IN data
       -C compares SOA records on authoritative nameservers
       -d is equivalent to -v
       -l lists all hosts in a domain, using AXFR
       -m set memory debugging flag (trace|record|usage)
       -N changes the number of dots allowed before root lookup is done
       -p specifies the port on the server to query
       -r disables recursive processing
       -R specifies number of retries for UDP packets
       -s a SERVFAIL response should stop query
       -t specifies the query type
       -T enables TCP/IP mode
       -U enables UDP mode
       -v enables verbose output
       -V print version number and exit
       -w specifies to wait forever for a reply
       -W specifies how long to wait for a reply
       -4 use IPv4 query transport only
       -6 use IPv6 query transport only
`;

export const host: RegisteredCommand = defineUsageCommand<HostOption>({
  name: "host",
  options: HOST_OPTIONS,
  simulated: ["type", "ipv4"],
  usageErrorStatus: FAILURE,
  usage: () => HOST_USAGE,
  run: runHost,
});

function runHost(invocation: CommandInvocation<HostOption>): CommandResult {
  const { world, session, clock, options, operands, stdout, stderr } = invocation;
  const [name, server] = operands;
  if (name === undefined) {
    stderr(HOST_USAGE);
    return { exitStatus: FAILURE };
  }
  const view = new NetworkView(world, session, clock.now());
  const { nameServer } = view.system.network;
  if (server !== undefined && server !== nameServer) {
    return notSimulated(server);
  }
  const typeText = options.findLast((option) => option.id === "type")?.argument;
  const type = typeText === undefined ? undefined : readRecordType(typeText);
  if (typeText !== undefined && type === undefined) {
    return notSimulated(`-t ${typeText}`);
  }
  if (nameServer === undefined || view.reach(nameServer).kind === "network-unreachable") {
    stdout(NO_SERVER);
    return { exitStatus: FAILURE };
  }
  if (server !== undefined) {
    stdout(`Using domain server:\nName: ${server}\nAddress: ${server}#53\nAliases: \n\n`);
  }
  const notFound = (query: string): CommandResult => {
    stdout(`Host ${query} not found: 3(NXDOMAIN)\n`);
    return { exitStatus: FAILURE };
  };
  if (isIpv4(name)) {
    const pointer = view.reverseDns(name);
    if (pointer === undefined || pointer === "_gateway") {
      return notFound(`${reverseName(name)}.`);
    }
    stdout(`${reverseName(name)} domain name pointer ${pointer}.\n`);
    return { exitStatus: 0 };
  }
  const found = view.queryDns(name);
  if (found === undefined) {
    return notFound(name);
  }
  const lines = recordLines(found.name, found.entry, type);
  stdout(
    lines.length === 0
      ? `${found.name} has no ${type ?? "A"} record\n`
      : lines.map((line) => `${line}\n`).join(""),
  );
  return { exitStatus: 0 };
}

function recordLines(
  name: string,
  entry: NetworkHost,
  type: RecordType | undefined,
): readonly string[] {
  const wants = (candidate: RecordType) => type === undefined || type === candidate;
  return [
    ...(wants("A") ? [`${name} has address ${entry.address}`] : []),
    ...(wants("AAAA") && entry.address6 !== undefined
      ? [`${name} has IPv6 address ${entry.address6}`]
      : []),
    ...(wants("MX")
      ? (entry.mailServers ?? []).map((server) => `${name} mail is handled by ${server}.`)
      : []),
  ];
}

export const nslookup: RegisteredCommand = { name: "nslookup", run: runNslookup };

function runNslookup(context: CommandContext): CommandResult {
  const { world, session, clock, args, stdout } = context;
  let type: RecordType | undefined;
  const operands: string[] = [];
  for (const arg of args) {
    const typeText = /^-(?:type|query|querytype|q)=(.*)$/u.exec(arg)?.[1];
    if (typeText !== undefined) {
      type = readRecordType(typeText);
      if (type === undefined) {
        return notSimulated(arg);
      }
    } else if (arg.startsWith("-") && arg !== "-") {
      return notSimulated(arg);
    } else {
      operands.push(arg);
    }
  }
  const [name, server] = operands;
  if (name === undefined || name === "-") {
    return TERMINAL_INPUT;
  }
  const view = new NetworkView(world, session, clock.now());
  const { nameServer } = view.system.network;
  if (server !== undefined && server !== nameServer) {
    return notSimulated(server);
  }
  if (nameServer === undefined || view.reach(nameServer).kind === "network-unreachable") {
    stdout(`${NO_SERVER}\n`);
    return { exitStatus: FAILURE };
  }
  if (isIpv4(name)) {
    const pointer = view.reverseDns(name);
    if (pointer === undefined || pointer === "_gateway") {
      stdout(`** server can't find ${reverseName(name)}: NXDOMAIN\n\n`);
      return { exitStatus: FAILURE };
    }
    stdout(
      `${reverseName(name)}\tname = ${pointer}.\n\nAuthoritative answers can be found from:\n\n`,
    );
    return { exitStatus: 0 };
  }
  stdout(`Server:\t\t${nameServer}\nAddress:\t${nameServer}#53\n\n`);
  const found = view.queryDns(name);
  if (found === undefined) {
    stdout(`** server can't find ${name}: NXDOMAIN\n\n`);
    return { exitStatus: FAILURE };
  }
  const { entry } = found;
  const addresses = [
    ...(type === undefined || type === "A" ? [entry.address] : []),
    ...((type === undefined || type === "AAAA") && entry.address6 !== undefined
      ? [entry.address6]
      : []),
  ].map((address) => `Name:\t${found.name}\nAddress: ${address}\n`);
  const mail =
    type === "MX"
      ? (entry.mailServers ?? []).map((value) => `${found.name}\tmail exchanger = ${value}.\n`)
      : [];
  const answers = [...addresses, ...mail];
  stdout(
    answers.length === 0
      ? `*** Can't find ${found.name}: No answer\n\n`
      : `Non-authoritative answer:\n${answers.join("")}\n${
          type === "MX" ? "Authoritative answers can be found from:\n\n" : ""
        }`,
  );
  return { exitStatus: 0 };
}
