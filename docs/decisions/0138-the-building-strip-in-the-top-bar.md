# 0138. The building strip in the top bar

- Status: Accepted
- Date: 2026-12-10
- Supersedes: –

## Context

ROADMAP M4.D3c is the third part of the game feel (ADR 0136): a window of the building lights up
when a ticket is solved. `DESIGN.md` ("Gnomefield at Night", ADR 0133) draws every chapter as a
room or a floor of the company's building, lets every solved ticket switch on a light, and places
a building strip with one window per ticket of the chapter in the top bar, as a picture that
carries information and therefore has a text alternative. Lit windows are lamp amber, the
player's colour.

The top bar's career (ADR 0118) showed the open ticket's chapter as yellow tape segments, one per
ticket, printed when solved and outlined while open, hidden from screen readers, which hear
"1 of 3 tickets of this chapter solved". The label-tape world those segments belong to was
replaced by ADR 0133. The top bar is tight: at 200 % in the smallest window it already wraps.

## Decision

- **The building strip replaces the tape segments** in the career, between the rank and the XP,
  at the same place and about the same width: `BuildingStrip`
  (`apps/ui/src/career/building-strip.tsx`) draws the floor of the open ticket's chapter as an
  inline SVG one cell high, a roof edge and a facade with one window per ticket. It scales with
  the font size like the rest of the bar. The mockup's wide building in the middle of the top bar
  waits for the top bar's own redesign, which also has to solve the wrapping at 200 %.
- **Lit and dark windows are told apart by lightness, not hue.** A solved ticket's window is
  filled with `--color-player` (lamp amber); an open one is filled with the night sky and framed
  in `--color-control-border`. Both must meet 3:1 against the facade, `--color-scene-wall`, in
  every scheme; `token-contrast.ts` gets the pair, and `--color-scene-wall` leaves the list of
  purely decorative colours. Roof and facade stay decorative.
- **The picture is hidden from screen readers**; the career's existing sentence about the
  chapter's progress stays its text alternative.
- **A window lights up only when the player watches**: the strip remembers the chapter and the
  number of solved tickets it showed. When the same chapter has more solved tickets, the newly lit
  windows get `building__window--lighting` (dark to lamp amber) and a halo of lamp light that
  glows and fades (`building__halo`), both in `--motion-duration-reward` with
  `--motion-easing-reward`. Another chapter, fewer solved tickets or a new screen show the
  windows lit without a moment. "Reduce motion" zeroes the duration, so the window is lit at once
  and the halo, transparent at its end, never shows.
- **The "Bright Lamp" colour of `DESIGN.md`** for a light just switched on is the halo for now,
  in the player's colour; a token of its own comes when the grounds turn night indigo.

## Alternatives considered

- **Keep the segments and only animate them:** the segments are an object of the replaced
  label-tape world; the building is the signature of the new one.
- **The whole building with all chapters as floors:** more chapters than fit into one cell of
  height are planned (about 50 for v1.0); a chapter map is a scene of its own for a later package.
- **Scene colours for the windows (`--color-scene-lamp` and `--color-scene-sky`):** they have no
  contrast minimum, so a scheme could make lit and dark windows hard to tell apart.

## Consequences

- Every screenshot with the top bar of the game screen changes; CI draws the new images
  (ADR 0125).
- Solving a ticket now has three reward moments at once: the stamp lands, the XP count up and the
  chapter's window lights up.
- The game screen passes the chapter's ID to the career bar.
