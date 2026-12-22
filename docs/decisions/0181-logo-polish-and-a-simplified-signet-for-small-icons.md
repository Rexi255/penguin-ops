# 0181. Logo polish and a simplified signet for small icons

- Status: Accepted
- Date: 2026-12-22
- Supersedes: –

## Context

ADR 0040 took over the owner's logo and left its final polish to M5.1. A look at every size showed
three weak spots: a kink where the head meets the back, a hard notch between the body and the foot,
and the icons at 16 and 24 px, where the eye turns grey, the beak blurs and the cursor `_` is a
smear, because the full drawing is only scaled down (ADR 0089). The owner compared the old logo
with three variants on 2026-12-22 and chose variant B.

## Decision

- The back runs into the head without a kink, and the foot runs into the body with a small curve.
  All signet and horizontal SVGs, coloured and mono, and `web/favicon.svg` carry the new shapes. The
  idea, the colours (ADR 0088), the beak, the eye, the cursor and the wordmark stay.
- Small icons have their own drawing, `assets/brand/svg/logo-signet-small.svg`: a broader body, a
  larger eye on the pixel grid of 16 px, a larger beak and no cursor.
- `scripts/brand/raster-plan.ts` draws icons up to 24 px (`SMALL_SIGNET_MAX_SIZE`) from it: 16, 20
  and 24 px in the Windows icon, 16 and 24 px for Linux and 16 px in `favicon.ico`. Larger icons
  use the full signet. The styleguide shows the same split.

## Alternatives considered

- **Variant A, only the smoothed shapes:** the small icons, the weakest part, would stay blurred.
- **Variant C, also a thicker beak and cursor at every size:** the large logo looked clumsier and
  the beak no longer matched the `>_` of the wordmark; the small icons were the same as in B.
- **The simplified drawing for 32 px as well:** the full signet is readable from 32 px on, and the
  cursor is part of the logo's idea.

## Consequences

- A change of the penguin's shape now has to be made in two drawings.
- A browser that prefers `web/favicon.svg` over the ICO file scales the full signet at 16 px.
- The eye keeps its place, so the blink of the start screen (ADR 0139) needs no change.
- The start screen and the styleguide page look slightly different, so their approved screenshots
  (ADR 0125) and the README's copy of the start screen are renewed.
