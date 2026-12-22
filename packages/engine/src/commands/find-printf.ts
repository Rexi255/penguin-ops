// The formats of `find -printf` 4.10, following `find/print.c`: `%` with flags, a width and a
// precision and a directive, and backslash escapes. The game keeps only the time of the last
// change, so the directives for other times (`%a`, `%c`) are not simulated.

import { utcCalendarTime } from "../calendar";
import { modeString } from "../file-status";
import { inodeNumber } from "../inode";
import type { Host } from "../world";
import {
  clockTime,
  groupName,
  isoDate,
  MONTHS,
  nanoseconds,
  ownerName,
  shortName,
  weekday,
  WEEKDAYS,
  zeroPad,
} from "./file-details";
import { type FindFile, TYPE_LETTERS } from "./find-file";

/** Writes one part of a format for a file. */
type Part = (file: FindFile, host: Host) => string;

/** A format that `find` can write. */
export interface FindFormat {
  readonly parts: readonly Part[];
  readonly warnings: readonly string[];
}

const ESCAPES: Readonly<Record<string, string>> = {
  a: "\x07",
  b: "\b",
  f: "\f",
  n: "\n",
  r: "\r",
  t: "\t",
  v: "\v",
  "\\": "\\",
};

const DEVICE = 2049;

/** The values of the directives of one letter. */
const DIRECTIVES: Readonly<Record<string, (file: FindFile, host: Host) => string | number>> = {
  p: (file) => file.path,
  f: (file) => file.base,
  h: ({ path }) => (path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "."),
  P: ({ path, start }) => path.slice(start.length).replace(/^\//u, ""),
  H: (file) => file.start,
  d: (file) => file.depth,
  s: ({ status }) => status.size,
  k: ({ status }) => status.blocks / 2,
  b: ({ status }) => status.blocks,
  m: ({ status }) => status.mode.toString(8),
  M: ({ status }) => modeString(status.kind, status.mode),
  u: ({ status }, host) => ownerName(host, status) ?? String(status.owner),
  g: ({ status }, host) => groupName(host, status) ?? String(status.group),
  U: ({ status }) => status.owner,
  G: ({ status }) => status.group,
  y: ({ status }) => TYPE_LETTERS[status.kind],
  Y: ({ otherType }) => otherType(),
  n: ({ status }) => status.links,
  i: ({ canonicalPath, node }) => inodeNumber(node, canonicalPath),
  l: ({ node }) => (node.kind === "symlink" ? node.target : ""),
  F: () => "ext4",
  D: () => DEVICE,
  t: ({ status }) => longTime(status.mtime),
};

/** Directives of the real `find` that the game does not simulate. */
const OTHER_DIRECTIVES = "aAcCBSZ";

/** Reads `format`, or returns "not-simulated" for a directive the game does not have. */
export function parseFindFormat(format: string): FindFormat | "not-simulated" {
  const parts: Part[] = [];
  const warnings: string[] = [];
  const literal = (text: string) => parts.push(() => text);
  const pattern =
    /%([-+ 0#]*)(\d*)(?:\.(\d+))?(T[^]|[^])|\\([0-7]{1,3})|\\([^])|([^%\\]+|[%\\]$)/gu;
  for (const match of format.matchAll(pattern)) {
    const [whole, flags = "", width = "", precision, directive, octal, escape, text] = match;
    if (text !== undefined) {
      literal(text);
    } else if (octal !== undefined) {
      literal(String.fromCodePoint(Number.parseInt(octal, 8) & 0x7f));
    } else if (escape === "c") {
      // `\c` ends the output of the format.
      break;
    } else if (escape !== undefined) {
      const character = ESCAPES[escape];
      if (character === undefined) {
        warnings.push(`warning: unrecognized escape \`\\${escape}'`);
      }
      literal(character ?? whole);
    } else if (directive === "%") {
      literal("%");
    } else {
      const letter = directive ?? "";
      const value = letter.startsWith("T") ? timeDirective(letter.slice(1)) : DIRECTIVES[letter];
      if (value === undefined && (OTHER_DIRECTIVES.includes(letter) || letter.length > 1)) {
        return "not-simulated";
      }
      if (value === undefined) {
        warnings.push(`warning: unrecognized format directive \`%${letter}'`);
        literal(whole);
        continue;
      }
      parts.push((file, host) => {
        const shown = value(file, host);
        const cut = precision === undefined ? String(shown) : String(shown).slice(0, +precision);
        if (flags.includes("-")) {
          return cut.padEnd(Number(width));
        }
        const zeros = flags.includes("0") && (typeof shown === "number" || letter === "m");
        return (letter === "m" && flags.includes("#") ? `0${cut}` : cut).padStart(
          Number(width),
          zeros ? "0" : " ",
        );
      });
    }
  }
  return { parts, warnings };
}

/** Writes `format` for `file`. */
export function formatFile(format: FindFormat, file: FindFile, host: Host): string {
  return format.parts.map((part) => part(file, host)).join("");
}

/** The fraction of a second with the ten digits that `find` writes. */
function fraction(time: number): string {
  return `.${nanoseconds(time)}0`;
}

/** `%t`, like ctime(3) with a fraction. */
function longTime(time: number): string {
  const calendar = utcCalendarTime(time);
  const day = shortName(WEEKDAYS[weekday(time)]);
  const month = shortName(MONTHS[calendar.month - 1]);
  return (
    `${day} ${month} ${String(calendar.day).padStart(2)} ` +
    `${clockTime(calendar)}${fraction(time)} ${String(calendar.year)}`
  );
}

/** `%Tk`: the time of the last change in the format `%k` of strftime(3), or `@` and `+`. */
function timeDirective(letter: string): ((file: FindFile) => string) | undefined {
  const format = timeFormat(letter, 0);
  return format === undefined ? undefined : ({ status }) => timeFormat(letter, status.mtime) ?? "";
}

function timeFormat(letter: string, time: number): string | undefined {
  const calendar = utcCalendarTime(time);
  const { year, month, day, hour, minute, second } = calendar;
  const monthName = MONTHS[month - 1] ?? "";
  const dayName = WEEKDAYS[weekday(time)] ?? "";
  const twelve = hour % 12 === 0 ? 12 : hour % 12;
  switch (letter) {
    case "@":
      return `${String(Math.floor(time / 1000))}${fraction(time)}`;
    case "+":
      return `${isoDate(calendar)}+${clockTime(calendar)}${fraction(time)}`;
    case "a":
      return shortName(dayName);
    case "A":
      return dayName;
    case "b":
    case "h":
      return shortName(monthName);
    case "B":
      return monthName;
    case "d":
      return zeroPad(day);
    case "D":
      return `${zeroPad(month)}/${zeroPad(day)}/${zeroPad(year % 100)}`;
    case "F":
      return isoDate(calendar);
    case "H":
      return zeroPad(hour);
    case "I":
      return zeroPad(twelve);
    case "k":
      return String(hour).padStart(2);
    case "l":
      return String(twelve).padStart(2);
    case "m":
      return zeroPad(month);
    case "M":
      return zeroPad(minute);
    case "p":
      return hour < 12 ? "AM" : "PM";
    case "S":
      return zeroPad(second) + fraction(time);
    case "T":
      return clockTime(calendar) + fraction(time);
    case "y":
      return zeroPad(year % 100);
    case "Y":
      return String(year);
    case "Z":
      return "UTC";
    default:
      return undefined;
  }
}
