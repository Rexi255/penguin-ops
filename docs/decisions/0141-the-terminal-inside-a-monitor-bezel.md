# 0141. The terminal inside a monitor bezel

- Status: Accepted
- Date: 2026-12-10
- Supersedes: –

## Context

ROADMAP M4.D4b, the second part of the office objects (ADR 0140): the terminal inside a monitor
bezel. `DESIGN.md` ("Gnomefield at Night", ADR 0133) places the terminal "inside a monitor bezel"
whose edge is a hairline rule, and lets the bezel cast the soft shadow of things on a desk. The
Quiet Terminal Rule keeps the terminal itself unchanged: nothing moves in it, and it keeps
Debian's colours.

The terminal filled its grid area edge to edge, with a padding of one cell on the left and right.
Every pixel of frame costs columns, and the compact layout (ADR 0124) is chosen below 90 cells so
that the terminal keeps about 44 columns next to the side panel.

## Decision

- **The terminal's area is the monitor.** `.game-screen__terminal` stands half a cell off the
  screen's other areas and gets a bezel a quarter cell wide in the new decorative colour
  `--color-bezel`, with 12 px corners (`--radius-bezel`), a hairline edge in `--color-rule` and
  the soft shadow of things on a desk (`--shadow-floating`). It clips its content to the rounded
  screen and is the containing block of hidden texts inside it.
- **The terminal keeps its columns.** Its own padding shrinks from one cell to half a cell on
  each side, so the bezel and its gap take about as much width as the padding gave up; the limit
  of the compact layout stays 90 cells.
- **In the compact layout the gap is a quarter cell**, because at large font sizes every line
  counts.
- **Each scheme defines the bezel's colour** a step lighter than its panel; it frames the
  terminal and lies under no text, so it has no contrast minimum.
- Toasts keep their place over the terminal's top right corner, inside the bezel.

## Alternatives considered

- **A thick bezel with a chin and a power LED like a real monitor:** it would cost a line of the
  terminal at every size; a detail like that belongs in the scenes.
- **Keep the terminal's padding and add the bezel around it:** the terminal would lose about four
  columns, and the compact layout would come earlier.

## Consequences

- Every screenshot of the game screen changes; CI draws the new images (ADR 0125).
- The terminal's text starts half a cell from the bezel instead of a cell from the side panel.
