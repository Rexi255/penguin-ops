// The error screen (ADR 0173): when a screen fails while React draws it, an error boundary around
// the current screen catches the error, so that the window does not turn empty. The app saves the
// game being played, and the error screen says what happened in the game's voice and leads back
// to the main menu. It looks like the question before an action that cannot be undone (ADR 0106):
// a floating dialog, with its only button focused.

import { Component, type ErrorInfo, type ReactNode, useEffect, useId, useRef } from "react";

import { useTexts } from "../texts/texts-context";

export interface ScreenErrorBoundaryProps {
  readonly children: ReactNode;
  /** What is shown in place of the children once one of them failed. */
  readonly fallback: ReactNode;
  /** Gets the error once, when the boundary catches it. */
  readonly onError: (error: unknown) => void;
}

interface ScreenErrorBoundaryState {
  readonly failed: boolean;
}

/**
 * Shows `fallback` in place of its children once one of them threw while React drew it or ran
 * its effects. React needs a class for this; a new `key` starts it again.
 */
export class ScreenErrorBoundary extends Component<
  ScreenErrorBoundaryProps,
  ScreenErrorBoundaryState
> {
  override state: ScreenErrorBoundaryState = { failed: false };

  static getDerivedStateFromError(): ScreenErrorBoundaryState {
    return { failed: true };
  }

  override componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error("PenguinOps could not draw a screen:", error, info.componentStack);
    this.props.onError(error);
  }

  override render(): ReactNode {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

export interface ErrorScreenProps {
  /** Leaves the error screen for the main menu. */
  readonly onMainMenu: () => void;
}

/** What the player sees after a screen failed: what happened, and the way to the main menu. */
export function ErrorScreen({ onMainMenu }: ErrorScreenProps) {
  const texts = useTexts();
  const titleId = useId();
  const textId = useId();
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    button.current?.focus();
  }, []);

  return (
    <div className="dialog-layer error-screen">
      <div
        className="dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={textId}
      >
        <h1 id={titleId} className="dialog__title">
          {texts.plain("error.title")}
        </h1>
        <p id={textId} className="dialog__text">
          {texts.plain("error.text")}
        </p>
        <div className="dialog__actions">
          <button
            ref={button}
            type="button"
            className="button"
            onClick={() => {
              onMainMenu();
            }}
          >
            {texts.plain("error.main-menu")}
          </button>
        </div>
      </div>
    </div>
  );
}
