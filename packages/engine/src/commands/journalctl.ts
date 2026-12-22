// `journalctl` from systemd 257: the messages of the kernel, of systemd and of the services, with
// filters for unit, boot, priority, identifier and time. The game shows them without a pager.
// Only root and the members of `adm` and `systemd-journal` see the system journal; everybody else
// sees the messages of the own user session. The journal of the game has one boot.
//
// Following (`-f`), other output formats (`-o json`), `-g`, `-x`, cursors, fields and the
// maintenance of journal files are not simulated.

import { utcCalendarTime } from "../calendar";
import type { CommandInvocation } from "../command-registry";
import { hostOf } from "../fs-tree";
import { type JournalEntry, sessionSystem } from "../host-system";
import type { CommandResult } from "../interpreter";
import type { OptionSpec } from "../options";
import type { Session } from "../session";
import { findGroup, type Host } from "../world";
import { monthName, weekdayName } from "./ps-columns";
import { defineUsageCommand, digits, flag, notSimulated, withValue } from "./system-options";

const FAILURE = 1;
const SECOND = 1000;
const DAY = 86_400 * SECOND;

/** The formats of `-o` that the game writes. */
type JournalFormat = "short" | "short-iso" | "short-precise" | "short-full" | "cat";
const FORMATS: readonly JournalFormat[] = [
  ...(["short", "short-iso", "short-precise", "short-full", "cat"] as const),
];

type JournalOption =
  | ("unit" | "lines" | "reverse" | "boot" | "dmesg" | "priority" | "since" | "until" | "output")
  | ("no-pager" | "quiet" | "identifier" | "pager-end" | "no-hostname" | "no-tail" | "all")
  | ("full" | "no-full" | "unsimulated");

const other = (short: string | undefined, long?: string): OptionSpec<JournalOption> =>
  flag("unsimulated", short, long ?? "");
const otherValue = (short: string | undefined, long: string): OptionSpec<JournalOption> =>
  withValue("unsimulated", short, long);

const OPTIONS: readonly OptionSpec<JournalOption>[] = [
  withValue("unit", "u"),
  { id: "lines", short: "n", long: "lines", argument: "optional" },
  flag("reverse", "r"),
  { id: "boot", short: "b", long: "boot", argument: "optional" },
  flag("dmesg", "k"),
  withValue("priority", "p"),
  withValue("since", "S"),
  withValue("until", "U"),
  withValue("output", "o"),
  flag("no-pager", undefined),
  flag("quiet", "q"),
  withValue("identifier", "t"),
  flag("pager-end", "e"),
  flag("no-hostname", undefined),
  flag("no-tail", undefined),
  flag("all", "a"),
  flag("full", "l"),
  flag("no-full", undefined),
  other("f", "follow"),
  other("x", "catalog"),
  other("m", "merge"),
  other("N", "fields"),
  other("h", "help"),
  otherValue("g", "grep"),
  otherValue("c", "cursor"),
  otherValue("D", "directory"),
  otherValue("i", "file"),
  otherValue("F", "field"),
  otherValue("M", "machine"),
  otherValue("T", "exclude-identifier"),
];

const FLAG_OPTIONS: readonly OptionSpec<JournalOption>[] = [
  ...["system", "user", "utc", "list-boots", "disk-usage", "rotate", "flush", "sync", "verify"],
  ...["header", "version", "update-catalog", "list-catalog", "setup-keys", "show-cursor"],
  ...["truncate-newline", "relinquish-var", "smart-relinquish-var", "list-invocations"],
].map((long) => other(undefined, long));

const VALUE_OPTIONS: readonly OptionSpec<JournalOption>[] = [
  ...["vacuum-size", "vacuum-time", "vacuum-files", "facility", "user-unit", "output-fields"],
  ...["after-cursor", "cursor-file", "root", "image", "namespace", "case-sensitive"],
].map((long) => otherValue(undefined, long));

