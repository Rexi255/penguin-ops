// The player's career in the top bar (ROADMAP M3.12a, ADR 0020, ADR 0118): the rank printed on
// white label tape, the floor of the building that belongs to the open ticket's chapter with one
// window per ticket, lit when solved (M4.D3c, ADR 0138), and the game's XP. Screen readers hear
// the rank and the chapter's progress as sentences; the tape and the building are hidden from
// them. The bar is not live: the ticket panel announces the moments
// that change it. When the XP grow, they count up to the new value in a reward moment (M4.D3b,
// ADR 0137).

import type { ChapterProgress } from "@penguin-ops/gameplay";

import { InlineText } from "../texts/inline-text";
import { useTexts } from "../texts/texts-context";
import { BuildingStrip } from "./building-strip";
import { motionDuration, REWARD_DURATION_TOKEN, useCountUp } from "./count-up";

function rewardDuration(): number {
  return motionDuration(REWARD_DURATION_TOKEN);
}

export interface CareerBarProps {
  /** The ID of the player's rank. */
  readonly rank: string;
  /** The ID of the open ticket's chapter. */
  readonly chapterId: string;
  /** How many tickets of the open ticket's chapter are solved, of how many. */
  readonly chapter: ChapterProgress;
  /** The game's XP. */
  readonly xp: number;
}

export function CareerBar({ rank, chapterId, chapter, xp }: CareerBarProps) {
  const texts = useTexts();
  const name = texts.rankName(rank);
  const shownXp = useCountUp(xp, rewardDuration);
  return (
    <p className="career" role="group" aria-label={texts.plain("career.label")}>
      <span className="visually-hidden">
        <InlineText text={texts.rich("career.rank", { rank: name })} textKey="career.rank" />
      </span>
      <span className="career__rank" aria-hidden="true">
        {name}
      </span>
      <BuildingStrip chapterId={chapterId} chapter={chapter} />
      <span className="visually-hidden">
        <InlineText
          text={texts.rich("career.chapter", { solved: chapter.solved, count: chapter.count })}
          textKey="career.chapter"
        />
      </span>
      <span className="career__xp">
        <InlineText text={texts.rich("career.xp", { xp: shownXp })} textKey="career.xp" />
      </span>
    </p>
  );
}
