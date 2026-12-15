# 0149. Full-screen programs and the pager less

- Status: Accepted
- Date: 2026-12-15
- Supersedes: –

## Context

ADR 0007 plans one engine mechanism for full-screen programs (`less`, `man`, `top`, `nano`,
later `vim`): a program that takes over the terminal area and receives key input until it exits.
ROADMAP M4.2 asks for this mechanism and for `less`, which chapter 1 "What others left behind"
teaches (`docs/CURRICULUM.md`). The engine runs an input synchronously and reports what the
terminal shows as events; the UI's terminal model (ADR 0095) draws them. Debian 13 ships less 668.

## Decision

- **A shell event starts a program.** `CommandTerminal` gains `runFullScreen(program)`, and the
  shell reports a `full-screen` event at that point of the output. A program is a closed union;
  its first member is `{ kind: "pager", files }`. Only the terminal has it: into a pipe or a file a
  command writes plain output instead.
- **The input runs to its end at once.** Commands after the program (`less a; echo b`) have
  already run; the terminal model shows the events up to the program, keeps the rest and shows
  it when the player quits, which may start the next program. Full-screen programs that change
  the world (`nano`) will need the shell to wait; that is decided when they come.
- **The program's model is pure and lives in the engine** (`pager.ts`): `openPager`, `pagerKey`
  (a `KeyboardEvent.key` in, the next state or "quit" out) and `pagerView` (the rows and the
  prompt line for a terminal size). The UI's terminal model keeps the running program
  (`TerminalState.program`), passes keys with `programKey` and draws `pagerView`.
- **The pager follows less's defaults:** long lines wrap; tabs expand to stops every 8 columns;
  control characters show in caret notation (`^G`); rows after the end of a file show `~`; the
  short prompt shows the file's name (and `(file N of M)` with several files) on the first screen
  of a file, `(END)` and `- Next: NAME` at its end, `:` otherwise.
- **Keys:** `q`, `Q`, `:q` quit; Space, `f`, `z`, PageDown a screen forward and `b`, `w`, PageUp
  back; Enter, `j`, `e`, Down a line forward and `k`, `y`, Up back; `d` and `u` half a screen;
  `g`, `<`, Home the top and `G`, `>`, End the end; `/` and `?` search forward and backward with
  extended regular expressions (the patterns of `grep -E`), case-sensitive, from the top line or
  the bottom line of the screen; `n` and `N` repeat the search after or before the line of the last
  match, and an empty pattern repeats it too; a found line moves to the top of the screen, and the
  matches are highlighted in reverse video. `:n` and `:p` change the file. Messages ("Pattern not
  found", "No next file") wait for a key with `(press RETURN)`. Other keys change nothing.
- **The UI** covers the terminal with the pager like xterm's alternate screen: the terminal stops
  scrolling, the rows fill it from the top and the prompt line is at its bottom; its size in rows
  is measured like its width in columns. The terminal's text field keeps the focus and passes the
  keys on; Esc, Tab, the F-keys and combinations with Ctrl, Alt or Meta stay with the game and the
  browser (a character typed with AltGr goes to the pager). The pager is a `document` named
  "Pager screen" ("Pager-Bildschirm"), and its prompt line is a polite live region.
- **`less` itself:** on the terminal it opens its files, standard input without operands or for
  `-`, in one pager; files it cannot open are reported first in less's words (`NAME: No such file
  or directory`, `NAME is a directory`) and the exit status is 1 only if none could be opened.
  Without a file and with the terminal as input it writes `Missing filename ("less --help" for
  help)` and exits with 1; `-` among other files with the terminal as input stops with the notice
  `terminal-input-not-simulated`. Into a pipe or a file it copies its inputs like `cat`. Every
  option and `+command` gives the notice `option-not-simulated`; after `--` arguments are files.
- The pager's text is not output for the rules: like on a real terminal, nothing of it stays on
  the screen after the player quits.

## Alternatives considered

- **Show the file in the scrollback like `cat`:** it would teach nothing about paging, and
  chapter 1 asks for a pager.
- **Stop the input at the program and run the rest after it quits:** the engine runs an input
  synchronously; for a program that changes nothing the result is the same, so the simpler order
  wins until a program changes the world.
- **Keep the pager's model in the UI:** the engine owns the simulated programs' behaviour, which
  stays pure and testable without a DOM.

## Consequences

- `man`, `top` and `nano` can join the union of programs with their own models.
- Several details are marked `@differential` for milestone M6: the exit status and messages
  around files that cannot be opened, a directory as standard input, and a search that puts a line
  near the end at the top with tildes below it.
- The pager needs a screenshot test in both languages and all colour schemes; this cloud session
  could not download CI's images (ADR 0125), so it follows with the next approval of screenshots.
