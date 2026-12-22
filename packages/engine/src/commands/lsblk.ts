// `lsblk`, `lscpu` and `dmesg` from util-linux 2.41: the disks with their partitions, the
// processor, and the messages of the kernel. Only root may read the messages, because Debian sets
// `kernel.dmesg_restrict`.

import { type CommandInvocation, defineCommand } from "../command-registry";
import { type BlockDevice, type HostSystem, type Mount, sessionSystem } from "../host-system";
import type { CommandResult } from "../interpreter";
import type { OptionSpec } from "../options";
import { shellQuote } from "../quote";
import { usePercent } from "./df";
import { longDate } from "./ps-columns";
import { digits, flag, withValue } from "./system-options";

const FAILURE = 1;
const NO_DEVICE = 32;

type LsblkOption =
  | ("noempty" | "discard" | "zoned" | "all" | "bytes" | "nodeps" | "exclude" | "fs" | "ascii")
  | ("include" | "json" | "list" | "merge" | "perms" | "noheadings" | "output" | "output-all")
  | ("paths" | "pairs" | "raw" | "inverse" | "scsi" | "nvme" | "virtio" | "topology" | "tree")
  | ("sort" | "width" | "sysroot" | "shell" | "help" | "version" | "dedup" | "properties-by")
  | ("filter" | "highlight" | "ct" | "ct-filter" | "list-columns" | "hyperlink");

const LSBLK_OPTIONS: readonly OptionSpec<LsblkOption>[] = [
  flag("all", "a"),
  flag("bytes", "b"),
  flag("nodeps", "d"),
  flag("discard", "D"),
  withValue("dedup", "E"),
  withValue("exclude", "e"),
  flag("fs", "f"),
  flag("list-columns", "H"),
  flag("ascii", "i"),
  withValue("include", "I"),
  flag("json", "J"),
  flag("list", "l"),
  flag("merge", "M"),
  flag("perms", "m"),
  flag("nvme", "N"),
  flag("noheadings", "n"),
  withValue("output", "o"),
  flag("output-all", "O"),
  flag("paths", "p"),
  flag("pairs", "P"),
  withValue("filter", "Q"),
  flag("raw", "r"),
  flag("scsi", "S"),
  flag("inverse", "s"),
  { id: "tree", short: "T", long: "tree", argument: "optional" },
  flag("topology", "t"),
  flag("virtio", "v"),
  withValue("sort", "x"),
  withValue("width", "w"),
  flag("shell", "y"),
  flag("zoned", "z"),
  flag("noempty", "A"),
  withValue("sysroot", undefined),
  withValue("properties-by", undefined),
  withValue("highlight", undefined),
  withValue("ct", undefined),
  withValue("ct-filter", undefined),
  { id: "hyperlink", long: "hyperlink", argument: "optional" },
  flag("help", "h"),
  flag("version", "V"),
];

/** A block device with its place in the tree. */
interface PlacedDevice {
  readonly device: BlockDevice;
  readonly parent: BlockDevice | undefined;
  readonly branch: string;
  readonly mount: Mount | undefined;
}

/** A column: its values and whether it is right-aligned. */
interface LsblkColumn {
  readonly value: (placed: PlacedDevice, bytes: boolean) => string;
  readonly right?: true;
}

const sizeOf = (size: number | undefined, bytes: boolean): string =>
  size === undefined ? "" : bytes ? String(size) : deviceSize(size);
const kibibytes = (size: number | undefined) => (size === undefined ? undefined : size * 1024);

