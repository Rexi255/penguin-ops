// Dates as people write them, for `date -d`, following the rules of gnulib's `parse_datetime`:
// a text is a list of items (a date, a time of day, a weekday, a time zone, relative items such
// as `+2 days` and `yesterday`), each kind at most once except the relative ones. The military
// time zones of one letter other than `Z` are not known.

import { utcCalendarTime } from "../calendar";
import {
  DAY_NAMES,
  daysFromDate,
  MILLISECONDS_PER_DAY,
  MONTH_NAMES,
  weekdayOf,
} from "./date-calendar";

const MILLISECONDS_PER_MINUTE = 60_000;

/** Time zones by name with their distance to UTC in minutes. */
const ZONES: ReadonlyMap<string, number> = new Map([
  ["z", 0],
  ["utc", 0],
  ["ut", 0],
  ["gmt", 0],
  ["wet", 0],
  ["west", 60],
  ["bst", 60],
  ["cet", 60],
  ["cest", 120],
  ["met", 60],
  ["mest", 120],
  ["eet", 120],
  ["eest", 180],
  ["msk", 180],
  ["ist", 330],
  ["jst", 540],
  ["est", -300],
  ["edt", -240],
  ["cst", -360],
  ["cdt", -300],
  ["mst", -420],
  ["mdt", -360],
  ["pst", -480],
  ["pdt", -420],
]);

const ORDINALS: ReadonlyMap<string, number> = new Map([
  ["last", -1],
  ["this", 0],
  ["next", 1],
  ["first", 1],
  ["third", 3],
  ["fourth", 4],
  ["fifth", 5],
  ["sixth", 6],
  ["seventh", 7],
  ["eighth", 8],
  ["ninth", 9],
  ["tenth", 10],
  ["eleventh", 11],
  ["twelfth", 12],
]);

type Unit = "months" | "days" | "milliseconds";

const UNITS: ReadonlyMap<string, readonly [unit: Unit, factor: number]> = new Map([
  ["year", ["months", 12]],
  ["month", ["months", 1]],
  ["fortnight", ["days", 14]],
  ["week", ["days", 7]],
  ["day", ["days", 1]],
  ["hour", ["milliseconds", 3_600_000]],
  ["minute", ["milliseconds", 60_000]],
  ["min", ["milliseconds", 60_000]],
  ["second", ["milliseconds", 1000]],
  ["sec", ["milliseconds", 1000]],
]);

const DAY_SHIFTS: ReadonlyMap<string, number> = new Map([
  ["yesterday", -1],
  ["today", 0],
  ["now", 0],
  ["tomorrow", 1],
]);

/** The names that mean the month or weekday `name`: the whole name and the first letters. */
function indexOfName(names: readonly string[], word: string, others: ReadonlyMap<string, number>) {
  const index = names.findIndex(
    (name) => name.toLowerCase() === word || name.slice(0, 3).toLowerCase() === word,
  );
  return index >= 0 ? index : others.get(word);
}

const OTHER_MONTHS: ReadonlyMap<string, number> = new Map([["sept", 8]]);
const OTHER_DAYS: ReadonlyMap<string, number> = new Map([
  ["tues", 2],
  ["wednes", 3],
  ["thur", 4],
  ["thurs", 4],
]);

interface DateItem {
  readonly year: number | undefined;
  readonly month: number;
  readonly day: number;
}

/** Collects the items of one text. */
class DateText {
  date: DateItem | undefined;
  /** The time of day in milliseconds. */
  time: number | undefined;
  weekday: { readonly day: number; readonly ordinal: number } | undefined;
  /** The time zone, in minutes east of UTC. */
  zone: number | undefined;
  relative: Record<Unit, number> | undefined;
  private rest: string;

  constructor(text: string) {
    this.rest = text.toLowerCase().trim();
  }

  /** Reads all items; false if the text is not a date. */
  read(): boolean {
    while (this.rest !== "") {
      if (!this.item()) {
        return false;
      }
      this.rest = this.rest.replace(/^[\s,]+/u, "");
    }
    return true;
  }

  /** Takes the start of the rest if it matches `pattern`. */
  private take(pattern: RegExp): readonly (string | undefined)[] | undefined {
    const match = pattern.exec(this.rest);
    if (match === null) {
      return undefined;
    }
    this.rest = this.rest.slice(match[0].length);
    return match;
  }

  private item(): boolean {
    return this.numericDate() ?? this.timeOfDay() ?? this.wordItem() ?? this.number();
  }

