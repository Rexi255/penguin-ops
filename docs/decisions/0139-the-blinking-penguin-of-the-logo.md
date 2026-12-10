# 0139. The blinking penguin of the logo

- Status: Accepted
- Date: 2026-12-10
- Supersedes: –

## Context

ROADMAP M4.D3 lists small idle animations: the rack's LEDs and the logo's penguin blinking. The
rack's LEDs, a monitor's glow and the scene penguin's blink came with the start screen's scene
(ADR 0134). M4.D3d is the last part of the game feel (ADR 0136): the penguin of the logo.

The start screen shows the logo as an image file, `assets/brand/svg/logo-horizontal-dark.svg`
(ADR 0089), the same in every colour scheme. An animation inside the SVG file would not follow
the game's own "reduce motion" setting, which lives on the document's root (ADR 0110), and the
brand files are the source of every raster icon, so they should stay still.

## Decision

- **An eyelid over the image.** The start screen wraps the logo in a frame and lays a small
  ellipse over the penguin's eye, placed and sized in shares of the logo's view box, so it
  follows the logo at every size. It is hidden from screen readers; the heading's name stays the
  logo's alternative text.
- **Its colour is the logo file's own dark ink**, a new token `--color-logo-ink` with the same
  value in every scheme, because the logo image is the same in every scheme. It is decorative.
- **It blinks with the scene penguin's keyframes** (`scene-blink`): it rests folded up, so the
  eye is open, and closes for a moment once per cycle of `--motion-duration-idle` times 2.25,
  so the two penguins blink at different times. "Reduce motion" zeroes the idle duration and
  stops it open; a test guards that the blink starts and ends in that resting state.
- **The logo files stay unchanged**, so `npm run brand:rasters` and the icons are not touched.

## Alternatives considered

- **An inline SVG copy of the logo in the start screen:** two copies of the brand to keep in
  step; the overlay needs only the eye's position.
- **A CSS or SMIL animation inside the logo file:** it would only follow the system's setting,
  not the game's "reduce motion", and would move in every place the file is used.

## Consequences

- M4.D3 is complete: the stamp, XP counting up, toasts easing in, the building strip and the idle
  details all follow the motion grammar of ADR 0133 and stop with "reduce motion".
- The start screen's screenshots do not change: they are taken with "reduce motion", where the
  eye is open.
- If the logo's penguin is ever redrawn, the eyelid's position in `styles.css` must follow it.