const COLUMNS: ReadonlyMap<string, LsblkColumn> = new Map<string, LsblkColumn>([
  ["NAME", { value: ({ device, branch }) => branch + device.name }],
  ["KNAME", { value: ({ device }) => device.name }],
  ["PATH", { value: ({ device }) => `/dev/${device.name}` }],
  ["PKNAME", { value: ({ parent }) => parent?.name ?? "" }],
  [
    "MAJ:MIN",
    {
      value: ({ device }) =>
        `${String(device.major).padStart(3)}:${String(device.minor).padEnd(3)}`,
    },
  ],
  ["RM", { value: ({ device }) => (device.removable ? "1" : "0"), right: true }],
  ["SIZE", { value: ({ device }, bytes) => sizeOf(device.bytes, bytes), right: true }],
  ["RO", { value: ({ device }) => (device.readOnly ? "1" : "0"), right: true }],
  ["TYPE", { value: ({ device }) => device.type }],
  ["MOUNTPOINT", { value: ({ device }) => device.mountPoints[0] ?? "" }],
  ["MOUNTPOINTS", { value: ({ device }) => device.mountPoints[0] ?? "" }],
  ["MODEL", { value: ({ device }) => device.model ?? "" }],
  ["FSTYPE", { value: ({ device }) => device.fileSystem?.type ?? "" }],
  ["FSVER", { value: ({ device }) => device.fileSystem?.version ?? "" }],
  ["LABEL", { value: ({ device }) => device.fileSystem?.label ?? "" }],
  ["UUID", { value: ({ device }) => device.fileSystem?.uuid ?? "" }],
  ["FSSIZE", { value: ({ mount }, bytes) => sizeOf(kibibytes(mount?.total), bytes), right: true }],
  ["FSUSED", { value: ({ mount }, bytes) => sizeOf(kibibytes(mount?.used), bytes), right: true }],
  [
    "FSAVAIL",
    { value: ({ mount }, bytes) => sizeOf(kibibytes(mount?.available), bytes), right: true },
  ],
  [
    "FSUSE%",
    {
      value: ({ mount }) => (mount === undefined ? "" : usePercent(mount.used, mount.available)),
      right: true,
    },
  ],
]);

const DEFAULT_COLUMNS = "NAME,MAJ:MIN,RM,SIZE,RO,TYPE,MOUNTPOINTS";
const FILE_SYSTEM_COLUMNS = "NAME,FSTYPE,FSVER,LABEL,UUID,FSAVAIL,FSUSE%,MOUNTPOINTS";

export const lsblk = defineCommand<LsblkOption>({
  name: "lsblk",
  options: LSBLK_OPTIONS,
  simulated: [
    ...(["all", "bytes", "nodeps", "fs", "ascii", "list", "noheadings", "output"] as const),
    "paths",
  ],
  usageErrorStatus: FAILURE,
  run: runLsblk,
});

function runLsblk(invocation: CommandInvocation<LsblkOption>): CommandResult {
  const { world, session, clock, name, options, operands, stdout, stderr } = invocation;
  const has = (id: LsblkOption) => options.some((option) => option.id === id);
  const system = sessionSystem(world, session, clock.now());
  const output = options.findLast((option) => option.id === "output")?.argument;
  const added = output?.startsWith("+") === true;
  const base = has("fs") ? FILE_SYSTEM_COLUMNS : DEFAULT_COLUMNS;
  const list = output === undefined ? base : added ? `${base},${output.slice(1)}` : output;
  const columns: (readonly [string, LsblkColumn])[] = [];
  for (const text of list.split(",")) {
    const column = COLUMNS.get(text.toUpperCase());
    if (column === undefined) {
      stderr(`${name}: unknown column: ${text}\n`);
      return { exitStatus: FAILURE };
    }
    columns.push([text.toUpperCase(), column]);
  }

  let exitStatus = 0;
  let placed = placeDevices(system, system.disks, has("nodeps"));
  if (operands.length > 0) {
    const everything = placeDevices(system, system.disks, false);
    placed = operands.flatMap((operand) => {
      const path = operand.startsWith("/") || session.cwd !== "/dev" ? operand : `/dev/${operand}`;
      const found = everything.find(({ device }) => `/dev/${device.name}` === path);
      if (found === undefined) {
        stderr(`${name}: ${shellQuote(operand)}: not a block device\n`);
        exitStatus = NO_DEVICE;
        return [];
      }
      return placeDevices(system, [found.device], has("nodeps"));
    });
    if (placed.length === 0) {
      return { exitStatus };
    }
  }

  const flat = has("list");
  const rows = placed.map((entry) => {
    const branch = flat ? "" : has("ascii") ? asciiBranch(entry.branch) : entry.branch;
    return columns.map(([header, { value }]) => {
      const cell = value({ ...entry, branch }, has("bytes"));
      return has("paths") && header === "NAME" ? `${branch}/dev/${entry.device.name}` : cell;
    });
  });
  const headers = columns.map(([header]) => header);
  const all = has("noheadings") ? rows : [headers, ...rows];
  const widths = headers.map((_, index) => Math.max(...all.map((row) => row[index]?.length ?? 0)));
  for (const row of all) {
    const cells = row.map((cell, index) => {
      const width = widths[index] ?? 0;
      const isRight = columns[index]?.[1].right === true;
      return isRight ? cell.padStart(width) : index === row.length - 1 ? cell : cell.padEnd(width);
    });
    stdout(`${cells.join(" ")}\n`);
  }
  return { exitStatus };
}

