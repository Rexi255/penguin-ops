// The toasts of what arrives while the player plays (ADR 0116, ADR 0119), a hook of the game
// screen (ADR 0175).

import { useEffect, useRef } from "react";

/**
 * Calls `onArrival` with the keys of `keys` that are new: not among `known` when the screen
 * appeared, nor among the keys of an earlier call. The game screen shows a toast for each and
 * plays a sound, for new mails and for new achievements.
 */
export function useArrivalToasts(
  keys: readonly string[],
  known: Iterable<string>,
  onArrival: (arrived: readonly string[]) => void,
): void {
  // What arrived before the screen appeared is known and gets no toast.
  const seen = useRef(new Set(known));
  useEffect(() => {
    const arrived = keys.filter((key) => !seen.current.has(key));
    if (arrived.length === 0) {
      return;
    }
    for (const key of arrived) {
      seen.current.add(key);
    }
    onArrival(arrived);
  }, [keys, onArrival]);
}
