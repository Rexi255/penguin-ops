# 0156. CI's Chromium in cloud sessions from Chrome for Testing

- Status: Accepted
- Date: 2026-12-15
- Supersedes: [0155](0155-keep-working-while-ci-runs-and-one-screenshot-round-per-session.md) (only
  the screenshot round per session) and
  [0125](0125-screenshot-tests-of-the-built-renderer-in-playwrights-chromium-with-a-stub-of-the-desktop.md)
  (only the cloud's screenshot images from CI's artifact)

## Context

The approved screenshot images are drawn by Playwright's pinned Chromium in CI (ADR 0125;
Playwright 1.65.1 pins Chrome for Testing 159.0.8154.6, revision 1255). Cloud sessions had only a
preinstalled Chromium 158, which draws a few pixels differently, and their network blocks
Playwright's own download hosts. So every visual change needed a CI run of a temporary pull
request to get its images, about 12 minutes of waiting; ADR 0155 reduced this to one round per
session.

Playwright's Chromium builds are Chrome for Testing builds, and Google publishes the same builds
on `storage.googleapis.com`, which the cloud's network allows. On 2026-12-15 the cloud drew all
317 screenshot tests with the headless shell 159.0.8154.6 from there, and every image matched
CI's approved image pixel for pixel.

## Decision

Agreed with the owner on 2026-12-15 as the fix of ADR 0155's screenshot round:

- `npm run chromium:ci` (`scripts/install-ci-chromium.ts`) reads the headless shell's version and
  revision from the installed `playwright-core/browsers.json`, downloads
  `chrome-headless-shell-linux64.zip` of that version from Chrome for Testing on
  `storage.googleapis.com` and unpacks it into Playwright's browser folder
  (`PLAYWRIGHT_BROWSERS_PATH`, else `~/.cache/ms-playwright`) as
  `chromium_headless_shell-<revision>`, where Playwright looks for it. It does nothing if the
  browser is already there, and supports Linux x64 only, like the screenshot tests.
- Playwright then finds the browser by itself: `npm run screenshots`, `npm run screenshots:update`,
  `npm run styleguide:test`, `npm run playtest` and `npm run brand:rasters` need no
  `STYLEGUIDE_CHROMIUM_PATH` in the cloud any more. The variable stays for machines with another
  installed Chromium.
- The cloud environment's setup script runs `npm run chromium:ci` after `npm ci`, so every new
  session has the browser. A session whose setup ran before this change runs it once by hand.
- Cloud sessions draw and approve new screenshot images themselves with
  `npm run screenshots:update`, show the owner before and after, and push to `main` like any other
  work package. The screenshot round per session of ADR 0155 and the temporary pull requests for
  images are no longer used.
- An update of Playwright pins a new Chromium; `npm run chromium:ci` then installs the new one, and
  the images change as ADR 0125 describes.

## Alternatives considered

- **Keep one screenshot round per session (ADR 0155):** still 12 minutes of waiting per session
  and visual work that reaches `main` late.
- **Allow Playwright's download hosts in the cloud environment:** would need the owner to widen the
  network for hosts that change between Playwright versions; the Chrome for Testing host is
  already allowed.
- **`STYLEGUIDE_CHROMIUM_PATH` pointing at a copy in the scratchpad:** works, but every command
  needs the variable and the scratchpad is cleared between sessions.
- **Accept the images of the cloud's Chromium 158 with a tolerance:** CI would fail, and a
  tolerance hides real changes (ADR 0125).

## Consequences

- A visual change costs about two minutes of local screenshot tests instead of a CI round.
- The cloud environment's setup script downloads about 130 MB more when a container is built
  fresh.
- If Chrome for Testing ever drew differently from Playwright's build, `npm run screenshots`
  would fail on unchanged pages in the cloud; CI stays the judge of the approved images.
