// The chapter map (ROADMAP M4.D8, ADR 0167): Gameplay's view of Gnomefield's building, in which
// every chapter is a floor. A floor is open when the game mode opens its chapter (`openChapters`,
// ADR 0121); it shows how many of its tickets are solved, and names the ticket the map leads to:
// the chapter's first unsolved ticket, or its first ticket when every one is solved.

import type { Chapter } from "@penguin-ops/content";

import { openChapters } from "./inbox";
import type { GameMode } from "./new-game";
import { type ChapterProgress, chapterProgress } from "./progression";

/** A chapter as a floor of the building. */
export interface MapFloor {
  /** The chapter's ID. */
  readonly id: string;
  /** Whether the game has opened the chapter. */
  readonly open: boolean;
  /** How many of the chapter's tickets are solved, of how many. */
  readonly progress: ChapterProgress;
  /** The ticket the floor leads to: the first unsolved one, or the first one. */
  readonly next: string;
}

/**
 * The floors of the building for a game of `mode`, one per chapter in game order, the first
 * chapter as the ground floor. Throws for a chapter without levels, which the content loader
 * never returns.
 */
export function chapterMap(
  chapters: readonly Chapter[],
  mode: GameMode,
  solved: ReadonlySet<string>,
): readonly MapFloor[] {
  const open = new Set(openChapters(chapters, mode, solved).map((chapter) => chapter.id));
  return chapters.map((chapter) => {
    const next = chapter.levels.find((levelId) => !solved.has(levelId)) ?? chapter.levels[0];
    if (next === undefined) {
      throw new Error(`The chapter "${chapter.id}" has no levels.`);
    }
    return {
      id: chapter.id,
      open: open.has(chapter.id),
      progress: chapterProgress(chapter, solved),
      next,
    };
  });
}
