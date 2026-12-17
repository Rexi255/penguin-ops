// The game as a save keeps it, reported to the app root for the autosave (ADR 0013, ADR 0106), a
// hook of the game screen (ADR 0175).

import type { Content } from "@penguin-ops/content";
import type { AchievementRecord, MailRecord, SaveGame } from "@penguin-ops/gameplay";
import { type RefObject, useCallback, useEffect, useRef } from "react";

import { type TicketProgress, ticketRecordOf } from "../../tickets/ticket-progress";

/** What a save keeps of the game being played; the save slot adds the rest. */
export type GameProgress = Pick<
  SaveGame,
  "gameTime" | "currentTicket" | "tickets" | "mails" | "commandsUsed" | "achievements"
>;

/** What the game screen reports from. */
export interface ReportedGame {
  /** The ticket open, the save's current ticket. */
  readonly levelId: string;
  readonly progress: ReadonlyMap<string, TicketProgress>;
  readonly mails: readonly MailRecord[];
  readonly commandsUsed: readonly string[];
  readonly achievements: readonly AchievementRecord[];
}

/**
 * Reports the game to `onProgress` as a save keeps it. Every change of the progress, the mails,
 * the commands used, the achievements or the open ticket asks for an autosave, the first one
 * when the game appears, so that a save fitted to the content is written back. Returns the report
 * of a game time that only moved on, which asks for no autosave.
 */
export function useGameReport(
  content: Content,
  gameTime: RefObject<number>,
  game: ReportedGame,
  onProgress: (progress: GameProgress, autosave: boolean) => void,
): () => void {
  const { levelId, progress, mails, commandsUsed, achievements } = game;
  // The latest game, for reports that do not come with a change of it.
  const latest = useRef(game);

  const gameProgress = useCallback(
    (reported: ReportedGame): GameProgress => ({
      gameTime: gameTime.current,
      currentTicket: reported.levelId,
      tickets: [...reported.progress].map(([id, ticket]) => {
        const level = content.levels.get(id);
        if (level === undefined) {
          throw new Error(`The content has no level "${id}".`);
        }
        return ticketRecordOf(level, ticket);
      }),
      mails: reported.mails,
      commandsUsed: reported.commandsUsed,
      achievements: reported.achievements,
    }),
    [content, gameTime],
  );

  useEffect(() => {
    const reported = { levelId, progress, mails, commandsUsed, achievements };
    latest.current = reported;
    onProgress(gameProgress(reported), true);
  }, [levelId, progress, mails, commandsUsed, achievements, onProgress, gameProgress]);

  return useCallback(() => {
    onProgress(gameProgress({ ...latest.current, levelId }), false);
  }, [levelId, onProgress, gameProgress]);
}
