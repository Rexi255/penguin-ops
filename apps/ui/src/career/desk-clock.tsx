// The clock of the player's workstation in the top bar (ROADMAP M4.D7a, ADR 0150): the weekday
// and the time of the chapter's working day, then the host the ticket's terminal is logged in on,
// like a desktop's panel clock: `Mon 09:14 · it-pc03`. Both are part of the simulated world and so
// English in every language; a visually hidden label in the player's language names the clock
// for screen readers.

import { formatWorkdayClock, type WorkdayClock } from "@penguin-ops/gameplay";

import { InlineText } from "../texts/inline-text";
import { useTexts } from "../texts/texts-context";

export interface DeskClockProps {
  readonly clock: WorkdayClock;
  /** The name of the host the ticket's terminal is logged in on. */
  readonly host: string;
}

export function DeskClock({ clock, host }: DeskClockProps) {
  const texts = useTexts();
  const time = formatWorkdayClock(clock);
  return (
    <p className="desk-clock">
      <span className="visually-hidden">
        <InlineText text={texts.rich("desk-clock.label")} textKey="desk-clock.label" />{" "}
      </span>
      <time dateTime={time.slice(-5)}>{time}</time>
      <span aria-hidden="true"> · </span>
      <span className="desk-clock__host">{host}</span>
    </p>
  );
}
