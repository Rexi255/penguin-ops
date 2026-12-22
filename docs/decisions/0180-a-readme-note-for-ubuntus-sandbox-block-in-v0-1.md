# 0180. A README note for Ubuntu's sandbox block in v0.1

- Status: Accepted
- Date: 2026-12-22
- Supersedes: –

## Context

ADR 0178 left one question open. From Ubuntu 24.04 on, AppArmor restricts the unprivileged user
namespaces that Chromium's sandbox needs, and the setuid fallback cannot work inside an AppImage,
so the PenguinOps AppImage stops at start on a default installation. The game keeps the sandbox on
for every renderer (ADR 0014).

Ubuntu's release notes for 24.04 name the options for an affected program: an AppArmor profile in
the `unconfined` mode with the permission `userns,` (their recommendation), starting it with
`--no-sandbox` (not recommended), or switching the restriction off for the whole system. Chromium's
own documentation (`docs/security/apparmor-userns-restrictions.md`) shows the same kind of profile
with a path pattern. An AppImage cannot install such a profile itself, because it has no install
step with administrator rights; electron-builder installs one only for packages such as `.deb`
(electron-builder issue 8635). For another Electron AppImage its maintainer documents a profile
attached to the path of the AppImage file (gm-vm/openfortivpn-webview issue 37).

## Decision

- v0.1 ships the AppImage unchanged. The README's Linux section explains the block and gives the
  commands that create, load and remove an AppArmor profile for PenguinOps.
- The profile is `unconfined` with `userns,` and is attached to `PenguinOps-*.AppImage` anywhere in
  a home folder, so it survives an update and does not depend on the download folder.
- The README advises against `--no-sandbox` and against switching the restriction off system-wide.
- A `.deb` package stays an idea in the ROADMAP for after v0.1.

## Alternatives considered

- **Starting without the sandbox where it is blocked:** the game would start without help, but it
  would silently give up the protection of ADR 0014.
- **A `.deb` package now:** electron-builder installs the profile with it, which is the most
  comfortable way for players, but a second Linux format needs its own tests, release steps and
  documentation shortly before v0.1.
- **Switching the restriction off with `sysctl` in the README:** one short command, but it removes
  a protection of the whole system for a game.
- **A profile with the exact path of the file:** slightly tighter, but every player would have to
  edit it, and again after every update.

## Consequences

- Players on Ubuntu 24.04 or later need a terminal and administrator rights once before the first
  start.
- Any program in a home folder whose name matches the pattern may use user namespaces as well;
  Chromium's documentation names the same limit for its pattern.
- The commands follow the sources above but have not been run on a real Ubuntu yet: the owner has
  no Linux machine, and CI switches the restriction off (ADR 0036, ADR 0178). CI could prove them
  by loading this profile instead of switching the restriction off before the packaged tests; that
  changes a workflow and is recorded as an open point in STATUS.