export const journalctl = defineUsageCommand<JournalOption>({
  name: "journalctl",
  options: [...OPTIONS, ...FLAG_OPTIONS, ...VALUE_OPTIONS],
  simulated: [
    ...(["unit", "lines", "reverse", "boot", "dmesg", "priority", "since", "until"] as const),
    ...(["output", "no-pager", "quiet", "identifier", "pager-end", "no-hostname"] as const),
    ...(["no-tail", "all", "full", "no-full"] as const),
  ],
  usageErrorStatus: FAILURE,
  usage: () => "",
  prepare: ({ args }) => attachOptionalValues(args),
  run: runJournalctl,
});

/**
 * `-n` and `-b` take their value also from the next word if it looks like one (`-n 20`, `-b -1`),
 * unlike other optional arguments.
 */
function attachOptionalValues(args: readonly string[]): readonly string[] {
  const attached: string[] = [];
  for (let index = 0; index < args.length; index++) {
    const word = args[index] ?? "";
    const next = args[index + 1] ?? "";
    const takesNext =
      (/^(?:-[a-zA-Z]*n|--lines)$/u.test(word) && /^(?:\+?\d+|all)$/u.test(next)) ||
      (/^(?:-[a-zA-Z]*b|--boot)$/u.test(word) && /^(?:[+-]?\d+|[0-9a-f]{32}|all)$/u.test(next));
    // In `-un 20` the `n` is the unit, not an option.
    if (takesNext && !/^-[a-zA-Z]*[uopStTUgcDiFM][a-zA-Z]+$/u.test(word)) {
      attached.push(word.startsWith("--") ? `${word}=${next}` : word + next);
      index++;
    } else {
      attached.push(word);
    }
  }
  return attached;
}

function runJournalctl(invocation: CommandInvocation<JournalOption>): CommandResult {
  const { world, session, clock, options, operands, stdout, stderr } = invocation;
  const fail = (message: string): CommandResult => {
    stderr(`${message}\n`);
    return { exitStatus: FAILURE };
  };
  const has = (id: JournalOption) => options.some((option) => option.id === id);
  const value = (id: JournalOption) => options.findLast((option) => option.id === id)?.argument;
  const [operand] = operands;
  if (operand !== undefined) {
    // `journalctl /usr/sbin/cron` and `journalctl _PID=1` filter by fields.
    return /[=/+]/u.test(operand)
      ? notSimulated(operand)
      : fail(`Failed to add match '${operand}': Invalid argument`);
  }
  const boot = value("boot");
  if (boot !== undefined && boot !== "0" && boot !== "all") {
    return notSimulated(`-b ${boot}`);
  }
  const format = readFormat(value("output") ?? "short");
  if (format === "unsimulated") {
    return notSimulated(`-o ${value("output") ?? ""}`);
  }
  if (format === undefined) {
    return fail(`Unknown output format '${value("output") ?? ""}'.`);
  }
  const lines = readLines(value("lines"), has("lines"), has("pager-end"));
  if (lines === undefined) {
    return fail(`Failed to parse lines '${value("lines") ?? ""}'`);
  }
  const priorities = readPriorities(value("priority") ?? "debug");
  if (priorities === undefined) {
    return fail(`Unknown log level ${value("priority") ?? ""}`);
  }
  const now = clock.now();
  const times: number[] = [];
  for (const id of ["since", "until"] as const) {
    const text = value(id);
    const time = text === undefined ? undefined : parseTimestamp(text, now);
    if (text !== undefined && time === undefined) {
      return fail(`Failed to parse timestamp: ${text}`);
    }
    times.push(time ?? (id === "since" ? -Infinity : Infinity));
  }
  const [since = -Infinity, until = Infinity] = times;
  if (since > until) {
    return fail("--since= must be before --until=.");
  }

  const host = hostOf(world, session);
  const seesSystem = canReadSystemJournal(host, session);
  if (!seesSystem && !has("quiet")) {
    stderr(
      "Hint: You are currently not seeing messages from other users and the system.\n" +
        "      Users in groups 'adm', 'systemd-journal' can see all messages.\n" +
        "      Pass -q to turn off this notice.\n",
    );
  }
  const units = options
    .filter((option) => option.id === "unit")
    .map((option) => unitName(option.argument ?? ""));
  const identifiers = options
    .filter((option) => option.id === "identifier")
    .map((option) => option.argument);
  let entries = sessionSystem(world, session, now).journal.filter(
    (entry) =>
      (seesSystem || entry.uid === session.credentials.uid) &&
      (units.length === 0 || units.some((unit) => matchesUnit(entry.unit ?? "", unit))) &&
      (identifiers.length === 0 || identifiers.includes(entry.identifier)) &&
      (!has("dmesg") || entry.identifier === "kernel") &&
      entry.priority >= priorities[0] &&
      entry.priority <= priorities[1] &&
      entry.time >= since &&
      entry.time <= until,
  );
  entries = lines === "all" ? entries : lines === 0 ? [] : entries.slice(-lines);
  if (has("reverse")) {
    entries = entries.toReversed();
  }
  if (entries.length === 0) {
    if (!has("quiet") && lines !== 0) {
      stdout("-- No entries --\n");
    }
    return { exitStatus: 0 };
  }
  const shownHost = has("no-hostname") ? undefined : host.name;
  stdout(entries.map((entry) => journalLine(entry, shownHost, format)).join(""));
  return { exitStatus: 0 };
}

