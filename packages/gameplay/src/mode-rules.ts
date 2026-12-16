// The rules of the game modes (ROADMAP M3.13, ADR 0017, ADR 0121): what a game of each mode opens
// and shows, in one place, so that the inbox, the resume of a save and the UI ask the same
// question instead of each comparing the mode on its own.
//
// Story mode ("Career") opens the chapters one after another and tells the story: it delivers
// the mails of the tickets and shows a promotion as a card over the game. Sandbox mode is free
// play without story scenes: every chapter and ticket is open from the start, no mail arrives,
// and a promotion is only a toast. Both modes count XP, ranks and achievements alike, so the
// rules have no switch for them. The playground (ADR 0165) is open from the start in Sandbox
// mode; in Story mode it opens once the first chapter is complete, so that the player tries the
// options of the explanations after learning the basics.

import type { GameMode } from "./new-game";

/**
 * Which chapters a game opens:
 *
 * - `one-after-another`: the first chapter, and each further one when every ticket of the
 *   chapters before it is solved;
 * - `all-open`: every chapter from the start.
 */
export type ChapterUnlock = "one-after-another" | "all-open";

/**
 * How a game shows a promotion (ADR 0120): as a `card` over the game, which pauses it, or as a
 * `toast` that the player may ignore.
 */
export type PromotionDisplay = "card" | "toast";

/**
 * When a game opens the playground (ADR 0017, ADR 0165):
 *
 * - `from-start`: from the start;
 * - `after-first-chapter`: when every ticket of the first chapter is solved.
 */
export type PlaygroundUnlock = "from-start" | "after-first-chapter";

/** What a game of a mode opens and shows. */
export interface ModeRules {
  readonly chapters: ChapterUnlock;
  readonly playground: PlaygroundUnlock;
  /** Whether the game delivers the mails of the tickets (ADR 0115). */
  readonly mail: boolean;
  readonly promotion: PromotionDisplay;
}

const STORY_RULES: ModeRules = {
  chapters: "one-after-another",
  playground: "after-first-chapter",
  mail: true,
  promotion: "card",
};

const SANDBOX_RULES: ModeRules = {
  chapters: "all-open",
  playground: "from-start",
  mail: false,
  promotion: "toast",
};

/** The rules of a game of `mode`. */
export function modeRules(mode: GameMode): ModeRules {
  switch (mode) {
    case "story":
      return STORY_RULES;
    case "sandbox":
      return SANDBOX_RULES;
  }
}
