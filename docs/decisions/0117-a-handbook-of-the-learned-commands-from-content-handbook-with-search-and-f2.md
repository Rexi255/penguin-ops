# 0117. A handbook of the learned commands from content/handbook with search and F2

- Status: Accepted
- Date: 2026-12-03
- Supersedes: –

## Context

ROADMAP M3.11c asks for the handbook panel: a searchable reference that grows with the commands
the player has learned. The side panel already has a Handbook tab (ADR 0096) with an empty state.
Levels list the commands they teach in `teaches` (ADR 0010), but nothing holds what a command does,
its options or examples, and nothing checks that the commands in `teaches` exist. Four questions
needed answers: where the handbook's texts live, when a command counts as learned, how the player
reaches the handbook from the keyboard, and how the game makes sure the handbook does not promise
something the simulated terminal cannot do.

## Decision

- **Storage:** the handbook is content in `content/handbook/`. `commands.yaml` holds what is the
  same in every language: a format version and the commands in the curriculum's order, each with
  its options and its example lines, all literal English. `en.yaml`, `de.yaml` and further
  catalogs hold the texts by command: a one-paragraph summary, the explanation, a text for every
  option and one for every example, in the order of `commands.yaml`. The content loader checks
  both: duplicates, option names, text markup, that en and de cover every command, option and
  example, and that further languages name no unknown command or option and have the right number
  of examples. Missing texts in a further language fall back to English text by text (ADR 0074).
  The project's language rule makes `content/handbook/de.yaml` a translation file like the level
  catalogs.
- **`teaches` has an entry:** every command in a level's `teaches` must have a handbook entry; the
  loader reports one that has none.
- **Learned:** a command is learned once a ticket that teaches it has been opened, so the player
  can look it up while working on that ticket. The learned commands follow from the save's ticket
  records and the levels' `teaches`; the save format does not change.
- **The panel:** the Handbook tab shows a search field above the learned commands, each a row with
  the command and its summary. A row opens the entry: the command as the heading (with the focus),
  the summary, the explanation, the options and the examples, below a button back to the list
  that returns the focus to the row. The search matches the command names and summaries,
  ignoring case, and needs every word of the query; the number of commands shown is a polite live
  region. Typing in the search shows the list again. The search and the open entry stay while the
  player looks at another tab. Before any command is learned, the tab keeps its empty state.
- **Keys:** F2 brings the Handbook tab to the front and gives the search field the focus, like F1
  brings the ticket. The footer shows "F2 Handbook" as a button after the F1 hint, and the pause
  menu has a Handbook entry between Settings and Main menu that closes the menu and focuses the
  search. Esc stays the pause menu.
- **Proof:** a content test (`checkHandbook`) runs every option as `<command> <option>
  /handbook-check` and every example line at the start of the first level that teaches the
  command. Neither may be incomplete, use unsimulated syntax or an option the engine does not
  simulate, and every entry's command must be simulated and taught by a level.

## Alternatives considered

- **Handbook texts in the level catalogs:** the same command would be explained in every level
  that uses it, and the texts would drift apart.
- **Handbook texts in the UI catalogs:** they would mix game interface texts with teaching
  content and lose the per-command checks.
- **Learned when the ticket is solved:** the player could not look up the command while they need
  it most.
- **Storing the learned commands in the save:** a new save format for something that follows from
  the ticket records.
- **F2 only switching the tab:** the player would need extra keys to reach the search.
- **Searching the explanations too:** short queries would match almost every entry.

## Consequences

- Every new command in a level needs a handbook entry with tested options and examples before the
  level loads; M4.7 writes the entries of chapters 0 to 2, and the prototype entries are test
  content until then.
- The handbook files have no generated JSON Schema yet, unlike levels and worlds; editors give no
  completion for them.
- The handbook panel has no screenshot tests yet; M3.15 adds them with the other screens.
