# 0160. End-to-end tests in cloud sessions as an ordinary user

- Status: Accepted
- Date: 2026-12-15
- Supersedes: –

## Context

The desktop end-to-end tests start the app through Electron (ADR 0033, ADR 0034). In cloud
sessions they hung, so they ran only in CI, and every change that touched them cost a CI run of
about 12 minutes to find out whether it worked. M4.3c changes the levels that several of these
tests play.

On 2026-12-15 the cause turned out to be simple: a cloud container runs everything as root, and
Electron (Chromium) refuses to start as root without `--no-sandbox`; its child processes crash and
the test waits for a window until its timeout. Started as an ordinary user under a virtual display
(`xvfb-run`, which the container has), the app opens normally, and all 102 tests of the project
`built` passed in about two minutes, without any change to the app or the tests.

## Decision

- `npm run e2e:cloud -- [playwright arguments]` (`scripts/e2e-cloud.ts`, its commands in
  `scripts/e2e-cloud/plan.ts`) creates the ordinary user `e2e` if it does not exist, builds the
  app as root with `npm run build`, and runs `playwright test --project built` in `apps/desktop`
  as that user under `xvfb-run --auto-servernum`, with Playwright's output in a new folder below
  the system's temporary folder that the user can write. Further arguments, such as a spec file,
  go to Playwright.
- It runs only on Linux as root and says so otherwise; every other machine keeps `npm run e2e`.
- The app is not started with `--no-sandbox`: running as an ordinary user is enough, so the tests
  keep Chromium's sandbox like a player's machine.
- Cloud sessions run the end-to-end tests that a change touches before they push, like the unit
  tests. CI still runs all of them, also against the packaged app, on Linux and Windows.

## Alternatives considered

- **Start Electron with `--no-sandbox` when the tests run as root:** the child processes still
  crashed in a first try, and the tests would no longer run with the sandbox that players have.
- **Keep the end-to-end tests in CI only:** every change to them or to the content they play costs
  a CI run of about 12 minutes, and a mistake turns `main` red.
- **Run the cloud session itself as an ordinary user:** not something the project controls.

## Consequences

- End-to-end tests give feedback in the cloud in seconds to minutes instead of a CI run.
- The packaged app (`npm run e2e:packaged`) is still tested only in CI, because packaging needs
  tools of the CI machines.
- The script creates a user account in the container; containers are thrown away after the
  session.
