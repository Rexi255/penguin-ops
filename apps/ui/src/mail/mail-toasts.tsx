// The toasts for new mail (ROADMAP M3.11b, ADR 0116): a small stack over the top right corner of
// the terminal, newest first, in which every new mail prints out as a strip of violet mail tape
// with "New mail", its sender and its subject. A toast never takes the focus, so the player keeps
// typing; the area is a polite live region, so screen readers announce a new toast without
// moving the focus. A toast opens its mail when the player clicks it and goes away by itself
// after `TOAST_DURATION_MS`, while neither the pointer nor the focus is on it and the game is not
// paused, or when the player dismisses it.

import { type Ref, useEffect, useId, useState } from "react";

import { Icon } from "../icons/icon";
import { InlineText, Inlines } from "../texts/inline-text";
import { useTexts } from "../texts/texts-context";
import type { MailView } from "./mail-texts";

/** How long a toast stays on screen while nobody looks at it: long enough to read it. */
export const TOAST_DURATION_MS = 8000;

/** How many toasts the stack shows at most; a further one pushes out the oldest. */
export const MAX_TOASTS = 3;

/** A toast for the mail with the key `mailKey` (`mailKey` of mail-texts). */
export interface MailToast {
  readonly mailKey: string;
}

/**
 * The toasts after new mails with the keys `arrived` came in, oldest first: the new ones join the
 * end, and only the newest `MAX_TOASTS` stay.
 */
export function addToasts(
  toasts: readonly MailToast[],
  arrived: readonly string[],
): readonly MailToast[] {
  if (arrived.length === 0) {
    return toasts;
  }
  const kept = toasts.filter((toast) => !arrived.includes(toast.mailKey));
  return [...kept, ...arrived.map((mailKey) => ({ mailKey }))].slice(-MAX_TOASTS);
}

/** The toasts without the one for the mail with the key `mailKey`. */
export function removeToast(toasts: readonly MailToast[], mailKey: string): readonly MailToast[] {
  return toasts.some((toast) => toast.mailKey === mailKey)
    ? toasts.filter((toast) => toast.mailKey !== mailKey)
    : toasts;
}

export interface MailToastsProps {
  /** The toasts to show, oldest first. */
  readonly toasts: readonly MailToast[];
  /** The texts of every mail by `mailKey`. */
  readonly views: ReadonlyMap<string, MailView>;
  /** Whether the game is paused; the toasts then wait. */
  readonly paused: boolean;
  /** Opens the mail of a toast. */
  readonly onOpen: (mailKey: string) => void;
  /** Removes the toast of a mail, after its time or because the player dismissed it. */
  readonly onDismiss: (mailKey: string) => void;
  /** The area of the toasts, so the game screen can tell whether the focus is in it. */
  readonly ref?: Ref<HTMLElement>;
}

export function MailToasts({ toasts, views, paused, onOpen, onDismiss, ref }: MailToastsProps) {
  const texts = useTexts();
  return (
    // A region named "Notifications" that screen readers can jump to, and a polite live region:
    // only additions are news, a toast that goes away is not announced.
    <section
      ref={ref}
      className="toasts"
      aria-label={texts.plain("game.notifications")}
      aria-live="polite"
      aria-relevant="additions"
    >
      {[...toasts].reverse().map((toast) => {
        const view = views.get(toast.mailKey);
        if (view === undefined) {
          throw new Error(`There are no texts of the mail "${toast.mailKey}".`);
        }
        return (
          <MailToastCard
            key={toast.mailKey}
            mailKey={toast.mailKey}
            view={view}
            paused={paused}
            onOpen={onOpen}
            onDismiss={onDismiss}
          />
        );
      })}
    </section>
  );
}

/** One toast: a button that opens the mail and a button that dismisses the toast. */
function MailToastCard({
  mailKey,
  view,
  paused,
  onOpen,
  onDismiss,
}: {
  readonly mailKey: string;
  readonly view: MailView;
  readonly paused: boolean;
  readonly onOpen: (mailKey: string) => void;
  readonly onDismiss: (mailKey: string) => void;
}) {
  const texts = useTexts();
  const contentId = useId();
  // The toast waits while the pointer or the focus is on it, so the player can read it in peace
  // (WCAG 2.2.1); it starts its whole time again when they leave it.
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const waiting = paused || hovered || focused;

  useEffect(() => {
    if (waiting) {
      return;
    }
    const timer = setTimeout(() => {
      onDismiss(mailKey);
    }, TOAST_DURATION_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [waiting, mailKey, onDismiss]);

  return (
    <div
      className="toast toast--mail"
      onPointerEnter={() => {
        setHovered(true);
      }}
      onPointerLeave={() => {
        setHovered(false);
      }}
      onFocus={() => {
        setFocused(true);
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setFocused(false);
        }
      }}
    >
      <button
        type="button"
        className="toast__open"
        id={contentId}
        onClick={() => {
          onOpen(mailKey);
        }}
      >
        <span className="toast__tape">
          <Icon name="mail" />
          <InlineText text={texts.rich("mail.new")} textKey="mail.new" />
        </span>{" "}
        <span className="toast__from">
          <Inlines inlines={view.from} />
        </span>{" "}
        <span className="toast__subject">
          <Inlines inlines={view.subject} />
        </span>
      </button>
      <button
        type="button"
        className="toast__dismiss"
        aria-describedby={contentId}
        onClick={() => {
          onDismiss(mailKey);
        }}
      >
        <Icon name="close" />
        <span className="visually-hidden">
          <InlineText text={texts.rich("mail.dismiss")} textKey="mail.dismiss" />
        </span>
      </button>
    </div>
  );
}
