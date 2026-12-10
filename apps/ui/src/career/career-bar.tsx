// The player's career in the top bar (ROADMAP M3.12a, ADR 0020, ADR 0118): the rank printed on
// white label tape, the tickets of the open ticket's chapter as yellow tape segments, one per
// ticket (DESIGN.md: progress is drawn as segments whose number is the exact count), and the
// game's XP. Screen readers hear the rank and the chapter's progress as sentences; the tape and
// the segments are hidden from them. The bar is not live: the ticket panel announces the moments
// that change it. When the XP grow, they count up to the new value in a reward moment (M4.D3b,
// ADR 0137).

import type { ChapterProgress } from "@penguin-ops/gameplay";

import { InlineText } from "../texts/inline-text";
import { useTexts } from "../texts/texts-context";
import { motionDuration, REWARD_DURATION_TOKEN, useCountUp } from "./count-up";

function rewardDuration(): number {
  return motionDuration(REWARD_DURATION_TOKEN);
}

export interface CareerBarProps {
  /** The ID of the player's rank. */
  readonly rank: string;
  /** How many tickets of the open ticket's chapter are solved, of how many. */
  readonly chapter: ChapterProgress;
  /** The game's XP. */
  readonly xp: number;
}

export function CareerBar({ rank, chapter, xp }: CareerBarProps) {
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
      <span className="career__segments" aria-hidden="true">
        {Array.from({ length: chapter.count }, (_, index) => (
          <span
            key={index}
            className={`career__segment career__segment--${index < chapter.solved ? "solved" : "open"}`}
          />
        ))}
      </span>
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
