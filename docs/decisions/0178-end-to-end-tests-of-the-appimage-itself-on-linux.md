# 0178. End-to-end tests of the AppImage itself on Linux

- Status: Accepted
- Date: 2026-12-18
- Supersedes: [0034](0034-packaging-with-electron-builder.md) (only the app that the packaged tests
  start on Linux)

## Context

ADR 0034 runs the end-to-end tests of the packaged app (`npm run e2e:packaged`) against the
unpacked app that `npm run package` leaves in `release/win-unpacked` or `release/linux-unpacked`.
On Windows that is the app the installer installs. On Linux players download the AppImage, which
mounts itself with FUSE and starts the same files from the mount; CI built it but never started
it. ROADMAP M5 asks that "the AppImage runs on Linux", and the owner has no Linux machine
(STATUS), so only CI can show it.

Starting the AppImage in a cloud container showed two things. Its runtime needs FUSE 2
(`libfuse2t64` on Ubuntu 24.04), which the README already asks players to install; and in a
container without FUSE the runtime's own switch `APPIMAGE_EXTRACT_AND_RUN=1` unpacks it into a
temporary folder and starts it from there. Playwright starts and drives the app through the
AppImage like the unpacked app: the switches it passes reach Electron unchanged.

The search for how other Electron AppImages run on Ubuntu found a known problem
(electron-builder issues 8440 and 8635, the AppImage documentation on Electron sandboxing): from
Ubuntu 24.04 on, AppArmor blocks the unprivileged user namespaces of Chromium's sandbox by
default, and the fallback, the setuid helper `chrome-sandbox`, cannot be setuid inside an
AppImage. Electron AppImages with the sandbox therefore stop at start on a default Ubuntu 24.04
or later. CI allows the namespaces (ADR 0036), so it cannot see this.

## Decision

- On Linux the project `packaged` starts the AppImage `release/PenguinOps-<version>.AppImage`
  itself, named by `appImageFileName` in `electron-builder.config.ts` from the product name and
  version of `apps/desktop/package.json`. On Windows it still starts `release/win-unpacked`.
- The Linux jobs of CI and of the release workflow install `libfuse2t64` and `fuse3` before
  `npm run e2e:packaged`, so the AppImage mounts itself with FUSE as on a player's computer.
- Where FUSE is missing, such as a cloud container, `APPIMAGE_EXTRACT_AND_RUN=1` in the
  environment lets the same tests run; the tests pass the environment on to the app.
- CI keeps allowing the namespaces (ADR 0036). How the AppImage should behave on a default
  Ubuntu 24.04 or later (a note in the README, an AppArmor profile, starting without the
  sandbox there, or a further package format) is the owner's decision and stays open (STATUS).

## Alternatives considered

- **A third Playwright project for the AppImage next to the unpacked app:** it would run the
  same tests a second time on the same files; the AppImage covers the unpacked app inside it.
- **A smoke test that only starts the AppImage and checks its window:** less than the full
  suite at the same cost of building it, and it would leave the unpacked app as the one really
  tested.
- **`APPIMAGE_EXTRACT_AND_RUN=1` in CI too:** no FUSE package needed, but players start the
  AppImage through FUSE, and the extraction takes seconds at every start.
- **Testing with Ubuntu's default restriction on:** the tests would fail at the first start,
  until the open decision above is made.

## Consequences

- CI shows that the AppImage players download starts and plays on Linux with the namespaces
  allowed, as on Debian, Fedora, Ubuntu up to 22.04 and an Ubuntu 24.04 where they are allowed.
- A local Linux run of `npm run e2e:packaged` needs FUSE 2 or `APPIMAGE_EXTRACT_AND_RUN=1`, and
  the AppImage of the current version in `release/`.
- The start on a default Ubuntu 24.04 or later is still open; until it is decided, v0.1 does
  not start there without help.
