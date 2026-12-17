// The commands the player has run and the achievements unlocked (ADR 0119), a hook of the game
// screen (ADR 0175).

import type { Content } from "@penguin-ops/content";
import {
  type AchievementRecord,
  addCommandsUsed,
  gameStats,
  unlockAchievements,
} from "@penguin-ops/gameplay";
import { type RefObject, useCallback, useEffect, useMemo, useState } from "react";

import type { Texts } from "../../texts/ui-texts";
import type { TicketProgress } from "../../tickets/ticket-progress";
import type { AchievementView } from "../../toasts/toasts";

/** The achievements of a game and the commands they wait for. */
export interface GameAchievements {
  /** The commands the player has run in any ticket, each once, in the order first run. */
  readonly commandsUsed: readonly string[];
  /** Adds the commands of a terminal's session that are new. */
  readonly addCommands: (commands: readonly string[]) => void;
  /** Every achievement unlocked, in the order unlocked. */
  readonly unlocked: readonly AchievementRecord[];
  /** The title and description of every achievement in the player's language. */
  readonly views: ReadonlyMap<string, AchievementView>;
}

/**
 * The achievements of a game that starts with the commands and achievements of its save: every
 * change of `progress` or of the commands used unlocks the achievements whose condition the game
 * now meets, at the game time `gameTime`.
 */
export function useAchievements(
  content: Content,
  texts: Texts,
  saved: {
    readonly commandsUsed: readonly string[];
    readonly achievements: readonly AchievementRecord[];
  },
  progress: ReadonlyMap<string, TicketProgress>,
  gameTime: RefObject<number>,
): GameAchievements {
  const [commandsUsed, setCommandsUsed] = useState<readonly string[]>(saved.commandsUsed);
  const [unlocked, setUnlocked] = useState<readonly AchievementRecord[]>(saved.achievements);
  const views = useMemo(
    () =>
      new Map<string, AchievementView>(
        content.achievements.map((achievement) => [
          achievement.id,
          {
            title: texts.achievementText(achievement.id, "title"),
            description: texts.achievementText(achievement.id, "description"),
          },
        ]),
      ),
    [content, texts],
  );

  useEffect(() => {
    const tickets = [...progress].map(([level, ticket]) => ({ level, ...ticket }));
    const stats = gameStats(content, tickets, commandsUsed);
    setUnlocked((current) =>
      unlockAchievements(content.achievements, stats, current, gameTime.current),
    );
  }, [progress, commandsUsed, content, gameTime]);

  const addCommands = useCallback((commands: readonly string[]) => {
    setCommandsUsed((current) => addCommandsUsed(current, commands));
  }, []);

  return { commandsUsed, addCommands, unlocked, views };
}
