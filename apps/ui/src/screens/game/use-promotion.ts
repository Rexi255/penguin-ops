// The promotion as a story moment (ADR 0120), a hook of the game screen (ADR 0175).

import type { PromotionDisplay } from "@penguin-ops/gameplay";
import { useEffect, useRef } from "react";

/**
 * Watches the player's `rank` among `ranks`, lowest first, and calls `onCard` or `onToast`, as
 * `display` says, when it rises. The rank the game starts with is no promotion, nor is a rank
 * that stays or falls.
 */
export function usePromotion(
  ranks: readonly string[],
  rank: string,
  display: PromotionDisplay,
  onCard: (rank: string) => void,
  onToast: (rank: string) => void,
): void {
  // The rank the player last had, to tell a promotion from a resumed game's rank.
  const lastRank = useRef(rank);
  useEffect(() => {
    const before = ranks.indexOf(lastRank.current);
    lastRank.current = rank;
    if (ranks.indexOf(rank) <= before) {
      return;
    }
    switch (display) {
      case "card":
        onCard(rank);
        break;
      case "toast":
        onToast(rank);
        break;
    }
  }, [rank, display, ranks, onCard, onToast]);
}
