// The start screen (ROADMAP M3.1a, M3.1b, M4.D2): the night office of Gnomefield as a scene behind
// it (ADR 0134), the logo with the tagline, the main menu and the version. The menu
// holds only entries whose screens exist: Continue, a paper button, plays the last save when there
// is one (ADR 0135), Play opens the save slot screen, Settings the settings
// screen (ADR 0109), Quit closes the game. In the hidden developer mode (ADR 0127), an entry before
// Quit opens the developer bench; players never see it.

import { useEffect, useRef } from "react";

import logoUrl from "../../../../assets/brand/svg/logo-horizontal-dark.svg?no-inline";
import { OfficeScene } from "../scenes/office-scene";
import { InlineText } from "../texts/inline-text";
import { useTexts } from "../texts/texts-context";

export interface StartScreenProps {
  /** The app version, shown as data. */
  readonly version: string;
  /**
   * Plays the last save; only when a save slot holds a game. Without it, the menu has no Continue.
   */
  readonly onContinue?: (() => void) | undefined;
  /** Opens the save slot screen. */
  readonly onPlay: () => void;
  /** Opens the settings screen. */
  readonly onSettings: () => void;
  /** Closes the game. */
  readonly onQuit: () => void;
  /**
   * Opens the developer bench; only in the developer mode (ADR 0127). Without it, the menu has no
   * entry for the developer mode.
   */
  readonly onDeveloperMode?: (() => void) | undefined;
  /**
   * The entry that has the focus when the screen appears: Settings on the way back from them;
   * otherwise Continue when the menu has it, else Play.
   */
  readonly focusedEntry?: "settings" | undefined;
}

export function StartScreen({
  version,
  onContinue,
  onPlay,
  onSettings,
  onQuit,
  onDeveloperMode,
  focusedEntry,
}: StartScreenProps) {
  const texts = useTexts();
  const continueEntry = useRef<HTMLButtonElement>(null);
  const playEntry = useRef<HTMLButtonElement>(null);
  const settingsEntry = useRef<HTMLButtonElement>(null);

  // The keyboard is the main input (PRODUCT.md): the menu has the focus whenever the screen
  // appears, at the start and on the way back from another screen, so Enter chooses Continue, or
  // Play without a save; back from the settings, the focus is where the player left.
  const hasContinue = onContinue !== undefined;
  useEffect(() => {
    if (focusedEntry === "settings") {
      settingsEntry.current?.focus();
    } else {
      (hasContinue ? continueEntry : playEntry).current?.focus();
    }
  }, [focusedEntry, hasContinue]);

  return (
    <div className="start-screen">
      <OfficeScene className="start-screen__scene" />
      <div className="start-screen__shade" />
      <main className="start-screen__main">
        <div className="start-screen__brand">
          <h1 className="start-screen__title">
            {/* The logo's penguin blinks now and then (ADR 0139): an eyelid in the logo's ink lies
                over its eye and closes for a moment, like the penguin's in the scene. */}
            <span className="start-screen__logo-frame">
              <img className="start-screen__logo" src={logoUrl} alt={texts.plain("app.name")} />
              <span className="start-screen__logo-eyelid" aria-hidden="true" />
            </span>
          </h1>
          <p className="start-screen__tagline">
            <InlineText text={texts.rich("start.tagline")} textKey="start.tagline" />
          </p>
        </div>
        <nav className="start-screen__menu" aria-label={texts.plain("start.menu")}>
          <ul className="menu">
            {onContinue !== undefined && (
              <li>
                <button
                  ref={continueEntry}
                  type="button"
                  className="button button--paper menu__entry"
                  onClick={() => {
                    onContinue();
                  }}
                >
                  <InlineText text={texts.rich("start.continue")} textKey="start.continue" />
                </button>
              </li>
            )}
            <li>
              <button
                ref={playEntry}
                type="button"
                className="button menu__entry"
                onClick={() => {
                  onPlay();
                }}
              >
                <InlineText text={texts.rich("start.play")} textKey="start.play" />
              </button>
            </li>
            <li>
              <button
                ref={settingsEntry}
                type="button"
                className="button menu__entry"
                onClick={() => {
                  onSettings();
                }}
              >
                <InlineText text={texts.rich("start.settings")} textKey="start.settings" />
              </button>
            </li>
            {onDeveloperMode !== undefined && (
              <li>
                {/* Only developers see this entry, so its label is not in the UI catalogs. */}
                <button
                  type="button"
                  className="button menu__entry"
                  onClick={() => {
                    onDeveloperMode();
                  }}
                >
                  Developer mode
                </button>
              </li>
            )}
            <li>
              <button
                type="button"
                className="button menu__entry"
                // Without the click event: the desktop API cannot take DOM objects (ADR 0033).
                onClick={() => {
                  onQuit();
                }}
              >
                <InlineText text={texts.rich("start.quit")} textKey="start.quit" />
              </button>
            </li>
          </ul>
        </nav>
      </main>
      <footer className="start-screen__footer">
        <p className="start-screen__version">
          <InlineText
            text={texts.rich("start.version", { version: { code: version } })}
            textKey="start.version"
          />
        </p>
      </footer>
    </div>
  );
}
