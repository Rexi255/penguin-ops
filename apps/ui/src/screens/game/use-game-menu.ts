// What floats over the game: the pause menu, the settings in its place, the card of a promotion
// (ADR 0120), the chapter map (ADR 0167) or the question before a ticket starts again (ADR 0182),
// with the focus they take and give back; hooks of the game screen (ADR 0175).

import { type RefObject, useCallback, useEffect, useRef, useState } from "react";

/** What floats over the game; `none` while the player plays. */
export type GameMenuKind = "none" | "pause" | "settings" | "promotion" | "map" | "restart";

/** The menu over the game and the ways to open and close it. */
export interface GameMenu {
  readonly kind: GameMenuKind;
  /** Whether a menu is open, which pauses the game. */
  readonly paused: boolean;
  /** The rank of the promotion whose card is open. */
  readonly promotedTo: string | undefined;
  /** The pause menu's entry with the focus: Settings when the player comes back from them. */
  readonly pauseFocus: "continue" | "settings";
  readonly openPause: () => void;
  readonly openMap: () => void;
  /** Asks whether the open ticket should start again. */
  readonly openRestart: () => void;
  readonly openSettings: () => void;
  /** Goes back from the settings to the pause menu, with the focus on its Settings entry. */
  readonly closeSettings: () => void;
  readonly showPromotion: (rank: string) => void;
  /** Closes the menu; the focus goes back to where it was when the menu opened. */
  readonly close: () => void;
  /** Closes the menu and gives the focus to `element` instead. */
  readonly closeFocusing: (element: HTMLElement | null) => void;
  /** Closes the menu and leaves the focus to a target the game screen sent it to. */
  readonly closeForPendingFocus: () => void;
  /** The element that had the focus when the menu opened. */
  readonly focusBefore: RefObject<HTMLElement | null>;
  /** Whether the menu that closes leaves the focus to a pending target. */
  readonly focusPending: RefObject<boolean>;
}

/** The element with the focus, to give it back when the menu closes. */
function activeElement(): HTMLElement | null {
  const active = document.activeElement;
  return active instanceof HTMLElement ? active : null;
}

/** The menu over the game; it starts closed. */
export function useGameMenu(): GameMenu {
  const [kind, setKind] = useState<GameMenuKind>("none");
  const [promotedTo, setPromotedTo] = useState<string | undefined>(undefined);
  const [pauseFocus, setPauseFocus] = useState<"continue" | "settings">("continue");
  const focusBefore = useRef<HTMLElement | null>(null);
  const focusPending = useRef(false);

  const openPause = useCallback(() => {
    focusBefore.current = activeElement();
    setPauseFocus("continue");
    setKind("pause");
  }, []);
  // The chapter map pauses the game like the pause menu and gives the focus back when it closes.
  const openMap = useCallback(() => {
    focusBefore.current = activeElement();
    setKind("map");
  }, []);
  const openRestart = useCallback(() => {
    focusBefore.current = activeElement();
    setKind("restart");
  }, []);
  const openSettings = useCallback(() => {
    setKind("settings");
  }, []);
  const closeSettings = useCallback(() => {
    setPauseFocus("settings");
    setKind("pause");
  }, []);
  const showPromotion = useCallback((rank: string) => {
    focusBefore.current = activeElement();
    setPromotedTo(rank);
    setKind("promotion");
  }, []);
  const close = useCallback(() => {
    setKind("none");
  }, []);
  const closeFocusing = useCallback((element: HTMLElement | null) => {
    focusBefore.current = element;
    setKind("none");
  }, []);
  const closeForPendingFocus = useCallback(() => {
    focusPending.current = true;
    setKind("none");
  }, []);

  return {
    kind,
    paused: kind !== "none",
    promotedTo,
    pauseFocus,
    openPause,
    openMap,
    openRestart,
    openSettings,
    closeSettings,
    showPromotion,
    close,
    closeFocusing,
    closeForPendingFocus,
    focusBefore,
    focusPending,
  };
}

/**
 * Gives the focus back whenever the menu closes: to the element that had it when the menu
 * opened, or to `fallback` (the terminal's input line) if that is gone; when the screen appears,
 * `fallback` gets it. The frame is inert while the menu is open, so this waits until it is not.
 */
export function useFocusAfterMenu(menu: GameMenu, fallback: RefObject<HTMLElement | null>): void {
  const { paused, focusBefore, focusPending } = menu;
  useEffect(() => {
    if (paused) {
      return;
    }
    const target = focusBefore.current;
    focusBefore.current = null;
    if (focusPending.current) {
      focusPending.current = false;
      return;
    }
    if (target !== null && target !== document.body && target.isConnected) {
      target.focus();
    } else {
      fallback.current?.focus();
    }
  }, [paused, focusBefore, focusPending, fallback]);
}
