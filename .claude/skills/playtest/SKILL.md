---
name: playtest
description: Play-tests PenguinOps levels as a player on the developer bench in both languages with npm run playtest, reads the transcripts and screenshots and reports the findings in German without changing anything. Use when the user types /playtest or asks to play-test a level, ticket or chapter.
---

# Play test

Play one or more levels the way a player would, in German and English, and report what does not
work for a player. The runner and its play file are described in
[ADR 0128](../../../docs/decisions/0128-play-tests-on-the-developer-bench.md); the developer bench
it drives in [ADR 0127](../../../docs/decisions/0127-developer-bench-of-the-hidden-developer-mode.md).
Talk to the user in German; play files and anything written into the repository are English.
This skill changes no file of the repository.

## 1. Clarify

- Which levels: the IDs from the arguments, a chapter from `content/chapters.yaml`, or ask.
- The focus if the user names one (a new level, changed hints, the German texts, the layout);
  otherwise check everything in step 5.

## 2. Read the level as its author and as its player

- Read `level.yaml`, `en.yaml` and `de.yaml` of each level, the level's chapter and the chapters
  before it in `docs/CURRICULUM.md`, the tone and glossary in `docs/STORY.md`, and hints and
  rewards in [ADR 0018](../../../docs/decisions/0018-hints-xp-and-achievements.md).
- Note what a player knows at this point: the commands of this and the earlier chapters.

## 3. Write the play files

Write them into the scratchpad, never into the repository. Format (all fields but `level` and
`actions` are optional):

```json
{
  "level": "project-folders",
  "step": "notes",
  "languages": ["en", "de"],
  "player": "alice",
  "colorScheme": "default",
  "actions": [
    "ls",
    "mkdir relaunch",
    { "hint": true },
    { "type": "cd pro" },
    { "press": "Tab" },
    { "press": "Enter" },
    { "solution": 1 },
    { "restart": true }
  ]
}
```

A string is an input line (typed and entered); `type` types without Enter; `press` presses one of
Tab, Enter, Backspace, Delete, the arrow keys, Home, End, Control+C, Control+L, Control+A,
Control+E, y or n; `hint` shows the next hint; `solution` auto-plays a reference solution;
`restart` starts the ticket again at the chosen step. `player` is `alice` or `max-2`; the colour
schemes are `default`, `retro-crt`, `solarized` and `high-contrast`.

For each level, write at least:

- **The player's way:** plan it from the ticket text and the hints alone, not from the reference
  solutions. Start by looking around (`ls`, `pwd`, `cat`), make the mistakes a beginner makes here
  (a typo, the wrong folder, a missing option, a command from a later chapter), ask for the three
  hints one after the other, use Tab completion once, then solve the ticket the way the text
  suggests. Add input after solving if the level has extra goals.
- **The reference solutions:** one file that restarts between `{ "solution": n }` for each `n`,
  and for a level with steps one that starts at each later step.

## 4. Run

```bash
npm run playtest -- <play-file.json>
```

- In a cloud session, set `STYLEGUIDE_CHROMIUM_PATH` to the preinstalled Chromium first
  (`ls -d /opt/pw-browsers/chromium-*/chrome-linux64/chrome`); on other machines run
  `npx playwright install chromium` once.
- The output goes to `playtest-results/<play file name>/` (`--out <folder>` for another one): per
  language `transcript-<language>.md` and a screenshot after the start and after every action.
- A play file the runner rejects says what is wrong; fix the play file, not the runner.

## 5. Check

Read both transcripts completely, and look at the screenshots of the start, every mistake, every
hint, the solved ticket and anything the transcript makes you doubt, in both languages.

- **Understandable:** the ticket text alone says what to do; it needs only commands this or an
  earlier chapter taught; nothing is ambiguous.
- **Hints:** three, from a nudge to the concept to almost the command (ADR 0018); each helps after
  the mistake before it; none gives away more than its level.
- **Tips:** each typical mistake you made gets a helpful tip, at the right moment; the player's
  way without mistakes gets none.
- **Rules:** every sensible way solves the ticket, half-done work does not; the rules check the
  result, not the command typed; the steps complete in a sensible order; extra goals are reachable.
- **Simulation:** output and error messages look like Debian 13; a notice for something the game
  does not simulate makes sense where it appears. Doubtful details go into the report as
  questions, not as facts.
- **Texts:** German and English say the same; the tone and terms follow `docs/STORY.md`; the
  simulated world stays English in German; no typos; the explanation after solving teaches the
  concept.
- **Layout:** nothing is cut off, overlaps or scrolls where it should not.
- **Errors:** the transcript lists no page errors.

The bench shows the ticket, the terminal and the rules. Mail, the inbox, the career, toasts and
the game modes are outside the play test (ADR 0128); say so if the level depends on them.

## 6. Report (German, terse)

- Per level one line: plays well, or the most important problem.
- Then the findings, most important first, each with its kind (**Fehler**, **Verbesserung**,
  **Kleinigkeit**), the language, the transcript step and the screenshot path, and a proposed fix.
- Show the user the screenshots of the important findings with `SendUserFile`.
- Do not fix anything here. The user decides which findings become a work package; ideas the user
  wants to keep go into the "Ideas" section of `docs/ROADMAP.md` in the next work package.
