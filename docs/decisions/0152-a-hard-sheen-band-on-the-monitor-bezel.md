# 0152. A hard sheen band on the monitor bezel

- Status: Accepted
- Date: 2026-12-15
- Supersedes: [0151](0151-brushed-metal-on-the-monitor-bezel.md) (only the sheen that fades into the
  bezel's colour)

## Context

ADR 0151 drew the sheen on the monitor bezel as a smooth fade from `--color-bezel-sheen` into the
bezel's colour over the top 40 % of the frame. On `main`, CI's screenshot tests then found two
images (`game-hint`, English, retro CRT and high contrast) that differed from the images drawn by
the same Chromium on the pull request: 250 and 511 pixels along the bezel's left side, each by one
step of a colour channel. Chromium dithers smooth gradients, and the dithering is not always the
same; the screenshot tests allow no tolerance (ADR 0125), and lowering it is not allowed.

## Decision

- **The sheen is a hard band:** the light falls on the bezel's top edge, which is
  `--color-bezel-sheen` for the width of the frame (`var(--space-1)`); the rest of the frame is the
  bezel's colour. The layer uses hard stops only, like the grain.
- **Layers of office objects use hard stops only**, so that every run draws the same pixels.

## Alternatives considered

- **Keep the fade and add a tolerance to the two screenshots:** weakening a check is not allowed.
- **Keep the fade in more, smaller steps:** still a pattern of hard bands across the frame, which
  reads as stripes rather than light.

## Consequences

- The screenshots that show the terminal change again; CI draws them (ADR 0125).
- The grain and the tokens of ADR 0151 stay.
