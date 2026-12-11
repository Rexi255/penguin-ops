# 0143. The dossier as a file folder

- Status: Accepted
- Date: 2026-12-11
- Supersedes: –

## Context

ROADMAP M4.D4d, the last part of the office objects (ADR 0140): the dossier as a real file with a
tab. `DESIGN.md` ("Gnomefield at Night", ADR 0133) counts the dossier among the paper objects,
after the ticket clipboard (ADR 0142), which brought the paper colours for muted ink and stamp ink.
The dossier (ADR 0119) holds the player's rank on white label tape, the XP, the solved tickets and
the achievements; its heading takes the focus when a toast opens the dossier.

## Decision

- **The dossier is a sheet of paper in a file folder.** The panel's content lies on a folder in
  the new decorative colour `--color-folder`, which shows a quarter cell around the sheet, has 6 px
  corners (`--radius-sheet`) except at the top left, and casts the soft shadow of things on a
  desk. The folder's tab is twelve columns wide and half a cell high, stands above the folder's
  top edge at the left and is rounded only at its top. The dossier keeps half a cell of room above
  it for the tab. The tab carries no label: the side panel's tab already names the dossier.
- **The sheet is paper with paper ink.** Secondary text (the names of the facts, the count of
  unlocked achievements, the descriptions and states, and the titles of locked achievements) is
  muted ink; unlocked achievements, their icons and their states are stamp ink, like success on
  the ticket.
- **The rank's white tape gets a hairline edge in muted ink** on the paper, which is about as
  light as the tape.
- **The heading's focus ring is paper ink.** The common ring is drawn for the dark grounds and
  would vanish on paper; paper ink meets the text minimum on paper, so it meets the 3:1 of a focus
  ring as well.
- **Every scheme defines the folder's colour** (manila, a darker phosphor green, Solarized yellow,
  mid grey in high contrast). It holds the paper and lies under no text, so it has no contrast
  minimum.

## Alternatives considered

- **A label on the folder's tab, such as the player's name:** it would repeat the side panel's
  tab, and the save does not keep a display name apart from the user name of the simulated system.
- **A folder in a kind-of-work colour:** the dossier is the player's progress, not a kind of work
  (ADR 0119), and the Meaning Rule keeps those colours for work.

## Consequences

- Every screenshot of the dossier changes; CI draws the new images (ADR 0125).
- M4.D4 is complete. Employee badges (M4.D6) can reuse the paper colours.
