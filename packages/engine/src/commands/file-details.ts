// What the file commands (`stat`, `find`, `du`, `tree`, `chmod` and so on) share: stat(2) of a
// path, the names of paths below a directory, inode numbers and dates.
//
// The game's nodes have no inodes. The inode number of a file is derived from its canonical path,
// so it is the same in every command and every game, but unlike on a real system it changes when
// the file is renamed.

import { type CalendarTime, utcCalendarTime } from "../calendar";
import { hostOf } from "../fs-tree";
import { lookup, type LookupResult } from "../lookup";
import { shellQuote } from "../quote";
import type { Session } from "../session";
import { findGroupByGid, findUserByUid, type Host, type World } from "../world";
import type { FileStatus } from "../file-status";

/** stat(2) of `path` as the session's user with its working directory. */
export function statPath(world: World, session: Session, path: string): LookupResult {
  return lookup(hostOf(world, session).root, session.credentials, session.cwd, path);
}

/** The path of the entry `name` of the directory `directory`, as gnulib's fts joins them. */
export function childPath(directory: string, name: string): string {
  return directory.endsWith("/") ? directory + name : `${directory}/${name}`;
}

/** coreutils' `quotef`: a file name at the start of a message, where a colon needs quotes too. */
export function quotef(name: string): string {
  return shellQuote(name, ":");
}

/** The name of the owner of `status`, or `undefined` if the UID has no user. */
export function ownerName(host: Host, status: FileStatus): string | undefined {
  return findUserByUid(host, status.owner)?.name;
}

/** The name of the group of `status`, or `undefined` if the GID has no group. */
export function groupName(host: Host, status: FileStatus): string | undefined {
  return findGroupByGid(host, status.group)?.name;
}

/** The inode of the root directory of an ext4 file system. */
const ROOT_INODE = 2;

/** The first inode number the game gives to other files, and how many there are. */
const FIRST_INODE = 131_073;
const INODE_COUNT = 1_900_000;

/** The inode number of the node at the canonical absolute `path` (FNV-1a of the path). */
export function inodeNumber(path: string): number {
  if (path === "/") {
    return ROOT_INODE;
  }
  let hash = 0x811c9dc5;
  for (const character of path) {
    hash = Math.imul(hash ^ (character.codePointAt(0) ?? 0), 0x01000193) >>> 0;
  }
  return FIRST_INODE + (hash % INODE_COUNT);
}

export const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

export const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

const DAY = 86_400_000;
const SECOND = 1000;

/** The day of the week of `time`, from 0 (Sunday) to 6; 1970-01-01 was a Thursday. */
export function weekday(time: number): number {
  return (((Math.floor(time / DAY) + 4) % 7) + 7) % 7;
}

/** `value` with zeros in front up to `width` digits. */
export function zeroPad(value: number, width = 2): string {
  return String(value).padStart(width, "0");
}

/** The nanoseconds of `time` after its full second, as nine digits. */
export function nanoseconds(time: number): string {
  return `${zeroPad(((time % SECOND) + SECOND) % SECOND, 3)}000000`;
}

/** The date like `%Y-%m-%d`. */
export function isoDate(time: CalendarTime): string {
  return `${zeroPad(time.year, 4)}-${zeroPad(time.month)}-${zeroPad(time.day)}`;
}

/** The time of day like `%H:%M:%S`. */
export function clockTime(time: CalendarTime): string {
  return `${zeroPad(time.hour)}:${zeroPad(time.minute)}:${zeroPad(time.second)}`;
}

/** The time as `stat` writes it: `2026-12-22 09:30:00.000000000 +0000`. */
export function fullTime(time: number): string {
  const calendar = utcCalendarTime(time);
  return `${isoDate(calendar)} ${clockTime(calendar)}.${nanoseconds(time)} +0000`;
}

/** The short name of a month or a weekday. */
export function shortName(name: string | undefined): string {
  return (name ?? "").slice(0, 3);
}

/** Half a Gregorian year in milliseconds, after which `ls -l` shows the year. */
const SIX_MONTHS = 15_778_476_000;

/** The time like `ls -l`: `Dec 22 09:30`, or `Dec 22  2025` if it is old or in the future. */
export function listingTime(time: number, now: number): string {
  const calendar = utcCalendarTime(time);
  const date = `${shortName(MONTHS[calendar.month - 1])} ${String(calendar.day).padStart(2)}`;
  return now - SIX_MONTHS < time && time <= now
    ? `${date} ${zeroPad(calendar.hour)}:${zeroPad(calendar.minute)}`
    : `${date}  ${zeroPad(calendar.year, 4)}`;
}

/**
 * gnulib's `human_readable` with `human_autoscale` and a ceiling: at most three digits and the
 * letter of a power of `base`, such as `512`, `4.0K` or `12M`; `du -h`.
 */
export function humanSize(bytes: number, base: 1000 | 1024): string {
  const letters = base === 1000 ? "kMGTPE" : "KMGTPE";
  let unit = 1;
  let power = 0;
  // A value that rounds up to the base moves to the next unit: 1023.5K is 1.0M.
  while (Math.ceil(bytes / unit) >= base && power < letters.length) {
    unit *= base;
    power++;
  }
  if (power === 0) {
    return String(bytes);
  }
  const tenths = Math.ceil((bytes * 10) / unit);
  const number = tenths < 100 ? (tenths / 10).toFixed(1) : String(Math.ceil(bytes / unit));
  return `${number}${letters.charAt(power - 1)}`;
}