function asciiBranch(branch: string): string {
  return branch.replaceAll("├─", "|-").replaceAll("└─", "`-").replaceAll("│ ", "| ");
}

/** The devices with the lines that connect each partition to its disk. */
function placeDevices(
  system: HostSystem,
  devices: readonly BlockDevice[],
  onlyTop: boolean,
): readonly PlacedDevice[] {
  const placed: PlacedDevice[] = [];
  const visit = (
    device: BlockDevice,
    parent: BlockDevice | undefined,
    branch: string,
    below: string,
  ) => {
    const mount = system.mounts.find(({ source }) => source === `/dev/${device.name}`);
    placed.push({ device, parent, branch, mount });
    const children = onlyTop ? [] : device.children;
    for (const [index, child] of children.entries()) {
      const isLast = index === children.length - 1;
      visit(child, device, below + (isLast ? "└─" : "├─"), below + (isLast ? "  " : "│ "));
    }
  };
  for (const device of devices) {
    visit(device, undefined, "", "");
  }
  return placed;
}

/** Sizes with one decimal that is left out if it is 0, like `size_to_human_string`: `238.5G`. */
export function deviceSize(bytes: number): string {
  let value = bytes;
  let unit = "B";
  for (const letter of ["K", "M", "G", "T", "P"]) {
    if (value < 1024) {
      break;
    }
    value /= 1024;
    unit = letter;
  }
  return `${value.toFixed(1).replace(/\.0$/u, "")}${unit}`;
}

type LscpuOption =
  | ("all" | "online" | "bytes" | "caches" | "offline" | "extended" | "json" | "parse")
  | ("sysroot" | "hex" | "physical" | "output-all" | "raw" | "hierarchic" | "help" | "version");

export const lscpu = defineCommand<LscpuOption>({
  name: "lscpu",
  options: [
    flag("all", "a"),
    flag("online", "b"),
    flag("bytes", "B"),
    { id: "caches", short: "C", long: "caches", argument: "optional" },
    flag("offline", "c"),
    { id: "extended", short: "e", long: "extended", argument: "optional" },
    flag("json", "J"),
    { id: "parse", short: "p", long: "parse", argument: "optional" },
    flag("raw", "r"),
    withValue("sysroot", "s"),
    flag("hex", "x"),
    flag("physical", "y"),
    flag("output-all", undefined),
    { id: "hierarchic", long: "hierarchic", argument: "optional" },
    flag("help", "h"),
    flag("version", "V"),
  ],
  simulated: [],
  usageErrorStatus: FAILURE,
  run: ({ world, session, clock, name, operands, stdout, stderr, terminal }) => {
    if (operands.length > 0) {
      stderr(`${name}: bad usage\nTry '${name} --help' for more information.\n`);
      return { exitStatus: FAILURE };
    }
    const { cpu } = sessionSystem(world, session, clock.now());
    const width = Math.max(...cpu.details.map(([field]) => field.length + 1)) + 2;
    for (const [field, value] of cpu.details) {
      const lines = wrapWords(value, terminal === undefined ? undefined : terminal.columns - width);
      stdout(`${`${field}:`.padEnd(width)}${lines.join(`\n${" ".repeat(width)}`)}\n`);
    }
    return { exitStatus: 0 };
  },
});

