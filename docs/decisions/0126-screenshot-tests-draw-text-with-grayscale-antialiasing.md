# 0126. Screenshot tests draw text with grayscale antialiasing

- Status: Accepted
- Date: 2026-12-04
- Supersedes: –

## Context

The screenshot tests compare every image without any tolerance (ADR 0125). Their approved images
were drawn by the first CI run of the tests. The next CI run, on the same commit's harness with
the same browser, failed on two of 300 images by one or two pixels each: at the edge of a glyph
in the side panel's tabs, one run drew a reddish fringe and the other a neutral grey. That is
subpixel (LCD) text antialiasing, which Chromium uses for some layers and not for others,
depending on how it composites the page at that moment. The choice can change from one run to
the next, so the images were not deterministic, as the UI rules require. The cloud runs had not
shown it, because they ran another build of Chromium.

## Decision

- The "screenshots" project of `apps/styleguide/playwright.config.ts` launches Chromium with
  `--disable-lcd-text`, so that it draws all text with grayscale antialiasing.
- The approved images are drawn again by CI with this setting.
- The tolerance stays zero.

## Alternatives considered

- **A tolerance of a few pixels per image:** it would hide the flaky fringes, but also a real
  change of a few pixels, such as a colour token of a small icon. ADR 0125 rejected it.
- **Retries of failed screenshot tests:** a retry passes only by chance and hides the cause.
- **Waiting longer before the screenshot:** the compositing that decides the antialiasing does
  not depend on a wait that a test can know.

## Consequences

- Text in the approved images is grey at its edges, like on a screen with grayscale
  antialiasing; the game itself still uses the system's antialiasing.
- Changing the setting redraws every approved image once.
- If an image still differs between CI runs, the cause is elsewhere and needs its own fix.
