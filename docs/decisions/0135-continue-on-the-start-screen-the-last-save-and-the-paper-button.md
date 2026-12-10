# 0135. Continue on the start screen: the last save and the paper button

- Status: Accepted
- Date: 2026-12-10
- Supersedes: –

## Context

ROADMAP M4.D2 asks for a "Continue" button for the last save on the start screen. ADR 0134 built
the scene (M4.D2a) and left Continue to M4.D2b. `DESIGN.md` places it as the first entry of the
menu, as a paper-coloured button: paper is the material of the objects the player reads like
printed paper, and the primary button is the first of them. Paper had no tokens yet, because the
grounds of "Gnomefield at Night" are introduced step by step (ADR 0133).

Three questions had to be answered: which save is "the last" one, which entry has the focus, and
how the focus ring of a light button on a dark ground meets 3:1, since `DESIGN.md` asks for a ring
that is visible on every ground it can appear on, paper included.

## Decision

- **The last save is the game with the latest `lastPlayed`** of all slots that hold a game the
  player can play (`lastPlayedGame` in `apps/ui/src/saves/save-slots.ts`). Empty and locked
  slots never count. Between two games with the same time, the first slot wins. Without a
  playable game the menu has no Continue.
- **Continue plays that game directly**, in its own slot, exactly as choosing the slot on the
  save slot screen would. Play still opens the save slot screen for every other choice.
- **Continue is the first entry and has the focus** whenever the start screen appears, so that
  Enter goes back to work. Back from the settings, Settings keeps the focus as before. Without a
  save, Play has the focus as before.
- **The label is "Continue" / "Weiterspielen"**, the same words the pause menu uses for going
  back to the game.
- **Paper gets three tokens**: `--color-paper`, `--color-paper-shade` (paper under the pointer
  and while pressed) and `--color-paper-ink` (the print on both), defined in every colour
  scheme. Paper Ink must meet 4.5:1 on both papers (7:1 in high contrast), and paper must meet
  3:1 against the page ground, so the button's edge is visible without its shadow.
- **The paper button is `.button--paper`**: paper with ink, the soft shadow of things on a desk
  (`--shadow-floating`), which disappears while the button is pressed.
- **The focus ring of a paper control stands on the ground, not on the paper.** The common ring
  (`--color-focus`, 2 px, set 2 px off the control) is kept; the gap of ground between ring and
  paper separates them, and the ring's contrast pair is the one it already has against every
  surface. A ring drawn on paper itself (for controls inside a clipboard or a dossier) is a
  question for the packages that put controls on paper (M4.D4) and needs its own pair then.

## Alternatives considered

- **Continue opens the save slot screen with the last slot focused:** one more step for the most
  common action, and the save slot screen already does that for Play.
- **The last save is the last slot that was written, remembered in the settings:** a second
  source of truth that can disagree with the saves; `lastPlayed` is already in every save.
- **A dark focus ring in paper ink around the paper button:** it would stand on the dark ground,
  where ink has almost no contrast.
- **Showing the player's name or chapter on Continue:** useful, but more text in the first
  button of the screen; the save slot screen shows the details. It can come back with the
  employee badges of M4.D6.

## Consequences

- Enter on the start screen now continues the last game instead of opening the save slots when a
  save exists; tests that relied on Play having the focus after a game was played move to Continue.
- The start screen has a new visible state with its own approved screenshots
  (`start-continue-*`), and the styleguide page shows three more tokens; their images come from
  CI's Linux run (ADR 0125).
- Paper is available as tokens for the next packages (toasts, the clipboard, the dossier).
