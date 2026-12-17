// The game screen's footer (ADR 0096, ADR 0175): the key hints of the keys that work, each a
// button that does what its key does, and the alert after a failed save.

import { Icon } from "../../icons/icon";
import { InlineText } from "../../texts/inline-text";
import { useTexts } from "../../texts/texts-context";

/** The F3 key hint of the compact layout (ADR 0124), which shows the side panel or the terminal. */
export interface SidePanelToggle {
  /** The id of the side panel that F3 shows. */
  readonly id: string;
  /** Whether the side panel is shown in the terminal's place. */
  readonly open: boolean;
  readonly onToggle: () => void;
}

export interface GameFooterProps {
  /** Shows the next hint; `undefined` in the playground, which has no hints and no F1 hint. */
  readonly onHint: (() => void) | undefined;
  readonly onHandbook: () => void;
  /** The F3 key hint; `undefined` outside the compact layout. */
  readonly sidePanel: SidePanelToggle | undefined;
  readonly onMenu: () => void;
  /** Whether the latest save failed; the footer then says that the game is not saved. */
  readonly saveFailed: boolean;
}

export function GameFooter({ onHint, onHandbook, sidePanel, onMenu, saveFailed }: GameFooterProps) {
  const texts = useTexts();
  return (
    <footer className="game-screen__footer">
      {onHint !== undefined && (
        <button type="button" className="key-hint" aria-keyshortcuts="F1" onClick={onHint}>
          <kbd className="key-hint__key">
            <InlineText text={texts.rich("keys.f1")} textKey="keys.f1" />
          </kbd>{" "}
          <InlineText text={texts.rich("game.hint")} textKey="game.hint" />
        </button>
      )}
      <button type="button" className="key-hint" aria-keyshortcuts="F2" onClick={onHandbook}>
        <kbd className="key-hint__key">
          <InlineText text={texts.rich("keys.f2")} textKey="keys.f2" />
        </kbd>{" "}
        <InlineText text={texts.rich("game.handbook")} textKey="game.handbook" />
      </button>
      {sidePanel !== undefined && (
        <button
          type="button"
          className="key-hint"
          aria-keyshortcuts="F3"
          aria-controls={sidePanel.id}
          aria-expanded={sidePanel.open}
          onClick={sidePanel.onToggle}
        >
          <kbd className="key-hint__key">
            <InlineText text={texts.rich("keys.f3")} textKey="keys.f3" />
          </kbd>{" "}
          <InlineText text={texts.rich("game.side-panel")} textKey="game.side-panel" />
        </button>
      )}
      {/* The terminal answers Tab itself, so its hint is no button (ADR 0096). */}
      <span className="key-hint key-hint--terminal">
        <kbd className="key-hint__key">
          <InlineText text={texts.rich("keys.tab")} textKey="keys.tab" />
        </kbd>{" "}
        <InlineText text={texts.rich("game.complete")} textKey="game.complete" />
      </span>
      <button
        type="button"
        className="key-hint"
        aria-keyshortcuts="Escape"
        onClick={() => {
          onMenu();
        }}
      >
        <kbd className="key-hint__key">
          <InlineText text={texts.rich("keys.escape")} textKey="keys.escape" />
        </kbd>{" "}
        <InlineText text={texts.rich("game.menu")} textKey="game.menu" />
      </button>
      {/* An alert, so that the player hears it at once; it stays until a save works again. */}
      <p className="save-warning" role="alert">
        {saveFailed && (
          <>
            <Icon name="incident" />
            <InlineText text={texts.rich("game.not-saved")} textKey="game.not-saved" />
          </>
        )}
      </p>
    </footer>
  );
}
