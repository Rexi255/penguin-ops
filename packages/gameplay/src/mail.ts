// The mail of a game (ROADMAP M3.11a, ADR 0115): which mails the levels send, when the game
// delivers them and which ones the player has read. A level names its mails and when each one
// arrives: when the player opens its ticket for the first time, or when they solve it. The game
// delivers every mail whose moment has come and keeps it with the time of the working day it
// arrived (ADR 0184) and whether the player has read it. Every function is pure.

import type { Level } from "@penguin-ops/content";

import type { MailRecord, TicketRecord } from "./save-game";

/** What `deliverMails` needs of a ticket: its level and whether it is solved. */
export type MailTicket = Pick<TicketRecord, "level" | "solved">;

/** Whether `mails` holds the mail `mail` of the level `level`. */
function hasMail(mails: readonly MailRecord[], level: string, mail: string): boolean {
  return mails.some((record) => record.level === level && record.mail === mail);
}

/**
 * The mails of a game after the game delivered every mail whose moment has come: for every
 * ticket in `tickets` (the opened ones, in the order opened), first the mails that arrive when
 * the ticket is opened, then, if it is solved, those that arrive when it is solved, each in the
 * order of its level file. A new mail arrives unread at the time `time` (`workdayTime`) after the mails
 * already in `mails`, which stay as they are; a mail is delivered only once. When no mail is
 * new, the result is `mails` itself.
 */
export function deliverMails(
  levels: ReadonlyMap<string, Level>,
  tickets: readonly MailTicket[],
  mails: readonly MailRecord[],
  time: number,
): readonly MailRecord[] {
  const arrived = tickets.flatMap((ticket): MailRecord[] => {
    const level = levels.get(ticket.level);
    if (level === undefined) {
      return [];
    }
    const due = [
      ...level.mails.filter((mail) => mail.on === "opened"),
      ...(ticket.solved ? level.mails.filter((mail) => mail.on === "solved") : []),
    ];
    return due
      .filter((mail) => !hasMail(mails, ticket.level, mail.id))
      .map((mail) => ({ level: ticket.level, mail: mail.id, received: time, read: false }));
  });
  return arrived.length === 0 ? mails : [...mails, ...arrived];
}

/**
 * The mails with the mail `mail` of the level `level` read. When it is read already or not
 * among them, the result is `mails` itself.
 */
export function markMailRead(
  mails: readonly MailRecord[],
  level: string,
  mail: string,
): readonly MailRecord[] {
  const index = mails.findIndex(
    (record) => record.level === level && record.mail === mail && !record.read,
  );
  if (index === -1) {
    return mails;
  }
  return mails.map((record, position) => (position === index ? { ...record, read: true } : record));
}

/** How many of `mails` the player has not read yet. */
export function unreadMailCount(mails: readonly MailRecord[]): number {
  return mails.filter((mail) => !mail.read).length;
}

/**
 * The mails of `mails` that `levels` still has (ADR 0106, ADR 0115): an update of the game may
 * remove a level or a mail, and the save then drops its record. `opened` are the levels of the
 * tickets the save keeps; a mail of a ticket the save dropped goes too.
 */
export function mailsInContent(
  levels: ReadonlyMap<string, Level>,
  opened: ReadonlySet<string>,
  mails: readonly MailRecord[],
): readonly MailRecord[] {
  return mails.filter(
    (record) =>
      opened.has(record.level) &&
      levels.get(record.level)?.mails.some((mail) => mail.id === record.mail) === true,
  );
}
