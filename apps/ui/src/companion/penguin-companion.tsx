// The penguin as the player's companion (ROADMAP M4.D7c, ADR 0153): when the player gets a new
// hint of the open ticket (F1 or the game command `hint`), the penguin slides up at the bottom
// right of the terminal with a speech bubble that names the hint ("Hint 2 of 3"), stays for
// `COMPANION_DURATION_MS` and goes again. It is decoration: the hint itself stands in the ticket,
// where the ticket panel or the terminal announces it (ADR 0123), so the penguin is hidden from
// screen readers and takes no clicks. It slides in over an ease-in, which "reduce motion" turns
// into an instant appearance.

import { Portrait } from "../portraits/portrait";
import { InlineText } from "../texts/inline-text";
import { useTexts } from "../texts/texts-context";

/** How long the penguin stays after a new hint. */
export const COMPANION_DURATION_MS = 6000;

export interface PenguinCompanionProps {
  /** The number of the hint that was just shown, from 1. */
  readonly number: number;
  /** How many hints the ticket has. */
  readonly count: number;
}

export function PenguinCompanion({ number, count }: PenguinCompanionProps) {
  const texts = useTexts();
  return (
    <div className="penguin-companion" aria-hidden="true">
      <p className="penguin-companion__bubble">
        <InlineText text={texts.rich("ticket.hint", { number, count })} textKey="ticket.hint" />
      </p>
      <Portrait character="penguin" size="medium" />
    </div>
  );
}
