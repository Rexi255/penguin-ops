# 0142. The ticket on a clipboard

- Status: Accepted
- Date: 2026-12-11
- Supersedes: –

## Context

ROADMAP M4.D4c, the third part of the office objects (ADR 0140): the ticket in the side panel as
a clipboard, with the "solved" stamp in stamp ink on paper. `DESIGN.md` ("Gnomefield at Night",
ADR 0133) names the ticket clipboard as the first paper object, with Paper Ink and Muted Ink on
Paper, Stamp Ink for the stamp and completed steps, and Lamp on Paper for the active ticket's
outline, because lamp amber is too light for a 3:1 boundary on paper. Paper casts the soft shadow
of things on a desk. ADR 0136 kept the stamp in the colour of success until the ticket became
paper.

The ticket panel was text on the side panel's surface; its steps were tape segments in the yellow
of the XP tape and the fibre orange of the player.

## Decision

- **The ticket is a sheet of paper on a clipboard.** The ticket's article gets the paper colour
  with paper ink, 6 px corners (`--radius-sheet`), a board a quarter cell wide around it in the
  new decorative colour `--color-clipboard`, drawn as a shadow so that it takes no space, and the
  soft shadow of things on a desk. A clip ten columns wide in the new decorative colour
  `--color-clip` holds the paper's top edge and stands half a cell above it; the ticket keeps
  half a cell of room above it for the clip. The paper's padding is a cell at the top, under the
  clip, and three quarters of a cell elsewhere.
- **Everything printed on the ticket takes the paper's colours.** Secondary text (the state row,
  the section titles, the labels of hints and messages, the extra goals' XP and state) is the new
  `--color-paper-ink-muted`; the rules between sections are the new decorative
  `--color-paper-rule`. Success on the ticket (the stamp, the icons of completed steps and reached
  extra goals, the state of a reached extra goal) is the new `--color-stamp-ink`.
- **The steps are printed segments**: completed steps filled in stamp ink, the current step framed
  in the new `--color-player-on-paper`, the steps after it outlined in muted ink.
- **The stamp is in stamp ink only on the paper.** In the inbox, whose rows are not paper, it keeps
  the colour of success.
- **The next ticket stays on the panel.** It follows the clipboard after the hairline rule in the
  panel's colours, because it is a way to the next ticket, not part of this one.
- **Every scheme defines the new colours.** Muted ink and stamp ink meet 4.5:1 (7:1 in high
  contrast) on paper, lamp on paper meets 3:1; the token test proves it. The board and the clip
  hold the paper and lie under no text, so they have no contrast minimum.

## Alternatives considered

- **A whole clipboard element with a thick board around the panel:** it would cost the side panel
  about a column on each side; a board a quarter cell wide reads as a clipboard already.
- **Paper for the inbox rows too:** the inbox is a list of tickets, not one ticket; its rows
  become paper with the ticket board of a later step, if at all.
- **Keep lamp amber for the current step:** it does not reach 3:1 on paper in any scheme.

## Consequences

- Every screenshot with an open ticket changes; CI draws the new images (ADR 0125).
- The ticket's text column is about a column narrower on each side than before.
- `DESIGN.md` already describes the clipboard; the sidecar of impeccable follows at the end of the
  design pass (ADR 0133).
