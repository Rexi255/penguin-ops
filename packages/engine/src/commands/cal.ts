// The calendars `cal` and `ncal` of Debian's package ncal: months as weeks in rows (`cal`) or in
// columns (`ncal`). Weeks start on Sunday unless `-M` is given, and England's change from the
// Julian to the Gregorian calendar in September 1752 is there too. The real commands show today
// in reverse video on the terminal; the game leaves that out.

import { utcCalendarTime } from "../calendar";
import type { CommandInvocation, RegisteredCommand } from "../command-registry";
import type { CommandResult } from "../interpreter";
import { DAY_NAMES, daysFromDate, daysInMonth, MONTH_NAMES, weekdayOf } from "./date-calendar";
import { defineUsageCommand, flag, withValue } from "./system-options";

const USAGE_ERROR = 64;

/** `ncal` and `cal` show at most this many weeks of a month. */
const WEEKS = 6;

/** The first month with days of the Gregorian calendar, counted like `Month`, and its gap. */
const SWITCH_MONTH = 1752 * 12 + 8;
const LAST_JULIAN_DAY = 2;
const FIRST_GREGORIAN_DAY = 14;

/** A month as the number of months since the year 0. */
type Month = number;

const USAGE = `Usage: cal [general options] [-jy] [[month] year]
       cal [general options] [-j] [-m month] [year]
       ncal -C [general options] [-jy] [[month] year]
       ncal -C [general options] [-j] [-m month] [year]
       ncal [general options] [-bhJjpwySM] [-H yyyy-mm-dd] [-s country_code] [[month] year]
       ncal [general options] [-bhJeoSM] [year]
General options: [-31] [-A months] [-B months] [-d yyyy-mm]
`;

const yearOf = (month: Month): number => Math.floor(month / 12);
const nameOf = (month: Month): string => MONTH_NAMES[month % 12] ?? "";

/** The number of the day, continuous across the change of the calendar. */
function dayNumber(month: Month, day: number): number {
  const [year, monthOfYear] = [yearOf(month), (month % 12) + 1];
  const isJulian = month < SWITCH_MONTH || (month === SWITCH_MONTH && day <= LAST_JULIAN_DAY);
  if (!isJulian) {
    return daysFromDate(year, monthOfYear, day);
  }
  // The Julian calendar has a leap day in every century.
  const marchYear = monthOfYear < 3 ? year - 1 : year;
  const skipped = Math.floor(marchYear / 100) - Math.floor(marchYear / 400) - 2;
  return daysFromDate(year, monthOfYear, day) + skipped;
}

/** The days of a month; September 1752 has only 19. */
function daysOf(month: Month): readonly number[] {
  const year = yearOf(month);
  const isJulianLeap = month < SWITCH_MONTH && month % 12 === 1 && year % 4 === 0;
  const count = isJulianLeap ? 29 : daysInMonth(year, (month % 12) + 1);
  const days = Array.from({ length: count }, (_, index) => index + 1);
  return month === SWITCH_MONTH
    ? days.filter((day) => day <= LAST_JULIAN_DAY || day >= FIRST_GREGORIAN_DAY)
    : days;
}

interface CalendarStyle {
  /** Days of the year instead of days of the month (`-j`). */
  readonly julian: boolean;
  /** The first day of the week: 0 for Sunday, 1 for Monday. */
  readonly weekStart: number;
}

/** The cells of a month: `WEEKS` weeks of seven days, `undefined` where the month has none. */
function cellsOf(month: Month, { julian, weekStart }: CalendarStyle): (number | undefined)[] {
  const cells = new Array<number | undefined>(WEEKS * 7).fill(undefined);
  const offset = (weekdayOf(dayNumber(month, 1)) - weekStart + 7) % 7;
  const beforeYear = dayNumber(month - (month % 12), 1) - 1;
  for (const [index, day] of daysOf(month).entries()) {
    cells[offset + index] = julian ? dayNumber(month, day) - beforeYear : day;
  }
  return cells;
}

function center(text: string, width: number): string {
  return " ".repeat(Math.max(0, Math.floor((width - text.length) / 2))) + text;
}

