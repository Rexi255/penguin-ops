# 0115. Mail as level data with a trigger, delivered by the game and kept with its read state in save format 2

- Status: Accepted; partly superseded by
  [0184](0184-mails-and-achievements-carry-the-time-of-the-working-day.md) (the time stamps)
- Date: 2026-12-01
- Supersedes: –

## Context

ADR 0020 gives the workplace a Mail tab, and ADR 0017 shows mails in Story mode. ADR 0096 left
the tab with an empty state until ROADMAP M3.11. M3.11 is split into three packages: M3.11a
(mail format and mail panel), M3.11b (toasts for new mail) and M3.11c (handbook panel). M3.11a
needs answers to four questions: where a mail is written, when it arrives, what a save keeps of
it, and how the panel shows it.

The characters of the story are still open (`docs/STORY.md`). The owner decided that a fixed
sender per mail is enough for now; a list of characters in the world can come later. The level
schema rule in `.claude/rules/content.md` asked for a new format version for every schema
change; the owner decided that a purely additive, optional field keeps format version 1.

## Decision

- **Mails belong to levels.** `level.yaml` gets the optional list `mails` of `{ id, on }`: a
  stable kebab-case ID, unique in the level, and the trigger `opened` (the player opens the
  ticket for the first time) or `solved` (the player solves it). The default is no mails.
- **Texts in the catalogs.** Each mail has the texts `mails.<id>.from`, `.subject` and `.body`
  in the level's catalogs. The sender is a translated text (a name, perhaps with a role), so a
  mail has a fixed sender without a list of characters. Sender and subject are one paragraph;
  the body is formatted like a ticket text. `mails` is a reserved key of the catalogs. English
  and German need the texts of every mail and no others; further languages fall back to English
  text by text (ADR 0074). The content loader checks ICU and markup of all three.
- **Level format 1 stays.** `mails` is an optional field with a default, so every existing
  level stays valid and nothing needs migrating. A field that changes or removes the meaning of
  existing data still needs a new version and a migration. `.claude/rules/content.md` says so.
- **The game delivers mails.** `deliverMails` (gameplay) goes through the opened tickets in the
  order opened and adds, for each, the `opened` mails and, if it is solved, the `solved` mails,
  each in the order of the level file, that are not delivered yet. A new mail arrives unread at
  the current game time. The game screen calls it after every change of the progress; when no
  mail is new it returns the same list, so nothing renders or saves twice.
- **Save format 2.** A save keeps `mails`: `{ level, mail, received, read }` in the order
  delivered, each mail once, only from opened tickets and never after the game time. The
  migration from version 1 adds an empty list; `packages/gameplay/save-fixtures/v2.json` is the
  stored example. `fitSaveToContent` drops the mails of dropped tickets and mails their level no
  longer has, and delivers the mails a save lacks for its opened and solved tickets at the save's
  game time, so a save of version 1 gets the mails of its tickets when it resumes.
- **Mail panel.** The Mail tab shows the mails newest first. A row shows the mail icon in the
  mail cable's violet, the sender, the weekday and time it arrived (UTC like the game's hosts,
  in the player's language), the subject, and for an unread mail the word "Unread" with the
  subject in bold, so neither colour nor weight alone carries the state. A row opens its mail
  below a button back to the list; the subject is the heading and gets the focus, and the
  button back gives the focus to the mail's row. Opening a mail marks it read. The game screen
  keeps which mail is open, so it stays open while the player looks at another tab.
- **Unread count on the tab.** While mails are unread, the mail tab shows their number on a
  strip of violet mail tape in tape ink; the number is hidden from screen readers, and the tab's
  name carries the whole phrase ("Mail 2 unread mails").
- **Two prototype mails** show the format: a welcome mail when `first-steps` is opened and a
  thank-you when `printer-floor2` is solved. Like the other prototype texts, the story workshop
  (M4) replaces them.

## Alternatives considered

- **Mails in a file of their own per chapter:** keeps levels smaller, but a mail is almost
  always about a ticket, and its trigger names the ticket anyway. A chapter-wide mail can still
  get its own file when a story moment needs one.
- **A list of characters in the world, referenced by ID:** the right model once the story has
  characters, but they are not decided yet. A translated sender text now can become a character
  reference later with a new format version.
- **Deriving delivered mails from the tickets instead of saving them:** the read state has to be
  saved anyway, and the time a mail arrived and the order of delivery cannot be derived.
- **Delivering mails only through game events:** would miss mails of tickets solved before an
  update added them and of saves of version 1. Delivering whatever is due after every change and
  when a save resumes covers both with one function.
- **Level format 2 for the new field:** a migration that changes nothing in five levels and a
  loader that rejects version 1, with no gain for players or authors.

## Consequences

- Authors add a mail with two lines in `level.yaml` and its texts in every catalog;
  `docs/LEVEL-AUTHORING.md` describes both.
- Toasts for new mail (M3.11b) can compare the mails before and after `deliverMails`.
- A mail arrives with the game time of the change that delivered it; the terminal moves the game
  time on with the same input, so a mail of a solved ticket may carry the time just before the
  solving input. This is invisible in practice.
- Every save written from now on is version 2; an older game cannot read it.
- Tab from the mail tab now goes through the panel and its rows before the terminal.
