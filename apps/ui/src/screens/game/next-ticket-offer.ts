// The ticket the game offers after a solved one (ADR 0099, ADR 0175).

import type { Content, RichTextInline } from "@penguin-ops/content";
import {
  chapterOf,
  type GameMode,
  isTicketOpen,
  nextTicket,
  ticketState,
} from "@penguin-ops/gameplay";

import { titleOf } from "../../tickets/inbox-panel";
import type { NextTicketOffer } from "../../tickets/next-ticket";

/**
 * The ticket the game offers after the solved level `levelId` (ADR 0099), with the title of the
 * chapter that solving it opened, or `undefined` when every open ticket is solved.
 */
export function nextTicketOffer(
  content: Content,
  mode: GameMode,
  solved: ReadonlySet<string>,
  started: ReadonlySet<string>,
  levelId: string,
  titles: ReadonlyMap<string, readonly RichTextInline[]>,
  chapterTitle: (chapterId: string) => readonly RichTextInline[],
): NextTicketOffer | undefined {
  const { chapters } = content;
  const next = nextTicket(chapters, mode, solved, levelId);
  if (next === undefined) {
    return undefined;
  }
  const solvedBefore = new Set(solved);
  solvedBefore.delete(levelId);
  const offer = {
    ticket: { levelId: next, state: ticketState({ started, solved }, next) },
    title: titleOf(titles, next),
  };
  return isTicketOpen(chapters, mode, solvedBefore, next)
    ? offer
    : { ...offer, openedChapter: chapterTitle(chapterOf(chapters, next).id) };
}
