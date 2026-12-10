// The "solved" stamp (ROADMAP M4.D3a, ADR 0136): the signature move of a solved ticket in the
// visual world "Gnomefield at Night" (DESIGN.md). It says the ticket's state in words, printed in
// capitals with tracking (the Stamp Rule) and slightly rotated, in the colour of success. A stamp
// that `lands` plays the reward moment once: it falls onto the ticket and settles. "Reduce
// motion" shows it settled at once, because the reward's duration token is then zero.

import { InlineText } from "../texts/inline-text";
import { useTexts } from "../texts/texts-context";

export interface StampProps {
  /** Whether the stamp lands now, because the ticket was solved while the player watched. */
  readonly landing?: boolean;
}

export function Stamp({ landing = false }: StampProps) {
  const ui = useTexts();
  return (
    <span className={landing ? "stamp stamp--landing" : "stamp"}>
      <InlineText text={ui.rich("ticket.solved")} textKey="ticket.solved" />
    </span>
  );
}
