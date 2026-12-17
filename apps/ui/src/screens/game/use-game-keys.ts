// The game's keys (ADR 0020, ADR 0124), a hook of the game screen (ADR 0175).

import { useEffect } from "react";

/**
 * While `enabled` (no menu is open, which handles Esc itself), Esc calls `onEscape`, F1 `onF1`
 * and F2 `onF2`, and F3 `onF3` if there is one (the compact layout). A held key acts once.
 */
export function useGameKeys(
  enabled: boolean,
  onEscape: () => void,
  onF1: () => void,
  onF2: () => void,
  onF3: (() => void) | undefined,
): void {
  useEffect(() => {
    if (!enabled) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat) {
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        onEscape();
      } else if (event.key === "F1") {
        event.preventDefault();
        onF1();
      } else if (event.key === "F2") {
        event.preventDefault();
        onF2();
      } else if (event.key === "F3" && onF3 !== undefined) {
        event.preventDefault();
        onF3();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [enabled, onEscape, onF1, onF2, onF3]);
}
