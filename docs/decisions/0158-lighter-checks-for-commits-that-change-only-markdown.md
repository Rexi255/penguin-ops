# 0158. Lighter checks for commits that change only Markdown

- Status: Accepted
- Date: 2026-12-15
- Supersedes: [0155](0155-keep-working-while-ci-runs-and-one-screenshot-round-per-session.md) (only
  the full check before commits that change only Markdown)

## Context

`CLAUDE.md` asks for the full `npm run check` before every commit (ADR 0155: once per commit).
It takes two to three minutes. On 2026-12-15 it ran for a commit that changed only Markdown files
(the ticket plan of chapter 0), although no step of the check reads those files: Prettier skips
`*.md`, type check, lint and license check do not look at them, and no test reads them except
the test of the pinned impeccable skill, which reads `.claude/skills/impeccable/SKILL.md` and
checks that `NOTICE.md` exists. The result was known before the check ran. Claude named this as
friction in the workflow (ADR 0155), and the owner agreed to the fix.

## Decision

- A commit that changes only Markdown files (`*.md`) outside `.claude/skills/impeccable/` needs
  `npm run format:check` and `npm run check:docs-duty` before it is committed, not the full
  `npm run check`.
- Every other commit needs the full `npm run check`, also when it mixes Markdown with anything
  else, and also when it changes the impeccable skill's Markdown.
- CI still runs every check for every push, so a mistake in this rule shows on the next run.
- `CLAUDE.md` (Working rules, Git) states the exception.

## Alternatives considered

- **Keep the full check for every commit:** safe, but costs two to three minutes for checks
  whose result is known.
- **No check at all for Markdown:** the documentation duty check would only run in CI, and a
  missing `docs/STATUS.md` change would turn `main` red.
- **Decide per commit by judgement:** a fixed rule is easier to follow and to review.

## Consequences

- Documentation commits take seconds to check.
- A future test that reads a Markdown file outside the impeccable skill must update this rule.
