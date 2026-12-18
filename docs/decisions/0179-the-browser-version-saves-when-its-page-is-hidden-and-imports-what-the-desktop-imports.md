# 0179. The browser version saves when its page is hidden and imports what the desktop imports

- Status: Accepted
- Date: 2026-12-18
- Supersedes: [0168](0168-a-browser-version-on-the-browsers-desktop-published-as-a-claude-ai-artifact.md)
  (only the import limit)

## Context

The code review of 2026-12-17 found two differences between the browser version (ADR 0168) and
the desktop app that the owner asked to fix before v0.1 (ROADMAP M5.9b):

- The desktop app holds its window back until the game is saved (ADR 0106). A web page cannot
  hold its tab open: the browser version saved only through the game's autosaves and when the
  player quit through the menu. Whatever changed after the last autosave (the play time, the
  game time, the time last played) was lost when the tab was closed.
- ADR 0168 limits an imported file to 1 MiB of bytes "like the desktop", but the desktop limits a
  save to 1,048,576 UTF-16 code units (`MAX_SAVE_TEXT_LENGTH`) and reads files of up to three
  times as many bytes. A save with many non-ASCII characters that the desktop exports and
  imports could be refused by the browser version.

## Decision

- The browser desktop calls the game's close handler, which saves the game being played, when
  the page becomes hidden (`visibilitychange` to `hidden`: another tab, a minimised browser, a
  closed tab) and when it is left (`pagehide`, for browsers that skip the first event when a page
  is left). It saves once per hiding: the second event of the same hiding saves nothing, because
  it would only make the slot's backup a copy of its save. After the page is shown again
  (`visibilitychange` to `visible`, or `pageshow` from the browser's cache), the next hiding saves
  again. A failed save is logged, as when quitting.
- An imported file is refused unread if it has more than three times `MAX_IMPORT_LENGTH`
  (1,048,576) bytes, and refused after reading if its text is longer than `MAX_IMPORT_LENGTH`
  UTF-16 code units: the rule of `readStoredFile` on the desktop. A file one version can import,
  the other can too.

## Alternatives considered

- **`beforeunload`:** it fires only when a page is left, not when the tab goes to the background
  and the browser later discards it, and browsers ignore it on mobile systems.
- **Saving at every hiding without the once rule:** both events of one closed tab would save,
  and the slot's backup would hold the same game as its save instead of the one before.
- **Keeping the byte limit and changing the desktop to bytes:** the desktop's limit is shared by
  every save file it reads and writes; the browser version is the one that differed.

## Consequences

- Closing the tab or switching away keeps the play time and the game's last state, as closing
  the desktop window does. Whether the save finishes depends on the storage: `localStorage`
  writes at once; on claude.ai the write goes to the account and may not finish when the tab
  closes, which is the best a page can do.
- Switching tabs writes a save each time, which is as cheap as an autosave.
