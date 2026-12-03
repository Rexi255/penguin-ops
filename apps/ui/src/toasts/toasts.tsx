// The toasts of the game (ROADMAP M3.11b, M3.12b, ADR 0116, ADR 0119): a small stack over the top
// right corner of the terminal, newest first, in which news prints out as a strip of label tape: a
// new mail on violet mail tape with its sender and subject, an unlocked achievement on yellow tape
// with its title and description, and in Sandbox mode a promotion on yellow tape with the new
// rank (ADR 0120). A toast never takes the focus, so the player keeps typing; the
// area is a polite live region, so screen readers announce a new toast without moving the focus.
// A toast opens what it is about when the player clicks it and goes away by itself after
// `TOAST_DURATION_MS`, while neither the pointer nor the focus is on it and the game is not
// paused, or when the player dismisses it.

import type { RichTextInline } from "@penguin-ops/content";
import { type ReactNode, type Ref, useEffect, useId, useState } from "react";

import { Icon } from "../icons/icon";
import type { MailView } from "../mail/mail-texts";
import { InlineText, Inlines } from "../texts/inline-text";
import { useTexts } from "../texts/texts-context";

/** How long a toast stays on screen while nobody looks at it: long enough to read it. */
export const TOAST_DURATION_MS = 8000;

/** How many toasts the stack shows at most; a further one pushes out the oldest. */
export const MAX_TOASTS = 3;

/**
 * A toast: of the mail with the key `key` (`mailKey` of mail-texts), of the achievement with the
 * ID `key`, or of the promotion to the rank with the ID `key`.
 */
export interface Toast {
  readonly kind: "mail" | "achievement" | "promotion";
  readonly key: string;
}

/** The title and description of an achievement, each one paragraph (ADR 0119). */
export interface AchievementView {
  readonly title: readonly RichTextInline[];
  readonly description: readonly RichTextInline[];
}

function sameToast(a: Toast, b: Toast): boolean {
  return a.kind === b.kind && a.key === b.key;
}

/**
 * The toasts after the news `arrived` came in, oldest first: the new ones join the end, and only
 * the newest `MAX_TOASTS` stay.
 */
export function addToasts(toasts: readonly Toast[], arrived: readonly Toast[]): readonly Toast[] {
  if (arrived.length === 0) {
    return toasts;
  }
  const kept = toasts.filter((toast) => !arrived.some((news) => sameToast(news, toast)));
  return [...kept, ...arrived].slice(-MAX_TOASTS);
}

/** The toasts without the toast `removed`. */
export function removeToast(toasts: readonly Toast[], removed: Toast): readonly Toast[] {
  return toasts.some((toast) => sameToast(toast, removed))
    ? toasts.filter((toast) => !sameToast(toast, removed))
    : toasts;
}

export interface ToastsProps {
  /** The toasts to show, oldest first. */
  readonly toasts: readonly Toast[];
  /** The texts of every mail by `mailKey`. */
  readonly mailViews: ReadonlyMap<string, MailView>;
  /** The texts of every achievement by its ID. */
  readonly achievementViews: ReadonlyMap<string, AchievementView>;
  /** Whether the game is paused; the toasts then wait. */
  readonly paused: boolean;
  /** Opens what a toast is about. */
  readonly onOpen: (toast: Toast) => void;
  /** Removes a toast, after its time or because the player dismissed it. */
  readonly onDismiss: (toast: Toast) => void;
  /** The area of the toasts, so the game screen can tell whether the focus is in it. */
  readonly ref?: Ref<HTMLElement>;
}

export function Toasts({
  toasts,
  mailViews,
  achievementViews,
  paused,
  onOpen,
  onDismiss,
  ref,
}: ToastsProps) {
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
      {[...toasts].reverse().map((toast) => (
        <ToastCard
          key={`${toast.kind}:${toast.key}`}
          toast={toast}
          paused={paused}
          onOpen={onOpen}
          onDismiss={onDismiss}
        >
          <ToastContent toast={toast} mailViews={mailViews} achievementViews={achievementViews} />
        </ToastCard>
      ))}
    </section>
  );
}

/** What a toast says: its tape, then what it is about. */
function ToastContent({
  toast,
  mailViews,
  achievementViews,
}: {
  readonly toast: Toast;
  readonly mailViews: ReadonlyMap<string, MailView>;
  readonly achievementViews: ReadonlyMap<string, AchievementView>;
}) {
  const texts = useTexts();
  switch (toast.kind) {
    case "mail": {
      const view = mailViews.get(toast.key);
      if (view === undefined) {
        throw new Error(`There are no texts of the mail "${toast.key}".`);
      }
      return (
        <>
          <span className="toast__tape toast__tape--mail">
            <Icon name="mail" />
            <InlineText text={texts.rich("mail.new")} textKey="mail.new" />
          </span>{" "}
          <span className="toast__from">
            <Inlines inlines={view.from} />
          </span>{" "}
          <span className="toast__subject">
            <Inlines inlines={view.subject} />
          </span>
        </>
      );
    }
    case "achievement": {
      const view = achievementViews.get(toast.key);
      if (view === undefined) {
        throw new Error(`There are no texts of the achievement "${toast.key}".`);
      }
      return (
        <>
          <span className="toast__tape toast__tape--achievement">
            <Icon name="solved" />
            <InlineText text={texts.rich("toasts.achievement")} textKey="toasts.achievement" />
          </span>{" "}
          <span className="toast__subject">
            <Inlines inlines={view.title} />
          </span>{" "}
          <span className="toast__from">
            <Inlines inlines={view.description} />
          </span>
        </>
      );
    }
    case "promotion":
      return (
        <>
          <span className="toast__tape toast__tape--achievement">
            <Icon name="user" />
            <InlineText text={texts.rich("promotion.label")} textKey="promotion.label" />
          </span>{" "}
          <span className="toast__subject">
            <InlineText
              text={texts.rich("toasts.promoted", { rank: texts.rankName(toast.key) })}
              textKey="toasts.promoted"
            />
          </span>
        </>
      );
  }
}

/** One toast: a button that opens what it is about and a button that dismisses it. */
function ToastCard({
  toast,
  paused,
  onOpen,
  onDismiss,
  children,
}: {
  readonly toast: Toast;
  readonly paused: boolean;
  readonly onOpen: (toast: Toast) => void;
  readonly onDismiss: (toast: Toast) => void;
  readonly children: ReactNode;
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
      onDismiss(toast);
    }, TOAST_DURATION_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [waiting, toast, onDismiss]);

  return (
    <div
      className={`toast toast--${toast.kind}`}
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
          onOpen(toast);
        }}
      >
        {children}
      </button>
      <button
        type="button"
        className="toast__dismiss"
        aria-describedby={contentId}
        onClick={() => {
          onDismiss(toast);
        }}
      >
        <Icon name="close" />
        <span className="visually-hidden">
          <InlineText text={texts.rich("toasts.dismiss")} textKey="toasts.dismiss" />
        </span>
      </button>
    </div>
  );
}
