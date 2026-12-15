# 0150. A workstation clock from the chapter's working day

- Status: Accepted
- Date: 2026-12-15
- Supersedes: –

## Context

ROADMAP M4.D7 asks for atmosphere: some depth, the time of day in the top bar
(`Mon 09:14 · it-pc03`) with a ground that warms from morning to evening, and the penguin as a
companion with hints. The owner split it into D7a (the clock and the warming ground), D7b (depth)
and D7c (the penguin) and chose to start with D7a.

The shell's game clock (ADR 0104) moves one second per input, so a clock that followed it would
stand still. The owner chose to derive the time of day from the progress instead.

## Decision

- **Every chapter is one working day.** `workdayClock(chapterIndex, progress)` in the gameplay
  package gives the weekday, the time and a step of daylight: the day starts at 08:30 with no
  ticket solved and ends at 17:30 when all are solved; the tickets between move the clock in
  equal parts, cut to whole minutes. Chapter 0 is a Monday, the days run from Monday to Friday and
  start again. A chapter without tickets stays at 08:30. Nothing of it is saved, and the shell's
  game clock is unchanged.
- **The clock in the top bar** (`apps/ui/src/career/desk-clock.tsx`) shows the open ticket's
  chapter as `Mon 09:14 · itdesk`: the weekday, the time in a `time` element and the host of the
  ticket's terminal, in muted text with figures of equal width, before the career. The clock and
  the host belong to the simulated world, so they are English in every language; a visually
  hidden UI text (`desk-clock.label`) names the clock for screen readers. The compact layout hides
  it, to keep its top bar short.
- **The ground warms in five steps** (`daylight` 0 to 4): the top bar and the footer lie on a new
  colour token `--color-surface-ground-evening` per colour scheme, the page ground warmed by lamp
  light, which a layer of the page ground covers with an opacity of 1, 0.75, 0.5, 0.25 and 0. The
  layer's opacity changes over a reward moment; "reduce motion" shows the change at once. The
  evening tone is a surface of the contrast pairs, so all text and controls of the top bar and the
  footer keep WCAG AA on it, and so does every step between.

## Alternatives considered

- **A fixed jump of the game clock per solved ticket:** needs a new field in the save and a rule
  for the end of the day.
- **The play time as the clock:** it depends on how long someone plays, not on what they did.
- **`color-mix` for the steps:** the stylesheet rule allows colours only as tokens, and the steps
  would need four tokens per scheme; the covering layer needs one.

## Consequences

- The approved screenshots of the game screen change: the clock in the top bar, and the warm
  ground after a solved chapter.
- The host shows `itdesk` until M4.3 renames it `it-pc03`.
- D7b and D7c follow as their own packages.
