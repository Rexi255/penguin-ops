# 0151. Brushed metal on the monitor bezel

- Status: Accepted; partly superseded by [0152](0152-a-hard-sheen-band-on-the-monitor-bezel.md) (the
  sheen that fades into the bezel's colour)
- Date: 2026-12-15
- Supersedes: –

## Context

ROADMAP M4.D7b asks for some depth: soft shadows, a vignette or a fine metal texture. Soft shadows
came with the office objects of M4.D4 (the Desk Rule of `DESIGN.md`). The owner chose the metal
texture, on the monitor bezel around the terminal (ADR 0141), because it stays an office object,
no text lies on it and it needs no exception from the contrast rules. `DESIGN.md` allows
gradients only inside illustrations and for the ground's time of day.

## Decision

- **The monitor bezel is brushed metal.** Its border is transparent and shows three background
  layers: the terminal's ground fills the inside (`padding-box`); over the frame lie fine lines of
  grain, one pixel every three pixels (`repeating-linear-gradient`), over the sheen of light from
  above, which fades into the bezel's colour within the top 40 % of the frame (`border-box`).
- **Two new decorative colour tokens per colour scheme:** `--color-bezel-grain`, a step lighter
  than the bezel, and `--color-bezel-sheen`, two steps lighter. Like the bezel they are under no
  text and have no contrast minimum.
- **`DESIGN.md` allows this gradient** next to illustrations and the time of day: textures of
  office objects may be drawn with gradients of their own tokens.
- The width of the bezel, its corners, its hairline edge and its shadow stay as ADR 0141 made
  them, so the terminal keeps its columns.

## Alternatives considered

- **A vignette on the screen's edges:** text at the edges would lie on a darker ground, which needs
  an exception from the contrast pairs.
- **A texture image:** an image cannot follow the colour schemes; the gradients read the tokens.
- **Grain along each side of the frame:** one gradient cannot follow four directions; four layers
  for four sides add much for a frame a quarter cell wide.

## Consequences

- Every screenshot that shows the terminal changes slightly.
- The badge printer and other office objects can use the same tokens later.
