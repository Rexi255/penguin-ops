// The texts of the mails of every level in the player's language (ROADMAP M3.11a, ADR 0115): the
// sender and the subject, each one line, and the body, from the level's catalog with English
// where a further language lacks a text (ADR 0074). The game passes no values to level texts.

import {
  type CatalogText,
  type CharacterId,
  type Content,
  formatText,
  levelTexts,
  type RichText,
  type RichTextInline,
} from "@penguin-ops/content";

/** The texts the mail panel shows for one mail. */
export interface MailView {
  /** The sender, one paragraph. */
  readonly from: readonly RichTextInline[];
  /** The subject, one paragraph. */
  readonly subject: readonly RichTextInline[];
  readonly body: RichText;
  /** The story character who wrote the mail, whose portrait the mail shows (ADR 0144). */
  readonly sender?: CharacterId;
}

/** The key of the mail `mail` of the level `level` in the maps of this module. */
export function mailKey(level: string, mail: string): string {
  return `${level}/${mail}`;
}

/**
 * The texts of every mail of every level of `content` in `language`, by `mailKey`. Throws if a
 * sender or a subject is more than one paragraph.
 */
export function mailTexts(content: Content, language: string): ReadonlyMap<string, MailView> {
  const views = new Map<string, MailView>();
  for (const [levelId, catalogs] of content.levelCatalogs) {
    const levelMails = content.levels.get(levelId)?.mails ?? [];
    for (const [mailId, mail] of levelTexts(catalogs, language).mails) {
      const key = mailKey(levelId, mailId);
      const sender = levelMails.find((levelMail) => levelMail.id === mailId)?.sender;
      views.set(key, {
        from: oneLine(mail.from, `${key} from`),
        subject: oneLine(mail.subject, `${key} subject`),
        body: formatText(mail.body),
        ...(sender === undefined ? {} : { sender }),
      });
    }
  }
  return views;
}

/** The inline content of a text that must be one paragraph; `what` names it in the error. */
function oneLine(text: CatalogText, what: string): readonly RichTextInline[] {
  const [block, ...rest] = formatText(text);
  if (block?.type !== "paragraph" || rest.length > 0) {
    throw new Error(`The mail text ${what} must be one paragraph.`);
  }
  return block.content;
}

/**
 * When a mail arrived, as a weekday and a time in `language`. The game's hosts run on UTC
 * (ADR 0055), so the mail client does too.
 */
export function receivedText(language: string, received: number): string {
  return new Intl.DateTimeFormat(language, {
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
  }).format(received);
}
