# 0168. A browser version on the browser's desktop, published as a claude.ai artifact

- Status: Accepted; partly superseded by
  [0179](0179-the-browser-version-saves-when-its-page-is-hidden-and-imports-what-the-desktop-imports.md)
  (the import limit)
- Date: 2026-12-16
- Supersedes: –

## Context

The owner wants to play on computers where neither Node.js nor an unsigned `.exe` may run, so
neither `npm run dev` nor the installer from CI works there. ADR 0006 keeps engine, content,
gameplay and UI in the renderer so that the same code runs in a plain browser; the screenshot
tests already run the built renderer in Chromium with a stub of the desktop (ADR 0125). What a
browser lacks is a real implementation of the preload contract (`DesktopApi`, ADR 0033): files for
the save slots and the settings, file dialogs for export and import, and the window's fullscreen.
The owner asked for the browser version as a link on claude.ai, where a page runs in a sandboxed
frame: it may not download by itself, `localStorage` may be missing or cleared, and the platform
offers a private document store per viewer (`db` with `user`) and offered downloads
(`downloads`).

## Decision

- **One start for both.** `apps/ui/src/start-app.tsx` holds what `main.tsx` did; it takes the
  desktop as an argument. The desktop app's `main.tsx` starts it on the preload's API, the
  browser version's `src/web/main.tsx` on the browser's desktop. A test keeps every file outside
  `src/web/` from importing it, so the desktop app's bundle never contains it.
- **The browser's desktop.** `src/web/browser-desktop.ts` implements `DesktopApi` on a `TextStore`
  with the desktop's rules: the keys `slot-<n>`, `slot-<n>-backup` and `settings`, a save that
  keeps the one it replaces as the slot's backup, a restore that keeps the backup, a deletion
  that removes the save first. An export offers the save as a file to download, an import reads a
  `.json` file the player chooses (at most 1 MiB, like the desktop), the display uses the
  browser's fullscreen, which a browser grants only after a click or key; a refusal tells the
  settings that the game stays in the window. A page cannot close its tab, so quitting saves and
  starts the page again, which shows the start screen. The browser version is never in developer
  mode.
- **Where the files are kept**, chosen once when the page starts (`src/web/web-host.ts`): inside
  a claude.ai artifact whose `db` and `user` answer within 10 seconds, the player's private
  documents `data/users/<id>/<key>` with the body `{ text }`, behind a cache that reads each key
  once and writes each key one write at a time, coalescing a burst of autosaves; downloads go
  through the artifact's `downloads` when it has them. In any other browser `localStorage`
  under the prefix `penguin-ops:`, and a download link. A browser that blocks its storage keeps
  the files in memory, which the console says.
- **No checked types from the platform.** `src/web/claude-host.ts` checks what `window.claude`
  hands over at run time before it uses it; the platform's types are not part of the repository.
- **The build.** A workspace `apps/web` holds the page (`index.html`, which starts
  `apps/ui/src/web/main.tsx`) and its Vite build: `npm run build:web` writes a static page with
  relative paths to `apps/web/out/`, with the version of the desktop app's package. The page sets
  no Content Security Policy of its own, because the page it is served in sets one, and it loads
  nothing but its own bundle.
- **Publishing** is a manual step for now: the build's files are published as a private claude.ai
  artifact of the owner that declares `db`, `user`, `downloads` and `ui` (without the platform's
  row of Share and Comment over the game).

## Alternatives considered

- **Only `localStorage`:** simplest and works in any browser, but in a claude.ai artifact it may
  be missing or cleared, and saves must last.
- **A single HTML file with everything inlined:** opens from a local file without a server, but
  module scripts and the fonts as data URIs make a file of several megabytes that is slow to
  review, and the owner cannot run files from disk on those computers either.
- **A signed installer:** solves Windows SmartScreen, but costs a certificate, needs an identity
  check, belongs to the release (M5), and does not help where policies block every unknown
  program.
- **A web host such as GitHub Pages:** public and needs no claude.ai account, but makes the
  unfinished game public before v0.1; the owner asked for a link on claude.ai.

## Consequences

- The owner can play in any current browser, and on claude.ai keep saves across devices where
  they are signed in.
- Saves of the browser version and of the desktop app are separate; export and import move one.
- The browser may keep keys for itself that the game uses (F11, Ctrl+L in some browsers); the
  game's own keys are F1 to F3 and Esc.
- CI does not build or test the browser version yet; a CI job that builds it and plays a ticket
  in Chromium needs a change of the workflow (ROADMAP ideas). Until then the build was checked by
  hand in Playwright's Chromium.
