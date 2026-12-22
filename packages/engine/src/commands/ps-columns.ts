// The columns of `ps` from procps 4.0.4: their headers, widths and values. Each value is built
// like the `pr_*` functions of `output.c`. The rows are laid out like `show_one_proc`: a value
// that is too wide moves the next column to the right, and later free space makes up for it.

import { utcCalendarTime } from "../calendar";
import { displayWidth } from "../display-width";
import { findProcess, type HostSystem, type Process } from "../host-system";
import { findGroupByGid, findUserByUid, type Host } from "../world";
import { digits } from "./system-options";

const SECOND = 1000;
const DAY_SECONDS = 86_400;

export const MONTHS = [
  ...["Jan", "Feb", "Mar", "Apr", "May", "Jun"],
  ...["Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
];
export const WEEKDAYS = ["Thu", "Fri", "Sat", "Sun", "Mon", "Tue", "Wed"];

/** What a column needs to show a process. */
export interface ProcessView {
  readonly host: Host;
  readonly system: HostSystem;
  readonly now: number;
}

export interface PsColumn {
  readonly header: string;
  readonly width: number;
  readonly align: "left" | "right";
  readonly value: (process: Process, view: ProcessView) => string;
  /** The value `--sort` compares, if not the text. */
  readonly sortKey?: (process: Process, view: ProcessView) => number;
}

export function monthName(month: number): string {
  return MONTHS[month - 1] ?? "";
}

/** The short English name of the weekday of `time`; 1970-01-01 was a Thursday. */
export function weekdayName(time: number): string {
  const days = Math.floor(time / (DAY_SECONDS * SECOND));
  return WEEKDAYS[((days % 7) + 7) % 7] ?? "";
}

/** `Mon Jan  5 07:52:11 2026`, like ctime(3) and `ps -o lstart`. */
export function longDate(time: number): string {
  const { year, month, day, hour, minute, second } = utcCalendarTime(time);
  const clock = `${digits(hour)}:${digits(minute)}:${digits(second)}`;
  const date = `${weekdayName(time)} ${monthName(month)} ${String(day).padStart(2)}`;
  return `${date} ${clock} ${String(year)}`;
}

function hourMinute(time: number): string {
  const { hour, minute } = utcCalendarTime(time);
  return `${digits(hour)}:${digits(minute)}`;
}

function monthDay(time: number): string {
  const { month, day } = utcCalendarTime(time);
  return `${monthName(month)}${digits(day)}`;
}

/** `STIME`: the time for today, the date for this year, else the year. */
function startTimeText(time: number, now: number): string {
  const start = utcCalendarTime(time);
  const today = utcCalendarTime(now);
  if (start.year !== today.year) {
    return String(start.year);
  }
  const sameDay = start.month === today.month && start.day === today.day;
  return sameDay ? hourMinute(time) : monthDay(time);
}

/** `START` of `ps u`: the time within 24 hours, else the date. */
function bsdStartText(time: number, now: number): string {
  return now - time > DAY_SECONDS * SECOND ? monthDay(time) : hourMinute(time);
}

function seconds(milliseconds: number): number {
  return Math.floor(milliseconds / SECOND);
}

/** `[D-]HH:MM:SS`. */
function longTime(milliseconds: number): string {
  const total = seconds(milliseconds);
  const days = Math.floor(total / DAY_SECONDS);
  const rest = total % DAY_SECONDS;
  const clock = [Math.floor(rest / 3600), Math.floor(rest / 60) % 60, rest % 60];
  return `${days > 0 ? `${String(days)}-` : ""}${clock.map((part) => digits(part)).join(":")}`;
}

/** `[[D-]HH:]MM:SS`. */
function elapsedTime(milliseconds: number): string {
  const text = longTime(milliseconds);
  return text.startsWith("00:") ? text.slice(3) : text;
}

function elapsedSeconds(process: Process, now: number): number {
  return Math.max(0, seconds(now) - seconds(process.startTime));
}

/** The CPU time as a share of the life time, in percent. */
export function cpuPercent(process: Process, now: number): number {
  const elapsed = elapsedSeconds(process, now);
  return elapsed === 0 ? 0 : (process.cpuTime / SECOND / elapsed) * 100;
}

export function memoryPercent(process: Process, system: HostSystem): number {
  return (process.resident / system.memory.total) * 100;
}

/** procps cuts percentages off after one digit. */
function percentText(percent: number): string {
  const tenths = Math.floor(percent * 10 + 1e-9);
  return percent >= 99.9
    ? String(Math.floor(percent))
    : `${String(Math.floor(tenths / 10))}.${String(tenths % 10)}`;
}

/** The user's name, or the number of a user that does not exist. */
export function userNameOf(host: Host, uid: Process["uid"]): string {
  return findUserByUid(host, uid)?.name ?? String(uid);
}

/** A name that is too long for its column ends in `+`. */
function shorten(text: string, width: number): string {
  return text.length > width ? `${text.slice(0, width - 1)}+` : text;
}

/** `STAT`: the state with the marks for nice, session leader, threads and foreground. */
export function statText(process: Process, view: ProcessView): string {
  const niceMark = process.nice < 0 ? "<" : process.nice > 0 ? "N" : "";
  const leader = process.session === process.pid ? "s" : "";
  const threads = process.threads > 1 ? "l" : "";
  const foreground =
    process.tty !== undefined && foregroundGroup(process, view) === process.group ? "+" : "";
  return process.state + niceMark + leader + threads + foreground;
}

/** The foreground process group of the terminal of `process`: its newest group. */
function foregroundGroup(process: Process, { system }: ProcessView): number {
  if (process.tty === undefined) {
    return -1;
  }
  return system.processes
    .filter((other) => other.tty === process.tty)
    .reduce((newest, other) => Math.max(newest, other.group), 0);
}

/** The command line; `ps` shows threads of the kernel and programs without one as `[name]`. */
export function commandLine(process: Process): string {
  return process.command === "" ? `[${process.name}]` : process.command;
}

const priority = (process: Process): number =>
  process.name.startsWith("migration/") ? -100 : 20 + process.nice;

const right = (
  header: string,
  width: number,
  value: PsColumn["value"],
  sortKey?: PsColumn["sortKey"],
): PsColumn => ({
  ...{ header, width, align: "right", value },
  ...(sortKey === undefined ? {} : { sortKey }),
});
const left = (
  header: string,
  width: number,
  value: PsColumn["value"],
  sortKey?: PsColumn["sortKey"],
): PsColumn => ({ ...right(header, width, value, sortKey), align: "left" });

/** A right-aligned column with a whole number. */
const number = (
  header: string,
  width: number,
  key: (process: Process, view: ProcessView) => number,
): PsColumn => right(header, width, (process, view) => String(key(process, view)), key);

const elapsed = (process: Process, { now }: ProcessView) => elapsedSeconds(process, now);
const cpuTime = (process: Process) => process.cpuTime;
const started = (process: Process) => process.startTime;

const user = left("USER", 8, (process, { host }) => shorten(userNameOf(host, process.uid), 8));
const group = left("GROUP", 8, (process, { host }) => {
  const gid = findUserByUid(host, process.uid)?.gid;
  const name = gid === undefined ? undefined : findGroupByGid(host, gid)?.name;
  return shorten(name ?? String(gid ?? process.uid), 8);
});
const uid = number("UID", 5, (process) => process.uid);
const tty = left("TT", 8, (process) => process.tty ?? "?");
const cpu = right(
  "%CPU",
  4,
  (process, { now }) => percentText(cpuPercent(process, now)),
  (process, { now }) => cpuPercent(process, now),
);
const memory = right(
  "%MEM",
  4,
  (process, { system }) => percentText(memoryPercent(process, system)),
  (process, { system }) => memoryPercent(process, system),
);
const virtual = number("VSZ", 6, (process) => process.virtual);
const resident = number("RSS", 5, (process) => process.resident);
const name = left("COMMAND", 15, (process) => process.name);
const args = left("COMMAND", 27, commandLine);
const time = right("TIME", 8, (process) => longTime(process.cpuTime), cpuTime);
const session = number("SID", 7, (process) => process.session);
const processGroup = number("PGID", 7, (process) => process.group);
const nice = number("NI", 3, (process) => process.nice);

/** The columns by the names of `-o` and `--sort`. */
export const PS_COLUMNS: ReadonlyMap<string, PsColumn> = new Map<string, PsColumn>([
  ["pid", number("PID", 7, (process) => process.pid)],
  ["tgid", number("TGID", 7, (process) => process.pid)],
  ["ppid", number("PPID", 7, (process) => process.ppid)],
  ["pgid", processGroup],
  ["pgrp", { ...processGroup, header: "PGRP" }],
  ["sid", session],
  ["sess", { ...session, header: "SESS" }],
  ["session", { ...session, header: "SESS" }],
  ["tpgid", number("TPGID", 7, foregroundGroup)],
  ["user", user],
  ["uname", user],
  ["euser", { ...user, header: "EUSER" }],
  ["ruser", { ...user, header: "RUSER" }],
  ["group", group],
  ["egroup", { ...group, header: "EGROUP" }],
  ["rgroup", { ...group, header: "RGROUP" }],
  ["uid", uid],
  ["euid", { ...uid, header: "EUID" }],
  ["ruid", { ...uid, header: "RUID" }],
  ["comm", name],
  ["ucmd", { ...name, header: "CMD" }],
  ["ucomm", name],
  ["args", args],
  ["command", args],
  ["cmd", { ...args, header: "CMD" }],
  ["tty", tty],
  ["tt", tty],
  ["tname", { ...tty, header: "TTY" }],
  ["%cpu", cpu],
  ["pcpu", cpu],
  ["c", number("C", 2, (process, { now }) => Math.floor(cpuPercent(process, now)))],
  ["%mem", memory],
  ["pmem", memory],
  ["vsz", virtual],
  ["vsize", virtual],
  ["rss", resident],
  ["rssize", resident],
  ["rsz", { ...resident, header: "RSZ" }],
  ["stat", left("STAT", 4, statText)],
  ["s", left("S", 1, (process) => process.state)],
  ["state", left("S", 1, (process) => process.state)],
  ["start", right("STARTED", 8, startedText, started)],
  ["lstart", right("STARTED", 24, (process) => longDate(process.startTime), started)],
  ["stime", left("STIME", 5, (process, { now }) => startTimeText(process.startTime, now), started)],
  [
    "start_time",
    left("START", 5, (process, { now }) => startTimeText(process.startTime, now), started),
  ],
  [
    "bsdstart",
    right("START", 6, (process, { now }) => bsdStartText(process.startTime, now), started),
  ],
  ["time", time],
  ["cputime", time],
  [
    "bsdtime",
    right(
      "TIME",
      6,
      (process) => {
        const total = seconds(process.cpuTime);
        return `${String(Math.floor(total / 60))}:${digits(total % 60)}`;
      },
      cpuTime,
    ),
  ],
  [
    "etime",
    right("ELAPSED", 11, (process, view) => elapsedTime(elapsed(process, view) * 1000), elapsed),
  ],
  ["etimes", number("ELAPSED", 7, elapsed)],
  ["ni", nice],
  ["nice", nice],
  ["pri", number("PRI", 3, (process) => 39 - priority(process))],
  ["nlwp", number("NLWP", 4, (process) => process.threads)],
  ["thcount", number("THCNT", 5, (process) => process.threads)],
  ["unit", left("UNIT", 31, (process) => process.unit ?? "-")],
]);

/** `start`: the time within 24 hours, else the date. */
function startedText(process: Process, { now }: ProcessView): string {
  const { hour, minute, second, month, day } = utcCalendarTime(process.startTime);
  return now - process.startTime > DAY_SECONDS * SECOND
    ? `  ${monthName(month)} ${digits(day)}`
    : `${digits(hour)}:${digits(minute)}:${digits(second)}`;
}

/** A column in a `ps` format: the column with the header the player chose. */
export interface FormatColumn {
  readonly column: PsColumn;
  readonly header: string;
  /** Whether it is the command, which takes the tree of `--forest`. */
  readonly isCommand: boolean;
}

/** Lays out one row; the last column is not padded. */
export function layOutRow(cells: readonly string[], columns: readonly FormatColumn[]): string {
  let line = "";
  let actual = 0;
  let correct = 0;
  for (const [index, { column, header }] of columns.entries()) {
    const last = index === columns.length - 1;
    const width = Math.max(column.width, header.length);
    let cell = cells[index] ?? "";
    if (!last && column.align === "left") {
      cell = cell.slice(0, Math.max(width, column === user ? 8 : width));
    }
    const before = index === 0 ? 0 : Math.max(1, correct - actual);
    const amount = displayWidth(cell);
    const leading = column.align === "right" ? Math.max(0, width - amount) : 0;
    line += " ".repeat(before + leading) + cell;
    actual += before + leading + amount;
    correct += width + 1;
  }
  return line;
}

/** A process in display order with the drawing of its place in the tree. */
export interface PlacedProcess {
  readonly process: Process;
  readonly prefix: string;
}

/**
 * Orders `processes` as a tree like `--forest`. A child of PID 1 starts a tree of its own, and so
 * does a process whose parent is not shown. `-H` indents without drawing lines.
 */
export function forestOrder(
  processes: readonly Process[],
  system: HostSystem,
  drawn: boolean,
): readonly PlacedProcess[] {
  const shown = new Set(processes.map((process) => process.pid));
  const placed: PlacedProcess[] = [];
  const visit = (process: Process, trail: string, isLast: boolean, level: number) => {
    const branch = drawn ? " \\_ " : "  ";
    placed.push({ process, prefix: level === 0 ? "" : trail + branch });
    const below = level === 0 ? "" : trail + (drawn ? (isLast ? "    " : " |  ") : "  ");
    const children = processes.filter(
      (child) => child.ppid === process.pid && child.pid !== process.pid && process.pid !== 1,
    );
    for (const [index, child] of children.entries()) {
      visit(child, below, index === children.length - 1, level + 1);
    }
  };
  const isRoot = (process: Process) =>
    process.ppid <= 1 ||
    !shown.has(process.ppid) ||
    findProcess(system, process.ppid) === undefined;
  // The threads of the kernel come first.
  const roots = processes.filter(isRoot);
  for (const process of [
    ...roots.filter((root) => root.session === 0),
    ...roots.filter((root) => root.session !== 0),
  ]) {
    visit(process, "", true, 0);
  }
  return placed;
}
