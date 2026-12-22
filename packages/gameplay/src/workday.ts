// The time of day in the office (ROADMAP M4.D7a, ADR 0150): every chapter is one working day of
// the player at Gnomefield, and the clock on the player's desk follows how far the chapter is
// solved. A chapter starts at 08:30 and ends at 17:30 when its last ticket is solved; the tickets
// between move the clock in equal parts. Chapter 0 is a Monday, and the days go on from Monday to
// Friday. The clock is part of the simulated world, so its weekdays are English like the world's.
// It is derived from the progress alone: the save keeps nothing of the clock itself, and the game
// clock of the shell (ADR 0104) stays as it is. Mails and achievements are stamped with the clock
// (`workdayTime`, ADR 0184).

import type { Chapter } from "@penguin-ops/content";

import { GAME_START_TIME } from "./new-game";
import { chapterProgress, type ChapterProgress } from "./progression";

/** The minutes since midnight when a chapter's working day starts: 08:30. */
export const WORKDAY_START = 8 * 60 + 30;

/** The minutes since midnight when a chapter's working day ends: 17:30. */
export const WORKDAY_END = 17 * 60 + 30;

/** The working days of the week, as the clock of the simulated workstation writes them. */
export const WORKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri"] as const;

/** The steps of daylight from morning (0) to evening (`DAYLIGHT_STEPS - 1`). */
export const DAYLIGHT_STEPS = 5;

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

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

/**
 * What the clock of the ticket `level` shows as a time in milliseconds since 1970 (UTC), when the
 * tickets `solved` are solved: the time of the working day of the ticket's chapter, in the week
 * that begins with the game's first Monday (`GAME_START_TIME`). After five chapters the next
 * week begins. Throws an Error if no chapter has the ticket.
 */
export function workdayTime(
  chapters: readonly Chapter[],
  level: string,
  solved: ReadonlySet<string>,
): number {
  const index = chapters.findIndex((chapter) => chapter.levels.includes(level));
  const chapter = chapters[index];
  if (chapter === undefined) {
    throw new Error(`no chapter has the level "${level}"`);
  }
  const clock = workdayClock(index, chapterProgress(chapter, solved));
  const week = Math.floor(index / WORKDAYS.length);
  const day = week * 7 + (index % WORKDAYS.length);
  const firstMidnight = Math.floor(GAME_START_TIME / DAY) * DAY;
  return firstMidnight + day * DAY + clock.minutes * MINUTE;
}
