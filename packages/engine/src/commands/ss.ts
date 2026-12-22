// `ss` from iproute2 6.15: the TCP and UDP sockets of the host, with the processes that hold them
// (`-p`), which a normal user sees only for the own processes. The other socket families, which
// `ss` shows without `-t` or `-u`, the details (`-e`, `-i`, `-m`, `-o`), the summary (`-s`) and
// filters such as `sport = :22` are not simulated.

import type { CommandInvocation } from "../command-registry";
import {
  type HostSystem,
  openSockets,
  sessionSystem,
  type Socket,
  socketOwner,
} from "../host-system";
import type { CommandResult } from "../interpreter";
import type { OptionSpec } from "../options";
import { defineUsageCommand, flag, notSimulated, withValue } from "./system-options";

type SsOption =
  | ("numeric" | "all" | "listening" | "processes" | "tcp" | "udp" | "ipv4" | "ipv6")
  | ("no-header" | "unsimulated");

const other = (short: string | undefined, long: string): OptionSpec<SsOption> =>
  flag("unsimulated", short, long);

export const ss = defineUsageCommand<SsOption>({
  name: "ss",
  options: [
    flag("numeric", "n"),
    flag("all", "a"),
    flag("listening", "l"),
    flag("processes", "p"),
    flag("tcp", "t"),
    flag("udp", "u"),
    flag("ipv4", "4"),
    flag("ipv6", "6"),
    flag("no-header", "H"),
    other("h", "help"),
    other("V", "version"),
    other("r", "resolve"),
    other("B", "bound-inactive"),
    other("o", "options"),
    other("e", "extended"),
    other("m", "memory"),
    other("T", "threads"),
    other("i", "info"),
    other("s", "summary"),
    other("b", "bpf"),
    other("E", "events"),
    other("Z", "context"),
    other("z", "contexts"),
    other("0", "packet"),
    other("S", "sctp"),
    other("M", "mptcp"),
    other("d", "dccp"),
    other("w", "raw"),
    other("x", "unix"),
    other("K", "kill"),
    other("O", "oneline"),
    other(undefined, "tipc"),
    other(undefined, "vsock"),
    other(undefined, "xdp"),
    other(undefined, "tos"),
    other(undefined, "cgroup"),
    other(undefined, "inet-sockopt"),
    withValue("unsimulated", "N", "net"),
    withValue("unsimulated", "f", "family"),
    withValue("unsimulated", "A", "query"),
    withValue("unsimulated", "D", "diag"),
    withValue("unsimulated", "F", "filter"),
  ],
  simulated: [
    ...(["numeric", "all", "listening", "processes", "tcp", "udp", "ipv4", "ipv6"] as const),
    "no-header",
  ],
  usageErrorStatus: 255,
  usage: () => "",
  run: runSs,
});

/** The names of `/etc/services` for the ports of the model. */
const SERVICE_NAMES: ReadonlyMap<number, string> = new Map([
  [21, "ftp"],
  [22, "ssh"],
  [25, "smtp"],
  [53, "domain"],
  [67, "bootps"],
  [68, "bootpc"],
  [80, "http"],
  [110, "pop3"],
  [123, "ntp"],
  [143, "imap2"],
  [389, "ldap"],
  [443, "https"],
  [445, "microsoft-ds"],
  [631, "ipp"],
  [3306, "mysql"],
  [5432, "postgresql"],
  [5353, "mdns"],
  [8080, "http-alt"],
]);

function runSs(invocation: CommandInvocation<SsOption>): CommandResult {
  const { world, session, clock, options, operands, stdout, terminal } = invocation;
  const has = (id: SsOption) => options.some((option) => option.id === id);
  const [filter] = operands;
  if (filter !== undefined) {
    return notSimulated(operands.join(" "));
  }
  if (!has("tcp") && !has("udp")) {
    // Without a protocol `ss` lists the sockets of every family, most of them UNIX sockets.
    return notSimulated("-x");
  }
  const system = sessionSystem(world, session, clock.now());
  const { uid } = session.credentials;
  const waits = (socket: Socket) => socket.state !== "ESTAB";
  const shown = openSockets(system)
    .filter(
      (socket) =>
        has(socket.protocol) &&
        (has("all") || waits(socket) === has("listening")) &&
        (has("ipv4") === has("ipv6") || has("ipv4") === (socket.family === "inet")),
    )
    .toSorted((a, b) => (a.protocol === b.protocol ? 0 : a.protocol === "udp" ? -1 : 1));
  const withNetid = has("tcp") && has("udp");
  const port = (number: number | undefined) =>
    number === undefined
      ? "*"
      : ((has("numeric") ? undefined : SERVICE_NAMES.get(number)) ?? String(number));
  const rows = shown.map((socket) => [
    ...(withNetid ? [socket.protocol] : []),
    socket.state,
    String(socket.receiveQueue),
    String(socket.sendQueue),
    `${addressText(socket, socket.address)}${socket.device === undefined ? "" : `%${socket.device}`}:`,
    port(socket.port),
    `${addressText(socket, socket.peerAddress ?? (socket.family === "inet" ? "0.0.0.0" : "::"))}:`,
    port(socket.peerPort),
    has("processes") ? processText(system, socket, uid) : "",
  ]);
  const headers = [
    ...(withNetid ? ["Netid"] : []),
    ...["State", "Recv-Q", "Send-Q", "Local Address:", "Port", "Peer Address:", "Port", "Process"],
  ];
  stdout(layOut(has("no-header") ? rows : [headers, ...rows], terminal?.columns));
  return { exitStatus: 0 };
}

function addressText(socket: Socket, address: string): string {
  return socket.family === "inet6" ? `[${address}]` : address;
}

/** `users:(("sshd",pid=735,fd=6))`, if the user `uid` may look into the process. */
function processText(system: HostSystem, socket: Socket, uid: number): string {
  const owner = socketOwner(system, socket);
  return owner === undefined || (uid !== 0 && owner.uid !== uid)
    ? ""
    : `users:(("${owner.name}",pid=${String(owner.pid)},fd=${String(socket.descriptor)}))`;
}

/**
 * The columns of `ss`: an address is right-aligned and its port follows directly. On a terminal
 * the free width goes between the columns.
 */
function layOut(rows: readonly (readonly string[])[], columns: number | undefined): string {
  const count = Math.max(0, ...rows.map((row) => row.length));
  const widths = Array.from({ length: count }, (_, index) =>
    Math.max(...rows.map((row) => row[index]?.length ?? 0)),
  );
  // The last five cells are address, port, address, port and process; ports follow directly.
  const isPort = (index: number) => index === count - 4 || index === count - 2;
  const isAddress = (index: number) => index === count - 5 || index === count - 3;
  const gaps = widths.filter((_, index) => index > 0 && !isPort(index)).length;
  const used = widths.reduce((sum, width) => sum + width, 0) + gaps;
  const extra =
    columns === undefined ? 0 : Math.max(0, Math.min(4, Math.floor((columns - used) / gaps)));
  return rows
    .map((row) => {
      const cells = row.map((cell, index) => {
        const width = widths[index] ?? 0;
        const gap = index === 0 || isPort(index) ? "" : " ".repeat(1 + extra);
        return gap + (isAddress(index) ? cell.padStart(width) : cell.padEnd(width));
      });
      return `${cells.join("").trimEnd()}\n`;
    })
    .join("");
}