  /** `2026-01-05` (also before `T10:30`), `2026/01/05`, `01/05/2026` and `1/5`. */
  private numericDate(): boolean | undefined {
    const iso = this.take(/^(\d+)([-/])(\d+)\2(\d+)(?:t(?=\d))?/u);
    if (iso !== undefined) {
      const [, first = "", separator, second = "", third = ""] = iso;
      return separator === "-" || first.length >= 4
        ? this.setDate(fullYear(first), Number(second), Number(third))
        : this.setDate(fullYear(third), Number(first), Number(second));
    }
    const american = this.take(/^(\d+)\/(\d+)/u);
    return american === undefined
      ? undefined
      : this.setDate(undefined, Number(american[1]), Number(american[2]));
  }

  private setDate(year: number | undefined, month: number, day: number): boolean {
    const isFirst = this.date === undefined;
    this.date = { year, month, day };
    return isFirst;
  }

  /** `10:30`, `10:30:15.5`, `10:30 pm`, `10am`, each with an offset such as `+02:00`. */
  private timeOfDay(): boolean | undefined {
    const time =
      this.take(/^(\d{1,2}):(\d{2})(?::(\d{2})(?:[.,](\d+))?)?(?:\s*([ap])\.?m\.?(?![a-z]))?/u) ??
      this.take(/^(\d{1,2})()()()\s*([ap])\.?m\.?(?![a-z])/u);
    if (time === undefined) {
      return undefined;
    }
    const [, hourText, minuteText, secondText, fraction, half] = time;
    let hour = Number(hourText);
    const minute = Number(minuteText ?? 0);
    const second = Number(secondText ?? 0);
    const isTime =
      minute < 60 && second < 60 && (half === undefined ? hour < 24 : hour >= 1 && hour <= 12);
    if (!isTime || this.time !== undefined) {
      return false;
    }
    if (half !== undefined) {
      hour = (hour % 12) + (half === "p" ? 12 : 0);
    }
    const milliseconds = Number((fraction ?? "").padEnd(3, "0").slice(0, 3));
    this.time = ((hour * 60 + minute) * 60 + second) * 1000 + milliseconds;
    return half === undefined ? this.offset(0) : true;
  }

  /** An offset such as `+0200`, `+02:00` or `+2`, if one follows, added to `zone`. */
  private offset(zone: number): boolean {
    const offset = this.take(/^\s*([-+])\s*(\d{1,2})(?::?(\d{2}))?(?!\d)/u);
    if (offset === undefined) {
      return true;
    }
    const minutes = Number(offset[2]) * 60 + Number(offset[3] ?? 0);
    const isFirst = this.zone === undefined;
    this.zone = zone + (offset[1] === "-" ? -minutes : minutes);
    return isFirst && minutes <= 24 * 60;
  }

  /** Items with words: months, weekdays, time zones and relative items. */
  private wordItem(): boolean | undefined {
    const [text = "", sign, number, word = ""] =
      /^([-+]?)\s*(\d*)[\s-]*([a-z]+)\.?/u.exec(this.rest) ?? [];
    if (text === "") {
      return undefined;
    }
    const month = indexOfName(MONTH_NAMES, word, OTHER_MONTHS);
    if (month !== undefined && sign === "") {
      this.rest = this.rest.slice(text.length);
      return this.monthDate(month + 1, number ?? "");
    }
    const ordinal = number === "" && sign === "" ? ORDINALS.get(word) : undefined;
    if (ordinal !== undefined) {
      this.rest = this.rest.slice(text.length);
      const [, next = ""] = this.take(/^\s*([a-z]+)\.?/u) ?? [];
      return this.countedItem(next, ordinal);
    }
    const shift = DAY_SHIFTS.get(word);
    const zone = ZONES.get(word);
    if (number === "" && sign === "" && (shift !== undefined || zone !== undefined)) {
      this.rest = this.rest.slice(text.length);
      if (shift !== undefined) {
        this.add("days", shift);
        return true;
      }
      const isFirst = this.zone === undefined;
      this.zone = undefined;
      const isOffset = this.offset(zone ?? 0);
      this.zone ??= zone;
      return isFirst && isOffset;
    }
    if (number !== "" && !UNITS.has(singular(word)) && sign === "") {
      const day = indexOfName(DAY_NAMES, word, OTHER_DAYS);
      if (day === undefined) {
        return undefined;
      }
    }
    this.rest = this.rest.slice(text.length);
    const isDay = indexOfName(DAY_NAMES, word, OTHER_DAYS) !== undefined;
    const count = number === "" ? (isDay ? 0 : 1) : Number(number);
    return this.countedItem(word, sign === "-" ? -count : count);
  }