/** The name of a weekday, counted from the first day of the week, in two letters. */
function dayName(index: number, { weekStart }: CalendarStyle): string {
  return (DAY_NAMES[(index + weekStart) % 7] ?? "").slice(0, 2);
}

/** The lines of a row of months in the style of `cal`, below the names of the months. */
function weeksInRows(months: readonly Month[], style: CalendarStyle): readonly string[] {
  const width = style.julian ? 3 : 2;
  const header = Array.from({ length: 7 }, (_, index) => dayName(index, style).padStart(width));
  const lines = [months.map(() => `${header.join(" ")}  `).join("")];
  const cells = months.map((month) => cellsOf(month, style));
  for (let week = 0; week < WEEKS; week++) {
    const weeks = cells.map((days) =>
      days
        .slice(week * 7, week * 7 + 7)
        .map((day) => String(day ?? "").padStart(width))
        .join(" "),
    );
    lines.push(weeks.map((text) => `${text}  `).join(""));
  }
  return lines;
}

/** The same in the style of `ncal`: every weekday has a line. */
function weeksInColumns(months: readonly Month[], style: CalendarStyle): readonly string[] {
  const width = style.julian ? 4 : 3;
  const cells = months.map((month) => cellsOf(month, style));
  return Array.from({ length: 7 }, (_, weekday) => {
    const days = cells.flatMap((month) => month.filter((_day, index) => index % 7 === weekday));
    return dayName(weekday, style) + days.map((day) => String(day ?? "").padStart(width)).join("");
  });
}

/** All months from `first` to `last`. */
function calendar(first: Month, last: Month, style: CalendarStyle, inColumns: boolean): string {
  const weekWidth = style.julian ? 4 : 3;
  const width = inColumns ? WEEKS * weekWidth : 7 * weekWidth - 1;
  const perRow = inColumns ? (style.julian ? 3 : 4) : style.julian ? 2 : 3;
  // Several months of one year have the year above them, not next to each name.
  const hasYearLine = first !== last && yearOf(first) === yearOf(last);
  const lines = hasYearLine ? [center(String(yearOf(first)), perRow * width)] : [];
  for (let start = first; start <= last; start += perRow) {
    if (start !== first) {
      lines.push("");
    }
    const months = Array.from(
      { length: Math.min(perRow, last - start + 1) },
      (_, index) => start + index,
    );
    const titles = months.map((month) =>
      hasYearLine ? nameOf(month) : `${nameOf(month)} ${String(yearOf(month))}`,
    );
    lines.push(
      inColumns
        ? `    ${titles.map((title) => title.padEnd(width)).join("")}`
        : titles.map((title) => `${center(title, width).padEnd(width)}  `).join(""),
      ...(inColumns ? weeksInColumns(months, style) : weeksInRows(months, style)),
    );
  }
  return `${lines.join("\n")}\n`;
}

/** The month of the year, from 0, that a number or a name (at least three letters) means. */
function parseMonth(text: string): number | undefined {
  if (/^\d+$/u.test(text)) {
    const number = Number(text);
    return number >= 1 && number <= 12 ? number - 1 : undefined;
  }
  const word = text.toLowerCase();
  const index = MONTH_NAMES.findIndex((name) => {
    const lower = name.toLowerCase();
    return word === lower || word === lower.slice(0, 3);
  });
  return index === -1 ? undefined : index;
}

type CalOption =
  | "three"
  | "one"
  | "after"
  | "before"
  | "calendar"
  | "date"
  | "month"
  | "ncal"
  | "no-highlight"
  | "monday"
  | "sunday"
  | "day-of-year"
  | "year"
  | "easter"
  | "highlight"
  | "country"
  | "weeks";

/** An error of a wrong argument, with its exit status. */
class CalError extends Error {}

