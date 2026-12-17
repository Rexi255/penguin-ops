// The mail of the game (ADR 0115), a hook of the game screen (ADR 0175).

import type { Content } from "@penguin-ops/content";
import { deliverMails, type MailRecord, markMailRead } from "@penguin-ops/gameplay";
import { type RefObject, useCallback, useEffect, useMemo, useState } from "react";

import { mailKey, mailTexts, type MailView } from "../../mail/mail-texts";
import type { TicketProgress } from "../../tickets/ticket-progress";

/** The mail of a game, and what the Mail tab does with it. */
export interface GameMail {
  /** The mails delivered to the player, in the order delivered. */
  readonly mails: readonly MailRecord[];
  /** The texts of every mail in the player's language. */
  readonly views: ReadonlyMap<string, MailView>;
  /** The mail open in the Mail tab, by `mailKey`, or `undefined` for the list. */
  readonly opened: string | undefined;
  /** Opens a mail and marks it read. */
  readonly open: (level: string, mail: string) => void;
  /** Goes back to the list of mails. */
  readonly showList: () => void;
}

/**
 * The mail of a game that starts with the mails `saved`: when `delivers` (a mode with mail,
 * ADR 0121), every ticket the player opens or solves in `progress` delivers its mails at the
 * game time `gameTime`.
 */
export function useMail(
  content: Content,
  language: string,
  saved: readonly MailRecord[],
  delivers: boolean,
  progress: ReadonlyMap<string, TicketProgress>,
  gameTime: RefObject<number>,
): GameMail {
  const [mails, setMails] = useState<readonly MailRecord[]>(saved);
  const [opened, setOpened] = useState<string | undefined>(undefined);
  const views = useMemo(() => mailTexts(content, language), [content, language]);

  useEffect(() => {
    if (!delivers) {
      return;
    }
    const tickets = [...progress].map(([level, ticket]) => ({ level, solved: ticket.solved }));
    setMails((current) => deliverMails(content.levels, tickets, current, gameTime.current));
  }, [progress, content, delivers, gameTime]);

  const open = useCallback((level: string, mail: string) => {
    setOpened(mailKey(level, mail));
    setMails((current) => markMailRead(current, level, mail));
  }, []);

  const showList = useCallback(() => {
    setOpened(undefined);
  }, []);

  return { mails, views, opened, open, showList };
}
