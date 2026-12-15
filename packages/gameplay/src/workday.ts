// The time of day in the office (ROADMAP M4.D7a, ADR 0150): every chapter is one working day of
// the player at Gnomefield, and the clock on the player's desk follows how far the chapter is
// solved. A chapter starts at 08:30 and ends at 17:30 when its last ticket is solved; the tickets
// between move the clock in equal parts. Chapter 0 is a Monday, and the days go on from Monday to
// Friday. The clock is part of the simulated world, so its weekdays are English like the world's.
// It is derived from the progress alone: the save keeps nothing of it, and the game clock of the
// shell (ADR 0104) stays as it is.

import type { ChapterProgress } from "./progression";

/** The minutes since midnight when a chapter's working day starts: 08:30. */
export const WORKDAY_START = 8 * 60 + 30;

/** The minutes since midnight when a chapter's working day ends: 17:30. */
export const WORKDAY_END = 17 * 60 + 30;

/** The working days of the week, as the clock of the simulated workstation writes them. */
export const WORKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri"] as const;

/** The steps of daylight from morning (0) to evening (`DAYLIGHT_STEPS - 1`). */
export const DAYLIGHT_STEPS = 5;

export interface WorkdayClock {
  /** The weekday, such as `Mon`. */
  readonly weekday: (typeof WORKDAYS)[number];
  /** The time of day in minutes since midnight. */
  readonly minutes: number;
  /** How late in the working day it is, from 0 (morning) to `DAYLIGHT_STEPS - 1` (evening). */
  readonly daylight: number;
}

/**
 * The clock of the chapter at `chapterIndex` (0 for the first chapter) with `progress`: the time
 * moves from `WORKDAY_START` to `WORKDAY_END` with the share of its tickets that is solved, cut
 * to whole minutes; a chapter without tickets stays in the morning. Throws a RangeError for an
 * index that is not a whole number of at least 0.
 */
export function workdayClock(chapterIndex: number, progress: ChapterProgress): WorkdayClock {
  if (!Number.isInteger(chapterIndex) || chapterIndex < 0) {
    throw new RangeError(`the chapter index ${String(chapterIndex)} is not a whole number >= 0`);
  }
  const share = progress.count === 0 ? 0 : Math.min(1, progress.solved / progress.count);
  const weekday = WORKDAYS[chapterIndex % WORKDAYS.length] ?? "Mon";
  return {
    weekday,
    minutes: WORKDAY_START + Math.floor(share * (WORKDAY_END - WORKDAY_START)),
    daylight: Math.round(share * (DAYLIGHT_STEPS - 1)),
  };
}

/** The clock as the workstation shows it: `Mon 09:14`. */
export function formatWorkdayClock(clock: WorkdayClock): string {
  const hours = Math.floor(clock.minutes / 60);
  const minutes = clock.minutes % 60;
  return `${clock.weekday} ${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}
