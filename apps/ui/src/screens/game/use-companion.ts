// The penguin that comes by for a few seconds with every new hint of the open ticket (ADR 0153),
// a hook of the game screen (ADR 0175).

import { useEffect, useRef, useState } from "react";

import { COMPANION_DURATION_MS } from "../../companion/penguin-companion";

/** The penguin's visit: the number of the hint it comes with. */
export interface CompanionVisit {
  readonly number: number;
}

/**
 * The penguin's visit for the open ticket `levelId` with `hintsShown` hints, or `undefined` while
 * it is away. It comes when the hint count grows in the same ticket, not when it differs because
 * another ticket opened, and leaves after `COMPANION_DURATION_MS` or when another ticket opens.
 */
export function useCompanion(levelId: string, hintsShown: number): CompanionVisit | undefined {
  const [companion, setCompanion] = useState<CompanionVisit | undefined>(undefined);
  const lastHints = useRef({ levelId, hintsShown });
  useEffect(() => {
    const last = lastHints.current;
    lastHints.current = { levelId, hintsShown };
    if (last.levelId === levelId && hintsShown > last.hintsShown) {
      setCompanion({ number: hintsShown });
    } else if (last.levelId !== levelId) {
      setCompanion(undefined);
    }
  }, [levelId, hintsShown]);
  useEffect(() => {
    if (companion === undefined) {
      return undefined;
    }
    const timer = setTimeout(() => {
      setCompanion(undefined);
    }, COMPANION_DURATION_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [companion]);
  return companion;
}
