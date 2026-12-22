// Who may use `sudo` in the game (ADR 0188): the player from the promotion to junior Linux admin on.
// The engine asks for the group `sudo`, as Debian does; `levelWorldSpec` puts the player into it.

/** The first rank whose holders may use `sudo`. */
export const SUDO_RANK = "junior-linux-admin";

/** Whether a player with the rank `rank` may use `sudo`; `ranks` lists all from the lowest up. */
export function mayUseSudo(ranks: readonly string[], rank: string): boolean {
  const first = ranks.indexOf(SUDO_RANK);
  return first !== -1 && ranks.indexOf(rank) >= first;
}
