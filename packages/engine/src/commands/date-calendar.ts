// Calendar arithmetic for `date` and `cal` on top of `utcCalendarTime`: the way from a date to
// the time, weekdays, and the week numbers of strftime(3). The hosts run on UTC.

import { type CalendarTime, utcCalendarTime } from "../calendar";

export const MILLISECONDS_PER_DAY = 86_400_000;

export const MONTH_NAMES = [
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

/** The days of the week, starting with Sunday as 0 like C's `tm_wday`. */
export const DAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

/**
 * The days from 1970-01-01 to the date. A month outside 1 to 12 or a day outside the month moves
 * on into other months, as mktime(3) does it: day 0 is the last day of the month before.
 */
export function daysFromDate(year: number, month: number, day: number): number {
  const monthIndex = year * 12 + month - 1;
  const fullYear = Math.floor(monthIndex / 12);
  const monthOfYear = monthIndex - fullYear * 12;
  // Years that start in March have the leap day at their end.
  const shiftedYear = monthOfYear < 2 ? fullYear - 1 : fullYear;
  const shiftedMonth = (monthOfYear + 10) % 12;
  const leapDays =
    Math.floor(shiftedYear / 4) - Math.floor(shiftedYear / 100) + Math.floor(shiftedYear / 400);
  const dayOfYear = Math.floor((153 * shiftedMonth + 2) / 5) + day - 1;
  return 365 * shiftedYear + leapDays + dayOfYear - 719_468;
}

export function daysInMonth(year: number, month: number): number {
  return daysFromDate(year, month + 1, 1) - daysFromDate(year, month, 1);
}

/** The weekday of the day `days` after 1970-01-01, a Thursday; Sunday is 0. */
export function weekdayOf(days: number): number {
  return (((days + 4) % 7) + 7) % 7;
}

/** The time `time` with what strftime(3) needs beyond the date. */
export interface CalendarDetails extends CalendarTime {
  readonly weekday: number;
  /** The day of the year from 1. */
  readonly dayOfYear: number;
  /** The year and week number of ISO 8601: weeks start on Monday, week 1 has 4 January. */
  readonly isoYear: number;
  readonly isoWeek: number;
}

export function calendarDetails(time: number): CalendarDetails {
  const calendar = utcCalendarTime(time);
  const days = Math.floor(time / MILLISECONDS_PER_DAY);
  const weekday = weekdayOf(days);
  // The Thursday of the week decides to which year the week belongs.
  const thursday = days - ((weekday + 6) % 7) + 3;
  const isoYear = utcCalendarTime(thursday * MILLISECONDS_PER_DAY).year;
  return {
    ...calendar,
    weekday,
    dayOfYear: days - daysFromDate(calendar.year, 1, 1) + 1,
    isoYear,
    isoWeek: Math.floor((thursday - daysFromDate(isoYear, 1, 1)) / 7) + 1,
  };
}
