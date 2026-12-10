# 0140. Buttons and key hints as key caps

- Status: Accepted
- Date: 2026-12-10
- Supersedes: –

## Context

ROADMAP M4.D4 asks for office objects as controls: buttons and F-key hints as key caps that press
down, the side panel as a clipboard or ticket board, the dossier as a real file with a tab, and the
terminal inside a monitor bezel. That is too much for one step, so it is split: M4.D4a the key
caps, M4.D4b the terminal's monitor bezel, M4.D4c the ticket clipboard (with the stamp in stamp
ink on paper, ADR 0136), M4.D4d the dossier as a file.

`DESIGN.md` ("Gnomefield at Night", ADR 0133): key caps and buttons stand on a short under-edge
(`0 3px 0` to `0 5px 0` in a darker shade) that disappears when they are pressed; small things like
key caps have 6 px corners; presses answer within the `press` duration (120 ms). Every control
stays a standard, recognisable one. The buttons were flat panel-coloured blocks, the footer's
keys small flat caps.

## Decision

- **Buttons are key caps.** `.button` stands on a 3 px under-edge (`--shadow-key`) in the new
  colour `--color-key-edge`. While pressed, it moves down by the edge's height (`--key-travel`)
  and the edge disappears, in the state duration (`--motion-duration-state`, 120 ms), which
  "reduce motion" zeroes. Hover and pressed keep their surface colours.
- **The keys of the key hints are small key caps**: 6 px corners (`--radius-key`) on a 2 px
  under-edge (`--shadow-key-small`). A cap sinks by 2 px (`--key-travel-small`) while its hint
  is pressed with the mouse. The hint of Tab, which the terminal answers itself and which is no
  button, never sinks.
- **The paper button is no key cap.** Continue stays paper with its soft shadow (ADR 0135); it
  loses the shadow when pressed but does not sink.
- **The under-edge is decorative.** A button's text carries its contrast, and buttons had no
  boundary before either, so `--color-key-edge` has no contrast minimum. Each scheme gives it a
  shade darker than its ground; high contrast, whose ground is black, uses a mid grey so the
  edge stays visible.
- **The real F-keys do not press the caps.** Pressing F1 to F3 on the keyboard acts at once;
  animating the footer for it would be motion triggered by typing next to the terminal, which
  the Quiet Terminal Rule keeps calm.
- Buttons keep their 2 px corners until the grounds and controls of the new world are rebuilt
  together; only the small caps take the 6 px of `DESIGN.md` now.

## Alternatives considered

- **A border at the bottom instead of a shadow:** it would change the button's height and move
  the layout; a shadow does not take space.
- **Move the caps on the real F-keys too:** see the Quiet Terminal Rule above.
- **The whole of M4.D4 at once:** the bezel, the clipboard and the dossier each change many
  screens and need their own review.

## Consequences

- Every screen with buttons or the footer changes its approved screenshots; CI draws them
  (ADR 0125).
- M4.D4b to M4.D4d follow in the ROADMAP.
