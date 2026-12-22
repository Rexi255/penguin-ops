# 0183. CI is paused for now

- Status: Accepted
- Date: 2026-12-22
- Supersedes: the triggers of [0036](0036-continuous-integration.md), for now

## Context

A CI run on every push takes about ten minutes, and checking its result before the next push costs
time in every session. The owner decided to stop the runs for now and to work and test only
locally, so that the game grows faster.

## Decision

- The CI workflow is disabled on GitHub (`gh workflow disable ci.yml`), so pushes start no run. Its
  file stays as it is.
- `npm run check` before a commit, on the owner's Windows machine, is the quality gate.
- The release workflow (ADR 0170) stays as it is and runs the same checks on a version tag.

## Alternatives considered

- **Changing the triggers in `ci.yml` to runs by hand:** visible in the repository, but pushing a
  workflow file needs the `workflow` scope, which the GitHub login on the owner's machine lacks.
- **Only the fast Linux job:** still a run to look after for every push.

## Consequences

- Nothing tests Linux, the installer or the approved screenshots while CI is paused.
  Enable it before the tag of M5.7.
- `gh workflow enable ci.yml` ends the pause.