/** Whether the session may read the messages of the system and of other users. */
export function canReadSystemJournal(host: Host, session: Session): boolean {
  const { uid, groups } = session.credentials;
  return (
    uid === 0 ||
    ["adm", "systemd-journal"].some((name) => {
      const group = findGroup(host, name);
      return group !== undefined && groups.includes(group.gid);
    })
  );
}

function readFormat(text: string): JournalFormat | "unsimulated" | undefined {
  const known = FORMATS.find((format) => format === text);
  const others = [
    ...["short-iso-precise", "short-monotonic", "short-unix", "short-delta", "with-unit"],
    ...["verbose", "export", "json", "json-pretty", "json-sse", "json-seq", "help"],
  ];
  return known ?? (others.includes(text) ? "unsimulated" : undefined);
}

function readLines(
  text: string | undefined,
  given: boolean,
  pagerEnd: boolean,
): number | "all" | undefined {
  if (!given) {
    return pagerEnd ? 1000 : "all";
  }
  if (text === undefined) {
    return 10;
  }
  if (text === "all") {
    return "all";
  }
  return /^\d+$/u.test(text) ? Number(text) : undefined;
}

const LEVELS = ["emerg", "alert", "crit", "err", "warning", "notice", "info", "debug"];

/** `-p err`, `-p 3` (that level and the more important ones) or `-p warning..err`. */
function readPriorities(text: string): readonly [number, number] | undefined {
  const parts = text.split("..").map((part) => {
    const named = LEVELS.indexOf(part);
    return /^[0-7]$/u.test(part) ? Number(part) : named;
  });
  const [first = -1, second] = parts;
  if (parts.length > 2 || parts.includes(-1)) {
    return undefined;
  }
  return second === undefined ? [0, first] : [Math.min(first, second), Math.max(first, second)];
}

