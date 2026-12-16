// The chapter inbox (ROADMAP M3.5c, ADR 0017, ADR 0099): the tickets of the open chapters in the
// side panel's Tickets tab, chapter by chapter in game order. Each chapter shows its title and how
// many of its tickets are solved; each ticket is a row that opens it, with its kind's icon, its
// title and its state in words. The ticket being played is framed in fibre orange and marked as
// the current one for screen readers.
//
// Once the game has opened the playground (ADR 0165), a row below the chapters opens it
// (ROADMAP M4.8b, ADR 0166); while the player visits it, that row is the current one. A button
// next to the heading opens the chapter map (M4.D8, ADR 0167).

import type { RichTextInline } from "@penguin-ops/content";
import type { InboxChapter, InboxTicket } from "@penguin-ops/gameplay";
import { type Ref, useId } from "react";

import { Icon } from "../icons/icon";
import { InlineText, Inlines } from "../texts/inline-text";
import { useTexts } from "../texts/texts-context";
import { paragraphOf } from "../texts/ui-texts";
import { Stamp } from "./stamp";

export interface InboxPanelProps {
  /** The open chapters with the state of every ticket, in game order. */
  readonly chapters: readonly InboxChapter[];
  /** The title of every ticket by its level's ID. */
  readonly titles: ReadonlyMap<string, readonly RichTextInline[]>;
  /** The level of the ticket being played, or `"playground"` while the player visits it. */
  readonly current: string;
  /** Opens the ticket of the level `levelId`. */
  readonly onOpen: (levelId: string) => void;
  /** Opens the chapter map (ADR 0167); without it, the inbox has no map button. */
  readonly onOpenMap?: (() => void) | undefined;
  /** Opens the playground; `undefined` while the game has not opened it (ADR 0166). */
  readonly onOpenPlayground?: (() => void) | undefined;
  /** The row of the ticket being played or of the playground, for the game screen to focus. */
  readonly currentRef?: Ref<HTMLButtonElement>;
}

/** The inbox's `current` while the player visits the playground. */
export const PLAYGROUND_CURRENT = "playground";

export function InboxPanel({
  chapters,
  titles,
  current,
  onOpen,
  onOpenMap,
  onOpenPlayground,
  currentRef,
}: InboxPanelProps) {
  const ui = useTexts();
  const idPrefix = useId();
  const titleId = `${idPrefix}-title`;
  return (
    <section className="inbox" aria-labelledby={titleId}>
      <div className="inbox__head">
        <h2 id={titleId} className="inbox__title">
          <InlineText text={ui.rich("inbox.title")} textKey="inbox.title" />
        </h2>
        {onOpenMap !== undefined && (
          <button type="button" className="back-button" onClick={onOpenMap}>
            <Icon name="building" />
            <InlineText text={ui.rich("chapter-map.open")} textKey="chapter-map.open" />
          </button>
        )}
      </div>
      {chapters.map((chapter) => {
        const chapterId = `${idPrefix}-${chapter.id}`;
        const solved = chapter.tickets.filter((ticket) => ticket.state === "solved").length;
        return (
          <section
            key={chapter.id}
            className="inbox__chapter"
            aria-labelledby={chapterId}
            data-chapter={chapter.id}
          >
            <h3 id={chapterId} className="inbox__chapter-title">
              <Inlines inlines={ui.chapterTitle(chapter.id)} />
            </h3>
            <p className="inbox__progress">
              <InlineText
                text={ui.rich("inbox.progress", { solved, count: chapter.tickets.length })}
                textKey="inbox.progress"
              />
            </p>
            <ul className="inbox__tickets">
              {chapter.tickets.map((ticket) => {
                const isCurrent = ticket.levelId === current;
                return (
                  <li key={ticket.levelId}>
                    <TicketRow
                      ref={isCurrent ? currentRef : undefined}
                      ticket={ticket}
                      title={titleOf(titles, ticket.levelId)}
                      isCurrent={isCurrent}
                      onOpen={onOpen}
                    />
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
      {onOpenPlayground !== undefined && (
        <PlaygroundRow
          ref={current === PLAYGROUND_CURRENT ? currentRef : undefined}
          isCurrent={current === PLAYGROUND_CURRENT}
          onOpen={onOpenPlayground}
        />
      )}
    </section>
  );
}

/**
 * The row that opens the playground: a terminal in the handbook's green, because the playground
 * is for practice, its title and that it is free practice. Framed like the ticket being played
 * while the player visits it.
 */
function PlaygroundRow({
  ref,
  isCurrent,
  onOpen,
}: {
  readonly ref: Ref<HTMLButtonElement> | undefined;
  readonly isCurrent: boolean;
  readonly onOpen: () => void;
}) {
  const ui = useTexts();
  const title = paragraphOf(ui.playgroundText("title"), "playground.title");
  return (
    <button
      ref={ref}
      type="button"
      className="inbox-ticket inbox-ticket--playground"
      aria-current={isCurrent ? "true" : undefined}
      onClick={onOpen}
    >
      <span className="inbox-ticket__kind">
        <Icon name="terminal" />
      </span>
      <span className="inbox-ticket__title">
        <Inlines inlines={title} />
      </span>{" "}
      <span className="inbox-ticket__state">
        <InlineText text={ui.rich("inbox.playground")} textKey="inbox.playground" />
      </span>
    </button>
  );
}

/** The title of the level `levelId`. Throws if `titles` has none. */
export function titleOf(
  titles: ReadonlyMap<string, readonly RichTextInline[]>,
  levelId: string,
): readonly RichTextInline[] {
  const title = titles.get(levelId);
  if (title === undefined) {
    throw new Error(`There is no title of the level "${levelId}".`);
  }
  return title;
}

export interface TicketRowProps {
  readonly ref?: Ref<HTMLButtonElement> | undefined;
  readonly ticket: InboxTicket;
  readonly title: readonly RichTextInline[];
  /** Whether the row is the ticket being played. */
  readonly isCurrent: boolean;
  readonly onOpen: (levelId: string) => void;
}

/**
 * A ticket as a row that opens it: the icon of its kind in its cable colour, its title and its
 * state in words, a solved ticket with the "solved" stamp. The ticket
 * being played is framed in fibre orange; `aria-current` says the same to screen readers.
 */
export function TicketRow({ ref, ticket, title, isCurrent, onOpen }: TicketRowProps) {
  return (
    <button
      ref={ref}
      type="button"
      className="inbox-ticket"
      aria-current={isCurrent ? "true" : undefined}
      data-level={ticket.levelId}
      onClick={() => {
        onOpen(ticket.levelId);
      }}
    >
      <span className="inbox-ticket__kind">
        <Icon name="ticket" />
      </span>
      <span className="inbox-ticket__title">
        <Inlines inlines={title} />
      </span>{" "}
      <TicketStateText state={ticket.state} />
    </button>
  );
}

/** The state of a ticket in words, a solved one as its stamp (ADR 0136). */
function TicketStateText({ state }: { readonly state: InboxTicket["state"] }) {
  const ui = useTexts();
  switch (state) {
    case "new":
      return (
        <span className="inbox-ticket__state">
          <InlineText text={ui.rich("inbox.new")} textKey="inbox.new" />
        </span>
      );
    case "started":
      return (
        <span className="inbox-ticket__state">
          <InlineText text={ui.rich("inbox.started")} textKey="inbox.started" />
        </span>
      );
    case "solved":
      return <Stamp />;
  }
}
