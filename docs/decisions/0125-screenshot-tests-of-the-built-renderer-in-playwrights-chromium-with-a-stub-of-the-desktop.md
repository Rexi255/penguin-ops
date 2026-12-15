# 0125. Screenshot tests of the built renderer in Playwright's Chromium with a stub of the desktop

- Status: Accepted; partly superseded by
  [0155](0155-keep-working-while-ci-runs-and-one-screenshot-round-per-session.md) (the screenshot
  round of each visual change in cloud sessions) and
  [0156](0156-cis-chromium-in-cloud-sessions-from-chrome-for-testing.md) (the cloud's screenshot
  images from CI's artifact)
- Date: 2026-12-03
- Supersedes: [0083](0083-styleguide-page-served-by-its-own-workspace.md) (only the rule that
  apps/styleguide imports no workspace and only serves the styleguide page)

## Context

ROADMAP M3.15 asks for screenshot tests of all main screens and of the styleguide page in both
languages and all four colour schemes (ADR 0111). The UI rules ask for a screenshot test of every
new screen or visible state, and for deterministic screenshots: bundled fonts, a fixed game clock
and no animations. ADR 0112 asks that the effects are covered too.

Constraints:

- The desktop end-to-end tests drive Electron (ADR 0034). Electron does not start in the cloud
  container, and Electron's windows draw text differently on Windows and Linux, so approved
  images drawn on one system would not match the other.
- The renderer reads the desktop only through `window.penguinOps` (ADR 0033); without it,
  `main.tsx` stops at its start.
- The styleguide's browser tests already run in Playwright's own Chromium in the CI job
  "Styleguide (browser tests)" with `npm run styleguide:test` (ADR 0083). A new CI job would need a
  workflow change, which the owner approves first (ADR 0027).
- A pixel comparison is only as stable as the browser that draws the page. Measured in the cloud
  container: Chrome 158 as headless shell and as full browser in headless mode drew 32 of 268 images
  1 to 3 pixels apart, while each of them drew every image the same way in three runs.

## Decision

- **The screenshot tests run against the built renderer in Playwright's Chromium on Linux.**
  `apps/styleguide/vite.renderer.config.ts` builds `apps/ui/index.html` like the renderer part of
  the app's build (same root, entry and React plugin) into `apps/styleguide/out/renderer`, and
  `vite preview` serves it; the tests see the app's bundle and its strict Content Security Policy.
  The Electron end-to-end tests stay without pixel comparison.
- **A typed stub of the desktop.** `apps/styleguide/e2e/screenshots/desktop-stub.ts` implements
  `DesktopApi` from apps/ui with fixed app facts, a settings file and three save slots, forgets
  every write, and "exports" and "imports" without dialogs. Playwright installs it with
  `page.addInitScript` before the page's own scripts. It lives only in the test workspace, so it
  can never be part of the app. For its type, apps/styleguide may import types from apps/ui, like
  apps/desktop (ESLint boundary entry `typeOnly: ["ui"]`); it still imports no code of another
  workspace.
- **Where they live.** The workspace apps/styleguide holds the browser tests of apps/ui: its
  Playwright configuration has the project `styleguide` (the checks of ADR 0083) and the project
  `screenshots` with `e2e/screenshots/game-screens.spec.ts` (the game) and
  `e2e/screenshots/styleguide-page.spec.ts` (the styleguide page on its development server, full
  page). `npm run styleguide:test` runs both, so the existing CI job runs the screenshot tests.
  `npm run screenshots` runs only the screenshot tests, `npm run screenshots:update` writes the
  images of new tests and of tests whose image changed.
- **Approved images** are stored in the repository in one folder,
  `apps/styleguide/screenshots/<scene>-<language>-<scheme>-linux.png` and
  `apps/styleguide/screenshots/styleguide-<scheme>-linux.png`; a test checks that the scene names
  are unique. They are drawn and compared only on Linux: the `screenshots` project exists only
  there, and Linux is where CI runs them.
- **CI draws the approved images.** Another build of Chromium can draw single pixels differently,
  so the images are approved only when Playwright's pinned Chromium in CI (Ubuntu 24.04) drew them.
  When the styleguide job fails, CI keeps `apps/styleguide/screenshots/` and
  `apps/styleguide/test-results/` as the artifact `browser-test-results` for 7 days. A missing
  image is written to its place in `screenshots/` and as `<name>-actual.png` in `test-results/`;
  a changed one only as `<name>-actual.png`, next to `<name>-expected.png` and `<name>-diff.png`.
  New or changed images are copied from the artifact into the repository after the owner saw
  them.
- **No tolerance.** Every pixel must match (`threshold: 0`, `maxDiffPixels: 0`). The same browser
  draws the same page identically every time, and a tolerance would hide exactly what the tests are
  for, such as a colour token that changed slightly.
- **Determinism.**
  - The viewport is 1280 × 800 CSS pixels, the size of a new game window, with
    `deviceScaleFactor` 1; scenes marked small use the smallest window, 960 × 600
    (`apps/desktop/src/main/window.ts`). The font size is 100 %, except in the scenes of the
    largest font size, 200 %.
  - The page's clock is Playwright's fake clock, paused at a fixed real time: "last played", the
    play time and every timer stand still. Toasts stay until a test runs the clock past their time.
    The game clock comes from the saves and the new game's start time (ADR 0104).
  - Locale `en-US` and time zone UTC in the browser; the game's language comes from the settings.
  - The settings turn "reduce motion" on, so nothing moves (ADR 0110); only the effects scene turns
    it off for glow and scanlines (ADR 0112). Playwright also stops animations and hides the text
    caret for each screenshot.
  - Only bundled fonts: every font face of the page is loaded before the first screenshot.
  - Each step uses the keyboard and language-independent class names and waits for the state it
    leads to; a test also fails on any error or warning in the page's console.
- **The matrix.** Every scene is drawn in English and German and in the four colour schemes:
  the start screen; the save slot screen empty and with a Story game, a Sandbox game and a damaged
  slot; the slot menu, the message after an export and the dialogs of import and delete; the new
  game screen with a name and with a problem; the three settings categories; the game screen with a
  new mail's toast, a hint, the promotion card, the solved ticket, the Sandbox toasts, terminal
  output, terminal output with the effects, and a ticket with steps; the inbox; the mail list, an
  open mail and the Mail tab of Sandbox mode; the handbook and a handbook entry; the dossier; the
  pause menu; the settings dialog of the game; in the smallest window the save slots, the
  display settings, terminal output and the ticket with steps; and in the smallest window at the
  largest font size the compact game screen (ADR 0124) with terminal output and with the side
  panel shown by F3, the new game screen and the display settings. That is 37 scenes, 296 images,
  and 4 images of the styleguide page, one per scheme (the page is English only), 300 in all.

## Alternatives considered

- **Screenshots of the Electron app:** Electron does not start in cloud sessions, and its images
  would differ between Windows and Linux; approved images per system would double the work, and
  the owner has no Linux machine to check them.
- **A test page in apps/ui that renders the app with a stub:** the stub would live next to the
  app's code and need an isolation test like the styleguide's, and the tests would not see the
  app's own `index.html` and start path.
- **Hand-written stub without types:** a change of the preload contract would only show as a
  failing screenshot, not as a type error.
- **A new workspace or CI job for the screenshots:** a workflow change for no gain; the styleguide
  job already installs Playwright's Chromium on Linux.
- **The development server instead of a build:** it injects the styles differently and relaxes
  the Content Security Policy; the build is what the app ships.
- **A small tolerance (Playwright's default `threshold` of 0.2):** it would absorb differences
  between Chromium builds, but also hide small colour changes; drawing the approved images with
  CI's Chromium removes the need for it.
- **Approved images for Windows too:** CI would need a second browser job and twice the images,
  which differ only in how the text is drawn; the layout is the same in a plain browser on both
  systems.

## Consequences

- A new screen or visible state needs a scene in `game-screens.spec.ts` and eight new approved
  images; a change of the UI's look changes many images at once, which the owner sees before they
  are committed (ADR 0027). The images take about 25 MB; every approved change adds to the
  repository's history.
- A cloud container whose preinstalled Chromium is another build than Playwright's (Chrome 158 in
  December 2026, while Playwright 1.65.1 pins Chrome 159) cannot draw the approved images itself;
  it can check that its own runs are identical and look at the images, and it takes the approved
  ones from CI's artifact. A change of the look turns the CI job red until its images are
  approved and committed.
- On Windows `npm run styleguide:test` runs only the styleguide's checks, and
  `npm run screenshots` finds no project.
- An update of Playwright brings a new Chromium and may change many images at once; it is a work
  package of its own.
- The screenshot tests found that the side panel, the settings' category list and the toast
  stack did not position their visually hidden texts, which made the page scroll and cut off the
  top bar; a test of the stylesheet now requires every scroll container to be positioned.
