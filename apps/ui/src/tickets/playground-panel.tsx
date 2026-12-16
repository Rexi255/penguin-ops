// The playground's panel (ROADMAP M4.8b, ADR 0166): what the Tickets tab shows while the player
// visits the playground, in place of a ticket. A plain sheet on the clipboard with the
// playground's title and Kai's intro: no steps, no hints, no extra goals and no stamp, because
// nothing in the playground is evaluated (ADR 0165).

import { useId } from "react";

import { Inlines } from "../texts/inline-text";
import { RichTextBlocks } from "../texts/rich-text";
import { useTexts } from "../texts/texts-context";
import { paragraphOf } from "../texts/ui-texts";

export function PlaygroundPanel() {
  const ui = useTexts();
  const titleId = `${useId()}-title`;
  return (
    <article className="ticket" aria-labelledby={titleId}>
      <h2 id={titleId} className="ticket__title">
        <Inlines inlines={paragraphOf(ui.playgroundText("title"), "playground.title")} />
      </h2>
      <div className="ticket__text">
        <RichTextBlocks text={ui.playgroundText("intro")} />
      </div>
    </article>
  );
}
