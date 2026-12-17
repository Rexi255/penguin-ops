// The top bar's guide words (DESIGN.md, ADR 0175): where the player is, as a dictionary's guide
// words say which words a page holds.

import type { RichTextInline } from "@penguin-ops/content";

import { Icon } from "../../icons/icon";
import { InlineText, Inlines } from "../../texts/inline-text";
import { useTexts } from "../../texts/texts-context";
import { paragraphOf } from "../../texts/ui-texts";
import { stepPosition, type TicketProgress } from "../../tickets/ticket-progress";
import type { TicketTexts } from "../../tickets/ticket-texts";

/**
 * The top bar's guide words (DESIGN.md): the chapter's title, the ticket's title and the step the
 * player works on, or that the ticket is solved. The ticket panel announces changes, so these are
 * not live.
 */
export function GuideWords({
  chapterTitle,
  ticket,
  stepCount,
  progress,
}: {
  readonly chapterTitle: readonly RichTextInline[];
  readonly ticket: TicketTexts;
  readonly stepCount: number;
  readonly progress: TicketProgress;
}) {
  const texts = useTexts();
  const position = stepPosition(progress, stepCount);
  return (
    <p className="guide-words">
      <span className="guide-words__chapter">
        <Inlines inlines={chapterTitle} />
      </span>
      <span className="guide-words__ticket">
        <Inlines inlines={ticket.title} />
      </span>
      {position !== undefined && (
        <span className="guide-words__state">
          <InlineText
            text={texts.rich("ticket.step", { current: position.current, count: position.count })}
            textKey="ticket.step"
          />
        </span>
      )}
      {progress.solved && (
        <span className="guide-words__state guide-words__state--solved">
          <Icon name="solved" />
          <InlineText text={texts.rich("ticket.solved")} textKey="ticket.solved" />
        </span>
      )}
    </p>
  );
}

/**
 * The top bar's guide words during a visit to the playground: the chapter's title, as the working
 * day goes on, and the playground's title in place of a ticket's (ADR 0166).
 */
export function PlaygroundGuideWords({
  chapterTitle,
}: {
  readonly chapterTitle: readonly RichTextInline[];
}) {
  const texts = useTexts();
  return (
    <p className="guide-words">
      <span className="guide-words__chapter">
        <Inlines inlines={chapterTitle} />
      </span>
      <span className="guide-words__ticket">
        <Inlines inlines={paragraphOf(texts.playgroundText("title"), "playground.title")} />
      </span>
    </p>
  );
}