/** A unit name without a type is a service. */
export function unitName(text: string): string {
  return /\.(?:service|socket|target|timer|mount|scope|slice|path|device|swap)$/u.test(text) ||
    /[*?[]/u.test(text)
    ? text
    : `${text}.service`;
}

/** Whether `name` matches the shell pattern `pattern` with `*` and `?`. */
export function matchesUnit(name: string, pattern: string): boolean {
  let index = 0;
  let position = 0;
  let star = -1;
  let starIndex = 0;
  while (index < name.length) {
    const wanted = pattern[position];
    if (wanted === "*") {
      star = position++;
      starIndex = index;
    } else if (wanted === "?" || wanted === name[index]) {
      position++;
      index++;
    } else if (star >= 0) {
      position = star + 1;
      index = ++starIndex;
    } else {
      return false;
    }
  }
  return /^\**$/u.test(pattern.slice(position));
}

/** One entry as `journalctl` and `systemctl status` write it. */
export function journalLine(
  entry: JournalEntry,
  host: string | undefined,
  format: JournalFormat = "short",
): string {
  if (format === "cat") {
    return `${entry.message}\n`;
  }
  const pid = entry.pid === undefined ? "" : `[${String(entry.pid)}]`;
  const from = host === undefined ? "" : `${host} `;
  return `${journalTime(entry.time, format)} ${from}${entry.identifier}${pid}: ${entry.message}\n`;
}

function journalTime(time: number, format: Exclude<JournalFormat, "cat">): string {
  const { year, month, day, hour, minute, second } = utcCalendarTime(time);
  const clock = `${digits(hour)}:${digits(minute)}:${digits(second)}`;
  const date = `${String(year)}-${digits(month)}-${digits(day)}`;
  switch (format) {
    case "short":
      return `${monthName(month)} ${digits(day)} ${clock}`;
    case "short-precise":
      return `${monthName(month)} ${digits(day)} ${clock}.${digits(time % SECOND, 3)}000`;
    case "short-iso":
      return `${date}T${clock}+00:00`;
    case "short-full":
      return `${weekdayName(time)} ${date} ${clock} UTC`;
  }
}

/** The milliseconds of the time units that systemd's `parse_sec` reads. */
const TIME_UNITS: readonly (readonly [RegExp, number])[] = [
  [/^(?:seconds?|sec|s|)$/u, SECOND],
  [/^(?:minutes?|min|m)$/u, 60 * SECOND],
  [/^(?:hours?|hr|h)$/u, 3600 * SECOND],
  [/^(?:days?|d)$/u, DAY],
  [/^(?:weeks?|w)$/u, 7 * DAY],
];

/** A time span such as `1h30min` or `2 hours`. */
function parseSpan(text: string): number | undefined {
  if (!/^\s*(?:\d+\s*[a-z]*\s*)+$/u.test(text)) {
    return undefined;
  }
  let total = 0;
  for (const [, amount = "", name = ""] of text.matchAll(/(\d+)\s*([a-z]*)/gu)) {
    const unit = TIME_UNITS.find(([pattern]) => pattern.test(name));
    if (unit === undefined) {
      return undefined;
    }
    total += Number(amount) * unit[1];
  }
  return total;
}

/** The simple forms of systemd.time(7): `yesterday`, `-1h`, `10 min ago`, `2026-01-05 08:00`. */
export function parseTimestamp(text: string, now: number): number | undefined {
  const midnight = now - (((now % DAY) + DAY) % DAY);
  switch (text) {
    case "now":
      return now;
    case "today":
      return midnight;
    case "yesterday":
      return midnight - DAY;
    case "tomorrow":
      return midnight + DAY;
    default:
      break;
  }
  if (/^[+-]/u.test(text)) {
    const span = parseSpan(text.slice(1));
    return span === undefined ? undefined : text.startsWith("-") ? now - span : now + span;
  }
  if (/^@\d{1,12}$/u.test(text)) {
    return Number(text.slice(1)) * SECOND;
  }
  if (text.endsWith(" ago")) {
    const span = parseSpan(text.slice(0, -" ago".length));
    return span === undefined ? undefined : now - span;
  }
  const match =
    /^(?:(\d{4})-(\d{1,2})-(\d{1,2}))?(?:(?:^|[ T])(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/u.exec(text);
  if (match === null || text === "") {
    return undefined;
  }
  const [, year, month, day, hour = "0", minute = "0", second = "0"] = match;
  const date =
    year === undefined ? midnight : Date.UTC(Number(year), Number(month) - 1, Number(day));
  const shown = utcCalendarTime(date);
  const dateExists = year === undefined || shown.day === Number(day);
  if (!dateExists || Number(hour) > 23 || Number(minute) > 59 || Number(second) > 59) {
    return undefined;
  }
  return date + ((Number(hour) * 60 + Number(minute)) * 60 + Number(second)) * SECOND;
}
