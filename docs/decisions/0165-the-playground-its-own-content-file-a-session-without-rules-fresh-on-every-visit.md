# 0165. The playground: its own content file, a session without rules, fresh on every visit

- Status: Accepted
- Date: 2026-12-16
- Supersedes: –

## Context

ADR 0017 gives Sandbox mode a playground: no tickets, the company world to explore freely; in
Story mode it opens after chapter 0, so that the player can try the options of the explanations
safely. ADR 0121 left its rule in `modeRules` for ROADMAP M4.8. M4.8 is split: M4.8a (this
record) is the playground's content, its session and its mode rule; M4.8b its entry in the
inbox and a game screen without ticket, XP or save.

Open questions were: where the playground's data lives, how a session without a ticket runs
without copying the level session, and whether the playground keeps its files between visits.
The owner decided that it **starts fresh on every visit**.

## Decision

- **Its own content file.** `content/playground.yaml` (format 1) names the base world (default
  `office`) and the start (`host`, `cwd`, `files`) with the same fields as a level's `start`.
  Its start files are **always literal**: the playground has no catalogs, so `{ text: <key> }` is
  refused. The file is required; `sortContentFiles` reports it when missing, and `loadContent`
  checks its world, start host and the owners and groups of its start files like a level's and
  returns it as `Content.playground`. A generated `content/schemas/playground.schema.json` serves
  editors.
- **Its texts in the UI catalogs.** The title and the intro are `playground.title` and
  `playground.intro` (`playgroundTextKey`); the English UI catalog must have both and nothing
  else in the group, and the completeness checks of the UI catalogs carry this over to German.
  The group is one of the `CONTENT_TEXT_GROUPS`.
- **Content.** The playground is the player's workstation `it-pc03` of the office world. In
  `~/practice/` it offers material for every command of chapters 0 to 2: logs for `less`,
  `head`, `tail` and `wc`, a list, scans and reports for `*`, `?` and `[...]`, a hidden file,
  nested and empty folders and a file name with spaces. The intro says that Kai set it up and
  that nothing counts or breaks there.
- **A session without rules.** The level session's shell part becomes a shared core:
  `ShellState` (world, shell, commands used), `startShell` (build the world and log in, as
  `startLevel` did) and `runShellInput` (history, parse, run or reject, record the commands
  used). `runInput` is this core plus the rules. The playground's `startPlayground` and
  `runPlaygroundInput` use the core only: they evaluate nothing and give no game events, so the
  playground is never solved and gives no XP, no extra goals, no tips and no hint (`hint` shows
  its text but asks for nothing). `levelPrompt`, `completeInput` and `interruptLevelInput` take
  any `ShellState`, so the terminal can serve both kinds of session.
- **Fresh on every visit.** Nothing of a visit is kept: no save field, no reset button. Each
  visit builds the world from `content/playground.yaml` again.
- **Mode rule.** `modeRules` gains `playground`: `from-start` in Sandbox mode,
  `after-first-chapter` in Story mode. `isPlaygroundOpen(chapters, mode, solved)` answers it;
  content without chapters opens it from the start.

## Alternatives considered

- **The playground as a level with a goal that never holds:** reuses everything, but it is a
  placeholder that pretends to be a ticket, and every place that counts levels would have to
  skip it.
- **A folder `content/playground/` with its own catalogs for prose files:** allows notes and
  mails in the playground, but needs a further catalog kind with its own checks for two texts;
  the UI catalogs already check title-and-text groups.
- **Keeping the files between visits:** lets the player continue an experiment, but needs a
  save field, a save format version, a migration and a reset button; a fresh start also makes
  breaking things harmless.

## Consequences

- M4.8b builds on `startPlayground` and `runPlaygroundInput`: the terminal model, today tied to
  `LevelSession`, must accept a playground session, and the screen shows the intro instead of a
  ticket and keeps no save.
- Commands run in the playground are not recorded for achievements (ADR 0119), because the
  game keeps nothing of a visit; M4.8b may revisit this.
- Every content fixture of the tests needs a playground file and the two UI texts.
- Prose in the playground needs a new decision and catalogs.