/** `text` in lines of at most `width` characters, broken at spaces. */
function wrapWords(text: string, width: number | undefined): readonly string[] {
  if (width === undefined || text.length <= width) {
    return [text];
  }
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    if (line !== "" && line.length + 1 + word.length > width) {
      lines.push(line);
      line = word;
    } else {
      line = line === "" ? word : `${line} ${word}`;
    }
  }
  return [...lines, line];
}

/** The names of the priorities 0 to 7 for `-l` and `-x`. */
const LEVELS = ["emerg", "alert", "crit", "err", "warn", "notice", "info", "debug"];

type DmesgOption =
  | ("file" | "kmsg-file" | "buffer-size" | "clear" | "read-clear" | "console-off" | "console-on")
  | ("console-level" | "human" | "json" | "kernel" | "color" | "level" | "nopager" | "force-prefix")
  | ("raw" | "noescape" | "syslog" | "show-delta" | "ctime" | "notime" | "time-format" | "follow")
  | ("follow-new" | "facility" | "decode" | "userspace" | "reltime" | "since" | "until" | "help")
  | "version";

export const dmesg = defineCommand<DmesgOption>({
  name: "dmesg",
  options: [
    withValue("buffer-size", "s"),
    flag("clear", "C"),
    { id: "color", short: "L", long: "color", argument: "optional" },
    withValue("console-level", "n"),
    flag("console-off", "D"),
    flag("console-on", "E"),
    flag("ctime", "T"),
    flag("decode", "x"),
    withValue("facility", "f"),
    withValue("file", "F"),
    flag("follow", "w"),
    flag("follow-new", "W"),
    flag("force-prefix", "p"),
    flag("human", "H"),
    flag("json", "J"),
    flag("kernel", "k"),
    withValue("kmsg-file", "K"),
    withValue("level", "l"),
    flag("noescape", undefined),
    flag("nopager", "P"),
    flag("notime", "t"),
    flag("raw", "r"),
    flag("read-clear", "c"),
    flag("reltime", "e"),
    flag("show-delta", "d"),
    withValue("since", undefined),
    flag("syslog", "S"),
    withValue("time-format", undefined),
    withValue("until", undefined),
    flag("userspace", "u"),
    flag("help", "h"),
    flag("version", "V"),
  ],
  simulated: ["color", "ctime", "decode", "kernel", "level", "nopager", "notime"],
  usageErrorStatus: FAILURE,
  checkOption: (option) => {
    const unknown =
      option.id === "level"
        ? (option.argument ?? "").split(",").find((level) => !LEVELS.includes(level))
        : undefined;
    return unknown === undefined
      ? undefined
      : { message: `unknown level '${unknown}'`, tryHelp: false };
  },
  run: runDmesg,
});

function runDmesg(invocation: CommandInvocation<DmesgOption>): CommandResult {
  const { world, session, clock, name, options, stdout, stderr } = invocation;
  if (session.credentials.uid !== 0) {
    stderr(`${name}: read kernel buffer failed: Operation not permitted\n`);
    return { exitStatus: FAILURE };
  }
  const has = (id: DmesgOption) => options.some((option) => option.id === id);
  const levels = options.findLast((option) => option.id === "level")?.argument?.split(",");
  const system = sessionSystem(world, session, clock.now());
  for (const entry of system.journal) {
    const level = LEVELS[entry.priority] ?? "";
    if (entry.identifier !== "kernel" || (levels !== undefined && !levels.includes(level))) {
      continue;
    }
    const offset = entry.time - system.bootTime;
    const time = has("notime")
      ? ""
      : has("ctime")
        ? `[${longDate(entry.time)}] `
        : `[${kernelTime(offset, entry.message)}] `;
    const prefix = has("decode") ? `kern  :${level.padEnd(6)}: ` : "";
    stdout(`${prefix}${time}${entry.message}\n`);
  }
  return { exitStatus: 0 };
}

/** Seconds since the boot with microseconds, which the journal of the game does not keep. */
function kernelTime(offset: number, message: string): string {
  const microseconds = offset === 0 ? 0 : (message.length * 137 + offset) % 1000;
  const seconds = String(Math.floor(offset / 1000)).padStart(5);
  return `${seconds}.${digits(offset % 1000, 3)}${digits(microseconds, 3)}`;
}