  /** `5 Jan`, `5 Jan 2026`, `Jan 5`, `Jan 5, 2026` and `22-Dec-2026`. */
  private monthDate(month: number, dayBefore: string): boolean {
    const day = dayBefore === "" ? this.take(/^[\s-]*(\d{1,2})(?![\d:])/u)?.[1] : dayBefore;
    if (day === undefined) {
      return false;
    }
    const year = this.take(/^[\s,-]*(\d{2,})(?![\d:]|\s*(?:am|pm|[a-z]))/u)?.[1];
    return this.setDate(year === undefined ? undefined : fullYear(year), month, Number(day));
  }

  /** `count` times a unit, with `ago` turned around, or the weekday `word`. */
  private countedItem(word: string, count: number): boolean {
    const weekday = indexOfName(DAY_NAMES, word, OTHER_DAYS);
    if (weekday !== undefined) {
      const isFirst = this.weekday === undefined;
      this.weekday = { day: weekday, ordinal: count };
      return isFirst;
    }
    const unit = UNITS.get(singular(word));
    if (unit === undefined) {
      return false;
    }
    const isAgo = this.take(/^\s*ago(?![a-z])/u) !== undefined;
    this.add(unit[0], count * unit[1] * (isAgo ? -1 : 1));
    return true;
  }

  private add(unit: Unit, amount: number): void {
    this.relative ??= { months: 0, days: 0, milliseconds: 0 };
    this.relative[unit] += amount;
  }

  /** A number alone: the year after a date, `20260105`, `1230` or an hour. */
  private number(): boolean {
    const [, digits = ""] = this.take(/^(\d+)(?![\w:])/u) ?? [];
    if (digits === "") {
      return false;
    }
    const value = Number(digits);
    const { date } = this;
    if (date !== undefined && date.year === undefined && this.relative === undefined) {
      this.date = { ...date, year: fullYear(digits) };
      return true;
    }
    if (digits.length > 4) {
      const [year, month] = [Math.floor(value / 10_000), Math.floor(value / 100) % 100];
      return this.setDate(year, month, value % 100);
    }
    const hour = digits.length <= 2 ? value : Math.floor(value / 100);
    const minute = digits.length <= 2 ? 0 : value % 100;
    if (this.time !== undefined || hour > 23 || minute > 59) {
      return false;
    }
    this.time = (hour * 60 + minute) * MILLISECONDS_PER_MINUTE;
    return true;
  }
}

/** `days` as `day`; the units and only they have a plural. */
function singular(word: string): string {
  return word.replace(/s$/u, "");
}

/** A year of one or two digits means 1969 to 2068. */
function fullYear(digits: string): number {
  const year = Number(digits);
  return digits.length > 2 ? year : year + (year < 69 ? 2000 : 1900);
}

/**
 * The time that `text` means at the time `now`, both in milliseconds since the epoch, or
 * `undefined` if it is not a date.
 */
export function parseDate(text: string, now: number): number | undefined {
  const seconds = /^\s*@([-+]?\d+)(?:[.,](\d+))?\s*$/u.exec(text);
  if (seconds !== null) {
    const milliseconds = Number((seconds[2] ?? "").padEnd(3, "0").slice(0, 3));
    const time = Number(seconds[1]) * 1000 + milliseconds;
    return Number.isSafeInteger(time) ? time : undefined;
  }
  const items = new DateText(text);
  if (!items.read()) {
    return undefined;
  }
  const { date, weekday, relative } = items;
  const today = utcCalendarTime(now);
  const year = date?.year ?? today.year;
  const month = date?.month ?? today.month;
  const day = date?.day ?? today.day;
  const isDate = month >= 1 && month <= 12 && day >= 1;
  if (!isDate || day > daysFromDate(year, month + 1, 1) - daysFromDate(year, month, 1)) {
    return undefined;
  }
  let days = daysFromDate(year, month, day);
  if (weekday !== undefined && date === undefined) {
    const distance = weekday.day - weekdayOf(days);
    const passed = weekday.ordinal > 0 && distance !== 0 ? 1 : 0;
    days += ((distance + 7) % 7) + 7 * (weekday.ordinal - passed);
  }
  if (relative !== undefined && relative.months !== 0) {
    const base = utcCalendarTime(days * MILLISECONDS_PER_DAY);
    days = daysFromDate(base.year, base.month + relative.months, base.day);
  }
  days += relative?.days ?? 0;
  // Only relative items keep the time of day of now.
  const keepsTime = relative !== undefined && date === undefined && weekday === undefined;
  const timeOfDay = now - Math.floor(now / MILLISECONDS_PER_DAY) * MILLISECONDS_PER_DAY;
  const time =
    days * MILLISECONDS_PER_DAY +
    (items.time ?? (keepsTime ? timeOfDay : 0)) +
    (relative?.milliseconds ?? 0) -
    (items.zone ?? 0) * MILLISECONDS_PER_MINUTE;
  return Number.isSafeInteger(time) ? time : undefined;
}
