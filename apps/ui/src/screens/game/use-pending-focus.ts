// Where the focus goes after the next render, a hook of the game screen (ADR 0175).

import { useCallback, useEffect, useRef } from "react";

/**
 * A place in the game screen that the focus can be sent to: the terminal of a ticket the player
 * opened, the current ticket's row in the inbox, the heading of a mail a toast opened, the
 * handbook's search field, the achievements' heading, the selected tab of the side panel, or the
 * inbox row of a ticket (`row`).
 */
export type FocusTarget =
  | "terminal"
  | "current-row"
  | "mail"
  | "handbook-search"
  | "achievements"
  | "side-panel"
  | "level-row";

/** What a request for the focus names besides its target. */
export interface FocusRequest {
  /** The terminal (`terminalKey`) whose screen the focus waits for. */
  readonly terminal?: string;
  /** The ticket whose inbox row the target `level-row` names. */
  readonly row?: string;
}

/**
 * Sends the focus to a target after a render that shows it. `element` finds the target's element,
 * `null` while it is not rendered. A render that started before the change that set the target
 * can commit first, with the target's panel still hidden or still covered in the compact layout;
 * the target then waits for the next render instead of being lost. A target that waits for a
 * terminal waits until `terminalKey` is that terminal: opening a ticket or the playground replaces
 * the terminal, and the focus must not go to the old one, which goes away right after.
 */
export function usePendingFocus(
  terminalKey: string,
  element: (target: FocusTarget, row: string | undefined) => HTMLElement | null,
): (target: FocusTarget, request?: FocusRequest) => void {
  const pending = useRef<FocusTarget | undefined>(undefined);
  const pendingRow = useRef<string | undefined>(undefined);
  const pendingTerminal = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (pendingTerminal.current !== undefined && pendingTerminal.current !== terminalKey) {
      return;
    }
    const target = pending.current;
    if (target === undefined) {
      return;
    }
    const found = element(target, pendingRow.current);
    if (found?.closest("[hidden], .game-screen__frame > [inert]") !== null) {
      return;
    }
    pending.current = undefined;
    pendingTerminal.current = undefined;
    found.focus();
  });

  return useCallback((target: FocusTarget, request: FocusRequest = {}) => {
    pending.current = target;
    if (request.terminal !== undefined) {
      pendingTerminal.current = request.terminal;
    }
    if (request.row !== undefined) {
      pendingRow.current = request.row;
    }
  }, []);
}
