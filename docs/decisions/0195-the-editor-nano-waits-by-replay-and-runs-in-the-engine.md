# 0195. The editor nano waits by replay and runs in the engine

- Status: Accepted
- Date: 2026-12-31
- Supersedes: –

## Context

Chapter 5 teaches a simulated `nano` (ADR 0024). ADR 0149 runs a full-screen program after its command
has ended, which is enough for the pager of `less`: it only reads. An editor writes files while it is
open, and the commands after it in the same input (`nano a; cat a`) must see them. ADR 0149 left open
how the shell waits for that. ADR 0187 later solved waiting for typed lines: the input runs again from
its start with one more entry of what the player typed.

nano is licensed under the GPL, so neither its code nor its help texts may be copied. Debian 13 ships
nano 8.4.

## Decision

- **A save is an entry of the typed input.** `nano` is a command that waits like `read`. The standard
  input of the terminal has `edit` beside `readLine`: it shows the editor and returns what the editor
  asks for, `save` with the whole text or `close`. `TypedInput` has the kind `editor` for it, and
  `ScriptResult.waiting` says whether the command waits for a line or for the editor.
- **The command owns the files, the editor owns the text.** `commands/nano.ts` reads the files and
  writes them with the user's rights. The editor (`editor.ts`) cannot reach the world; it learns from
  the command's reply whether a save worked or whether the player has to confirm the name.
- **The editor is a pure model in the engine**, like the pager: `editor-text.ts` for lines and places,
  `editor.ts` for keys, prompts, undo and search, `editor-view.ts` for the screen in cells. The UI
  keeps its state while the command waits and draws the cells.
- **Keys** have nano's own names, `^X` and `M-U`. Typed characters come through the terminal's text field,
  so that dead keys, AltGr and input methods work. Esc, the F-keys and Shift+Tab stay with the game
  (ADR 0020), Ctrl+V pastes, Ctrl+C copies while text is selected, and the zoom keys stay with the app.
- **Simulated** are moving, typing, cutting, copying and pasting lines, undo and redo, searching in both
  directions, going to a line, line numbers, saving under the same or another name, several files, and
  the options `+LINE,COLUMN` and `-l`. For every other key of nano the game shows a notice in the
  status bar, for every other option its usual notice.
- **`^G` shows a short text of the game** in the player's language in place of nano's own help.
- **Rules** are evaluated when the input ends, so a ticket is solved when nano closes, not at the save.
- **Without the editor**, in reference solutions and checkpoints, `nano` stops with the notice
  `terminal-input-not-simulated`; with its output in a pipe or a file with the new notice
  `screen-output-not-simulated`.

## Alternatives considered

- **A full-screen event like the pager's, whose saves the UI applies to the world:** the commands after
  nano in the same input would already have run with the old files, and the UI would write files.
- **Every key as an entry of the typed input:** the input would run again for every key.
- **An existing editor component such as CodeMirror:** it brings its own keys, scrolling and look, and
  nano's behaviour would have to be forced onto it.

## Consequences

- An input runs again from its start for every save. The entries hold the whole text each time.
- Levels cannot require `nano` in a reference solution yet; M8.2 needs a way to write that down.
- nano's behaviour and messages come from reading its source, a slightly newer version than 8.4. The
  tests are marked `@differential` until a real Debian 13 confirms them (M6.3).
- Debian's syntax colours are missing; they belong to the colours of M6.2c.