function defineCalendar(commandName: string): RegisteredCommand {
  return defineUsageCommand<CalOption>({
    name: commandName,
    options: [
      { id: "three", short: "3", argument: "none" },
      { id: "one", short: "1", argument: "none" },
      withValue("after", "A", ""),
      withValue("before", "B", ""),
      flag("calendar", "C", ""),
      flag("calendar", "b", ""),
      withValue("date", "d", ""),
      flag("easter", "e", ""),
      flag("easter", "o", ""),
      flag("easter", "J", ""),
      withValue("highlight", "H", ""),
      flag("no-highlight", "h", ""),
      flag("day-of-year", "j", ""),
      flag("monday", "M", ""),
      withValue("month", "m", ""),
      flag("ncal", "N", ""),
      flag("country", "p", ""),
      withValue("country", "s", ""),
      flag("sunday", "S", ""),
      flag("weeks", "w", ""),
      flag("year", "y", ""),
    ],
    simulated: [
      "three",
      "one",
      "after",
      "before",
      "calendar",
      "date",
      "month",
      "ncal",
      "no-highlight",
      "monday",
      "sunday",
      "day-of-year",
      "year",
    ],
    usageErrorStatus: USAGE_ERROR,
    usage: () => USAGE,
    run: (invocation) => {
      try {
        return runCalendar(invocation, commandName === "ncal");
      } catch (failure) {
        if (!(failure instanceof CalError)) {
          throw failure;
        }
        invocation.stderr(`${invocation.name}: ${failure.message}\n`);
        return { exitStatus: USAGE_ERROR };
      }
    },
  });
}

function runCalendar(
  { clock, options, operands, stdout, stderr }: CommandInvocation<CalOption>,
  startsInColumns: boolean,
): CommandResult {
  const now = utcCalendarTime(clock.now());
  let [year, month] = [now.year, now.month - 1];
  let isYear = false;
  let [before, after] = [0, 0];
  let inColumns = startsInColumns;
  let style: CalendarStyle = { julian: false, weekStart: 0 };
  const setMonth = (text: string): void => {
    const parsed = parseMonth(text);
    if (parsed === undefined) {
      throw new CalError(`${text} is neither a month number (1..12) nor a name`);
    }
    month = parsed;
  };
  const setYear = (text: string): void => {
    year = /^\d+$/u.test(text) ? Number(text) : 0;
    if (year < 1 || year > 9999) {
      throw new CalError(`year \`${text}' not in range 1..9999`);
    }
  };
  const count = (text: string): number => {
    if (!/^\d{1,4}$/u.test(text)) {
      throw new CalError("Argument must be positive");
    }
    return Number(text);
  };
  let hasMonth = false;
  for (const { id, argument = "" } of options) {
    switch (id) {
      case "three":
        [before, after] = [1, 1];
        break;
      case "one":
        [before, after] = [0, 0];
        break;
      case "after":
        after = count(argument);
        break;
      case "before":
        before = count(argument);
        break;
      case "calendar":
        inColumns = false;
        break;
      case "ncal":
        inColumns = true;
        break;
      case "date": {
        const [, yearText, monthText] = /^(\d+)-(\d+)$/u.exec(argument) ?? [];
        if (yearText === undefined || monthText === undefined) {
          throw new CalError(`${argument} is not in the format yyyy-mm`);
        }
        setYear(yearText);
        setMonth(monthText);
        break;
      }
      case "month":
        setMonth(argument);
        hasMonth = true;
        break;
      case "monday":
        style = { ...style, weekStart: 1 };
        break;
      case "sunday":
        style = { ...style, weekStart: 0 };
        break;
      case "day-of-year":
        style = { ...style, julian: true };
        break;
      case "year":
        isYear = true;
        break;
      case "no-highlight":
      case "easter":
      case "highlight":
      case "country":
      case "weeks":
        break;
    }
  }
  const [first, second] = operands;
  if (operands.length > 2) {
    stderr(USAGE);
    return { exitStatus: USAGE_ERROR };
  }
  if (first !== undefined && second !== undefined) {
    setMonth(first);
    setYear(second);
  } else if (first !== undefined) {
    setYear(first);
    isYear ||= !hasMonth;
  }
  const base = year * 12;
  const [start, end] = isYear ? [base, base + 11] : [base + month - before, base + month + after];
  stdout(calendar(Math.max(start, 12), end, style, inColumns));
  return { exitStatus: 0 };
}

export const cal = defineCalendar("cal");
export const ncal = defineCalendar("ncal");
