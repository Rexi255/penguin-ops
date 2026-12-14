# 0145. Save slots as employee badges

- Status: Accepted
- Date: 2026-12-14
- Supersedes: –

## Context

ROADMAP M4.D6 asks for the save slots as employee ID badges of Gnomefield (portrait or avatar,
rank, logo) and for the promotion as a full-screen moment in which a new badge prints. The
package is split: M4.D6a turns the save slots into badges, M4.D6b builds the promotion moment
with the same badge.

Until now a slot was a flat panel row in the style of the Flat Rack Rule, which "Gnomefield at
Night" (ADR 0133) replaces with office objects on paper. The player has no portrait of their own;
the owner chose the game's penguin as the photo on every badge.

## Decision

- **The badge is a card of paper** (`apps/ui/src/career/employee-badge.tsx`) with the soft
  shadow of things on a desk. A strap of gnome-hat red (`--color-scene-gnome-hat`), three quarters
  of a cell high, runs along its top edge and carries the logo of Gnomefield GmbH (a gnome's face
  under its hat) and the company's name, a new UI text `badge.company`. A hole for the lanyard is
  punched through the strap in the ground's colour.
- **The company's name on the strap is a logotype**: decorative, hidden from screen readers and
  printed in paper ink. The strap draws it as generated content from an attribute, so that it is
  no text of the slot's button: axe's rule `label-content-name-mismatch` asks that a button's
  visible text appear word for word in its accessible name. Text that is part of a logo has no contrast minimum (WCAG 1.4.3); paper
  ink still stands clearly off the strap in every colour scheme.
- **Below the strap** stand the photo (three cells square), the badge's text and, at the right,
  a label in muted ink. The photo is the penguin for a game (`Portrait` gains the subject
  `penguin` and the size `medium`), an empty dashed frame for an empty slot and a lock for a save
  the game cannot play. All three are decorative; the text says the same.
- **On the save slot screen** each slot button is a badge. The label is the slot's name; the text
  is the player's name and the mode in the heading weight, then the rank on white label tape like
  in the top bar after the visible label "Rank" (`slots.rank` loses its placeholder), the solved
  tickets,
  the play time and when the game was last played, in muted ink. An empty or locked slot prints
  its state in muted ink. The label comes first in the badge's markup and the grid places it at
  the right, so the visible text reads in the order of the button's accessible name, which only
  changes from "Rank: Trainee" to "Rank Trainee".
- **A badge reacts like the paper button**: it shades to Paper Shade on hover and lies flat when
  pressed; a locked badge does neither. Its focus ring stands on the ground (ADR 0135).
- **The badges are 56 columns wide** instead of 45, so that the rank, the tickets and the play
  time share one line; the screen's areas keep a cell and a half apart and a cell from the
  window's edges, so that three badges and Back fit into the smallest window (960 × 600).

## Consequences

- The approved screenshots of the save slot screen, its menu and its dialogs change.
- M4.D6b can print the same badge on a promotion.
- The player still has no face of their own; an avatar choice is an idea for later.
