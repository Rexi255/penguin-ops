# 0119. Achievements in content/progression.yaml, unlocked and kept in save format 3, with toasts and a Dossier tab

- Status: Accepted; partly superseded by
  [0184](0184-mails-and-achievements-carry-the-time-of-the-working-day.md) (the time stamps)
- Date: 2026-12-03
- Supersedes: –

## Context

ADR 0018 rewards curiosity with achievements, such as "used a command for the first time" or
"Sudo Ergo Sum" for the first `sudo`. ROADMAP M3.12b builds their framework after the ranks and
XP of M3.12a (ADR 0118). Open were: how an achievement is written and what can unlock it, what a
save keeps, how the player learns about a new one, and where the player sees them all.

The owner chose two kinds of condition for now: counters (tickets solved, extra goals reached,
chapters completed, XP) and a specific command used. Conditions written as level rules ("found
the hidden note") and "used ten different commands" are left for later. The owner chose a tab of
its own for the overview, a personnel file with rank, XP and achievements.

## Decision

- **Achievements in `content/progression.yaml`.** The optional list `achievements` (default:
  none) holds `{ id, when }`: a stable kebab-case ID and exactly one condition:
  `tickets_solved`, `extra_goals_reached`, `chapters_completed` or `xp` with a whole number from
  1, or `command_used` with a command name. The list's order is the order of the Dossier. The
  progression format stays version 1 because the field is optional (ADR 0115).
- **Checks.** The schema reports a condition that is missing, doubled, unknown or not a positive
  whole number, and an ID given twice. The loader reports a `command_used` command without a
  handbook entry: the handbook's content test runs every entry in the engine, so the command
  exists, and the player can read about it.
- **Texts in the UI catalogs.** Each achievement has `achievements.<id>.title` and
  `.description`, one paragraph each. The loader checks them like the chapter titles and rank
  names, with one function for all three groups: every achievement has both texts in English,
  and every text in the group belongs to an achievement and is a title or a description.
- **Commands used.** The level session records every command that the shell found and ran, in
  any part of an input and whatever its exit status, in `commandsUsed` (a command bash cannot
  find does not count). It wraps the command lookup that it passes to the engine, so the engine
  does not change. The replay of a checkpoint does not count. The game screen gathers the
  commands of all tickets.
- **Unlocking.** `gameStats` measures a game (solved tickets, extra goals the content still has,
  completed chapters, XP, commands used); `unlockAchievements` unlocks every achievement whose
  condition holds and that is not unlocked yet, at the game time, in content order. An unlocked
  achievement stays unlocked, also if its condition no longer holds after a content update.
- **Save format 3.** A save keeps `commandsUsed` (each once, no slash or white space) and
  `achievements` (`{ id, unlocked }`, each once, never before the game's start or after its game
  time). The migration from version 2 adds two empty lists; `save-fixtures/v3.json` is the stored
  example. `fitSaveToContent` drops achievements the content no longer has and unlocks those the
  save meets at its game time, so a save of version 2 gets the achievements its tickets earned;
  those for a command follow once the player runs it again. A new command or a new achievement
  asks for an autosave.
- **Toasts.** The mail toasts of ADR 0116 become the game's toasts: a toast is a mail or an
  achievement. An achievement prints out on the yellow tape of the XP with "Achievement", its
  title and its description. Clicking it opens the Dossier tab with the focus on the heading
  "Achievements". It plays the rising figure of an extra goal, unless the same change already
  played a ticket sound. Achievements a resumed save already holds get no toast. The stack keeps
  showing at most three toasts.
- **Dossier tab.** A fourth side panel tab, "Dossier" ("Akte" in German), with the person icon:
  the rank on white tape, the XP and the solved tickets, then the heading "Achievements", how
  many of how many are unlocked, and every achievement with its title, description and state in
  words: "Unlocked" with the game's weekday and time, in the colour of success with the solved
  icon, or "Not yet" with the lock. The owner chose the name "Personalakte"; the shorter "Akte"
  and "Dossier" keep four tabs in one row. Its cable run is the yellow of the XP tape, because the
  dossier holds the player's progress, not a kind of work. To fit four tabs in one row, a tab's
  horizontal padding is a quarter cell instead of half a cell.
- **Prototype content.** Five achievements: first ticket solved, `cat` used ("Not a pet"), two
  extra goals, a chapter completed, 500 XP ("Half a kilo of XP", German "Ein Pfund XP"). M4.6
  writes the real ones.

## Alternatives considered

- **Level rules as conditions:** they would need the world and the output of a ticket, so an
  achievement would belong to a level; extra goals already cover that. They can come later as a
  new condition.
- **"N different commands":** asked for by ADR 0018, but not chosen now; `commandsUsed` already
  holds what it needs.
- **A game event per command:** every test that checks the events of an input would have to
  list the commands; the session's list reaches the game screen with the terminal's state.
- **Deriving achievements instead of saving them:** commands are not derivable from tickets, the
  time of unlocking is shown, and a content update must not take an achievement away.
- **"Personalakte" as the tab's label:** does not fit four tabs in one row of the side panel.
- **An overview in the pause menu:** further away from the game; the owner chose a tab.

## Consequences

- Authors add an achievement with two lines in `content/progression.yaml` and two texts in each
  UI catalog; `docs/LEVEL-AUTHORING.md` describes both.
- On the first solved ticket, several achievements may unlock at once, and their toasts can push
  a mail's toast out of the stack; the mail stays in the Mail tab with its unread count.
- New conditions extend `AchievementCondition` and `conditionHolds` without a save change, as
  long as `GameStats` can measure them.
