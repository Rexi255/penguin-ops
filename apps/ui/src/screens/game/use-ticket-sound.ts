// The sound of every change in the open ticket (ADR 0113), a hook of the game screen (ADR 0175).

import { useCallback, useEffect, useRef } from "react";

import type { UiSound } from "../../sounds/ui-sounds";
import { ticketSound } from "../../sounds/ticket-sound";
import type { TicketProgress } from "../../tickets/ticket-progress";

/**
 * Plays the sound of the biggest moment of every change of the open ticket's progress: opening a
 * ticket, resuming a game and starting it again in another language are silent. Returns whether
 * the latest change played a sound, so that a mail or an achievement it brought plays none of
 * its own.
 */
export function useTicketSound(
  levelId: string,
  ticket: TicketProgress,
  playSound: (sound: UiSound) => void,
): () => boolean {
  // The open ticket's progress as the player last heard it, and whether it played a sound.
  const heard = useRef({ levelId, ticket, sounded: false });
  useEffect(() => {
    const before = heard.current;
    const sound = before.levelId === levelId ? ticketSound(before.ticket, ticket) : undefined;
    heard.current = { levelId, ticket, sounded: sound !== undefined };
    if (sound !== undefined) {
      playSound(sound);
    }
  }, [levelId, ticket, playSound]);
  return useCallback(() => heard.current.sounded, []);
}
