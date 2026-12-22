// Achievements (ROADMAP M3.12b, ADR 0018, ADR 0119): what a game has reached, measured by the
// numbers of its tickets and the commands the player has run, and the achievements whose
// conditions those meet. An achievement is unlocked once, at the time of the working day
// (ADR 0184) when its condition first holds, and stays unlocked: a save keeps it with that time. Every function is pure.

import type { Achievement, AchievementCondition, Chapter, Level } from "@penguin-ops/content";

import { completedChapters, gameXp, type XpTicket } from "./progression";
import type { AchievementRecord } from "./save-game";

/** The numbers of a game that achievement conditions test. */
export interface GameStats {
  /** How many tickets are solved. */
  readonly ticketsSolved: number;
  /** How many extra goals are reached, of tickets that the content has. */
  readonly extraGoalsReached: number;
  /** How many chapters have every ticket solved. */
  readonly chaptersCompleted: number;
  /** The game's XP (`gameXp`). */
  readonly xp: number;
  /** The commands the player has run in any ticket. */
  readonly commandsUsed: ReadonlySet<string>;
}

/** What the stats of a game depend on in the content. */
export interface StatsContent {
  readonly chapters: readonly Chapter[];
  readonly levels: ReadonlyMap<string, Level>;
}

/**
 * The stats of a game with the tickets `tickets` and the commands `commandsUsed`. An extra goal
 * counts only if its level still has it, like its XP.
 */
export function gameStats(
  content: StatsContent,
  tickets: readonly XpTicket[],
  commandsUsed: readonly string[],
): GameStats {
  const solved = new Set(tickets.filter((ticket) => ticket.solved).map(({ level }) => level));
  const extraGoalsReached = tickets.reduce((sum, ticket) => {
    const goals = content.levels.get(ticket.level)?.extraGoals ?? [];
    return sum + goals.filter((goal) => ticket.reachedExtraGoals.includes(goal.id)).length;
  }, 0);
  return {
    ticketsSolved: solved.size,
    extraGoalsReached,
    chaptersCompleted: completedChapters(content.chapters, solved).length,
    xp: gameXp(content.levels, tickets),
    commandsUsed: new Set(commandsUsed),
  };
}

/** Whether the condition `condition` holds for a game with the stats `stats`. */
export function conditionHolds(condition: AchievementCondition, stats: GameStats): boolean {
  switch (condition.kind) {
    case "tickets_solved":
      return stats.ticketsSolved >= condition.count;
    case "extra_goals_reached":
      return stats.extraGoalsReached >= condition.count;
    case "chapters_completed":
      return stats.chaptersCompleted >= condition.count;
    case "xp":
      return stats.xp >= condition.xp;
    case "command_used":
      return stats.commandsUsed.has(condition.command);
  }
}

/**
 * The unlocked achievements after the game reached `stats` at the time `time`: the
 * achievements of `unlocked` stay as they are, and every one of `achievements` whose condition
 * holds and that is not unlocked yet joins them at `time`, in the order of `achievements`. When
 * none is new, the result is `unlocked` itself.
 */
export function unlockAchievements(
  achievements: readonly Achievement[],
  stats: GameStats,
  unlocked: readonly AchievementRecord[],
  time: number,
): readonly AchievementRecord[] {
  const known = new Set(unlocked.map((record) => record.id));
  const added = achievements
    .filter((achievement) => !known.has(achievement.id) && conditionHolds(achievement.when, stats))
    .map((achievement) => ({ id: achievement.id, unlocked: time }));
  return added.length === 0 ? unlocked : [...unlocked, ...added];
}

/**
 * The unlocked achievements of `unlocked` that `achievements` still has (ADR 0106, ADR 0119): an
 * update of the game may remove an achievement, and the save then drops its record.
 */
export function achievementsInContent(
  achievements: readonly Achievement[],
  unlocked: readonly AchievementRecord[],
): readonly AchievementRecord[] {
  const ids = new Set(achievements.map((achievement) => achievement.id));
  return unlocked.filter((record) => ids.has(record.id));
}

/**
 * The commands a game has used after a ticket used `names`: `used` with every name of `names`
 * that it lacks at its end, in the order of `names`. When none is new, the result is `used`
 * itself.
 */
export function addCommandsUsed(
  used: readonly string[],
  names: readonly string[],
): readonly string[] {
  const added = [...new Set(names)].filter((name) => !used.includes(name));
  return added.length === 0 ? used : [...used, ...added];
}
