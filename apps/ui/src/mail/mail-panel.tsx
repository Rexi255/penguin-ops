// The mail panel of the side panel's Mail tab (ROADMAP M3.11a, ADR 0115): the mails delivered to
// the player, newest first, each a row with the sender, the subject and when it arrived; an unread
// mail says so in words and has its subject in bold. A row opens its mail: the subject as a
// heading, the sender, when it arrived and the body, below a button back to the list. The game
// screen keeps which mail is open and marks it read; the panel moves the focus to the mail it
// opens and back to its row. In a mode without mail (Sandbox mode, ADR 0121) the empty panel says
// that no mail arrives there.

import type { MailRecord } from "@penguin-ops/gameplay";
import { type RefObject, useEffect, useId, useRef } from "react";

import { Icon } from "../icons/icon";
import { Portrait } from "../portraits/portrait";
import { InlineText, Inlines } from "../texts/inline-text";
import { RichTextBlocks } from "../texts/rich-text";
import { useTexts } from "../texts/texts-context";
import { mailKey, type MailView, receivedText } from "./mail-texts";

export interface MailPanelProps {
  /** The mails delivered to the player, in the order delivered. */
  readonly mails: readonly MailRecord[];
  /** Whether the game delivers mail; when it does not, the empty panel says so (ADR 0121). */
  readonly delivered: boolean;
  /** The texts of every mail by `mailKey`. */
  readonly views: ReadonlyMap<string, MailView>;
  /** The `mailKey` of the open mail, or `undefined` for the list. */
  readonly opened: string | undefined;
  /** Opens the mail `mail` of the level `level`. */
  readonly onOpen: (level: string, mail: string) => void;
  /** Shows the list of mails again. */
  readonly onBack: () => void;
  /**
   * The heading of the open mail, so the game screen can give it the focus when a toast opens
   * the mail (ADR 0116). Without it, the panel keeps the heading to itself.
   */
  readonly headingRef?: RefObject<HTMLHeadingElement | null>;
}

/** The texts of the mail with the key `key`. Throws if `views` has none. */
function viewOf(views: ReadonlyMap<string, MailView>, key: string): MailView {
  const view = views.get(key);
  if (view === undefined) {
    throw new Error(`There are no texts of the mail "${key}".`);
  }
  return view;
}

export function MailPanel({
  mails,
  delivered,
  views,
  opened,
  onOpen,
  onBack,
  headingRef,
}: MailPanelProps) {
  const ui = useTexts();
  const idPrefix = useId();
  // Where the focus goes after the panel changed its view: the open mail's heading, or the row
  // of the mail the player came back from. Only the player's own moves in the panel set it.
  const pendingFocus = useRef<string | undefined>(undefined);
  const ownHeading = useRef<HTMLHeadingElement>(null);
  const heading = headingRef ?? ownHeading;
  const rows = useRef(new Map<string, HTMLButtonElement>());

  useEffect(() => {
    const target = pendingFocus.current;
    pendingFocus.current = undefined;
    if (target === undefined) {
      return;
    }
    if (target === opened) {
      heading.current?.focus();
    } else {
      rows.current.get(target)?.focus();
    }
  });

  if (mails.length === 0) {
    const emptyKey = delivered ? "game.mail-empty" : "game.mail-off";
    return (
      <p className="side-panel__empty">
        <InlineText text={ui.rich(emptyKey)} textKey={emptyKey} />
      </p>
    );
  }

  const record = mails.find((mail) => mailKey(mail.level, mail.mail) === opened);
  if (opened !== undefined && record !== undefined) {
    const view = viewOf(views, opened);
    const headingId = `${idPrefix}-subject`;
    return (
      <div className="mail-tab">
        <button
          type="button"
          className="back-button"
          onClick={() => {
            pendingFocus.current = opened;
            onBack();
          }}
        >
          <Icon name="mail" />
          <InlineText text={ui.rich("mail.back")} textKey="mail.back" />
        </button>
        <article className="mail" aria-labelledby={headingId}>
          <h2 ref={heading} id={headingId} className="mail__subject" tabIndex={-1}>
            <Inlines inlines={view.subject} />
          </h2>
          <div className="mail__header">
            {view.sender !== undefined && <Portrait character={view.sender} />}
            <p className="mail__meta">
              <span className="mail__label">
                <InlineText text={ui.rich("mail.from")} textKey="mail.from" />
              </span>{" "}
              <span className="mail__from">
                <Inlines inlines={view.from} />
              </span>
              <br />
              <InlineText
                text={ui.rich("mail.received", {
                  date: receivedText(ui.language, record.received),
                })}
                textKey="mail.received"
              />
            </p>
          </div>
          <div className="mail__body">
            <RichTextBlocks text={view.body} />
          </div>
        </article>
      </div>
    );
  }

  const titleId = `${idPrefix}-title`;
  return (
    <section className="mail-list" aria-labelledby={titleId}>
      <h2 id={titleId} className="mail-list__title">
        <InlineText text={ui.rich("mail.title")} textKey="mail.title" />
      </h2>
      <ul className="mail-list__mails">
        {[...mails].reverse().map((mail) => {
          const key = mailKey(mail.level, mail.mail);
          const view = viewOf(views, key);
          return (
            <li key={key}>
              <button
                ref={(element) => {
                  if (element === null) {
                    rows.current.delete(key);
                  } else {
                    rows.current.set(key, element);
                  }
                }}
                type="button"
                className={mail.read ? "mail-row" : "mail-row mail-row--unread"}
                onClick={() => {
                  pendingFocus.current = key;
                  onOpen(mail.level, mail.mail);
                }}
              >
                <span className="mail-row__icon">
                  <Icon name="mail" />
                </span>
                <span className="mail-row__from">
                  <Inlines inlines={view.from} />
                </span>{" "}
                <span className="mail-row__received">
                  {receivedText(ui.language, mail.received)}
                </span>{" "}
                <span className="mail-row__subject">
                  <Inlines inlines={view.subject} />
                </span>
                {!mail.read && (
                  <>
                    {" "}
                    <span className="mail-row__state">
                      <InlineText text={ui.rich("mail.unread")} textKey="mail.unread" />
                    </span>
                  </>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
