// The player's progression (ROADMAP M3.12a, ADR 0018, ADR 0118): the XP a game has earned, the
// chapters it has completed and the rank they give. Everything is derived from the tickets a save
// keeps, so the save format does not store XP or ranks: a ticket gives its level's XP once it is
// solved, and every reached extra goal gives its bonus XP (ADR 0018: hints never cost XP). A
// chapter is complete when every one of its tickets is solved, and a complete chapter promotes
// the player to the rank it names. Every function is pure.

import type { Chapter, Level } from "@penguin-ops/content";

import type { TicketRecord } from "./save-game";

/** What the XP of a ticket depends on. */
export type XpTicket = Pick<TicketRecord, "level" | "solved" | "reachedExtraGoals">;

/** What the rank of a game depends on: the chapters with their promotions and the ranks. */
export interface RankContent {
  readonly chapters: readonly Chapter[];
  /** The rank IDs from the lowest to the highest; a new game starts at the first. */
  readonly ranks: readonly string[];
}

/**
 * The XP that the ticket `ticket` of the level `level` has earned: the level's XP if it is
 * solved, plus the bonus XP of every extra goal reached. An extra goal that the level does not
 * have gives nothing.
 */
export function ticketXp(level: Level, ticket: XpTicket): number {
  const bonus = level.extraGoals
    .filter((goal) => ticket.reachedExtraGoals.includes(goal.id))
    .reduce((sum, goal) => sum + goal.xp, 0);
  return (ticket.solved ? level.xp : 0) + bonus;
}

/** The XP of a game: the XP of all its tickets. A ticket of an unknown level gives nothing. */
export function gameXp(levels: ReadonlyMap<string, Level>, tickets: readonly XpTicket[]): number {
  return tickets.reduce((sum, ticket) => {
    const level = levels.get(ticket.level);
    return level === undefined ? sum : sum + ticketXp(level, ticket);
  }, 0);
}

/** Whether every ticket of `chapter` is solved. */
export function isChapterComplete(chapter: Chapter, solved: ReadonlySet<string>): boolean {
  return chapter.levels.every((levelId) => solved.has(levelId));
}

/** The chapters whose every ticket is solved, in game order. */
export function completedChapters(
  chapters: readonly Chapter[],
  solved: ReadonlySet<string>,
): readonly Chapter[] {
  return chapters.filter((chapter) => isChapterComplete(chapter, solved));
}

/**
 * The rank of a game whose solved levels are `solved`: the highest rank that a completed chapter
 * promotes to, or the first rank when none does. In Story mode the chapters are completed in
 * order, so this is the promotion of the latest completed chapter; in Sandbox mode, where every
 * chapter is open, a later chapter completed first promotes at once (ADR 0118).
 */
export function rankOf(content: RankContent, solved: ReadonlySet<string>): string {
  const { ranks } = content;
  const first = ranks[0];
  if (first === undefined) {
    // The content loader makes sure that there is a rank.
    throw new Error("the content has no rank");
  }
  const highest = completedChapters(content.chapters, solved).reduce((rank, chapter) => {
    const promotion = chapter.promotion === undefined ? -1 : ranks.indexOf(chapter.promotion);
    return Math.max(rank, promotion);
  }, 0);
  return ranks[highest] ?? first;
}

/** How far the player is in a chapter: how many of its tickets are solved, of how many. */
export interface ChapterProgress {
  readonly solved: number;
  readonly count: number;
}

/** How many tickets of `chapter` are solved. */
export function chapterProgress(chapter: Chapter, solved: ReadonlySet<string>): ChapterProgress {
  return {
    solved: chapter.levels.filter((levelId) => solved.has(levelId)).length,
    count: chapter.levels.length,
  };
}
