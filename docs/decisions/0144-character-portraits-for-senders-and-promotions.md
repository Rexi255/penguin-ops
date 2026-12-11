# 0144. Character portraits for senders and promotions

- Status: Accepted
- Date: 2026-12-11
- Supersedes: –

## Context

ROADMAP M4.D5 asks for own SVG portraits of Kai Brenner, Jana Petersen and Herbert Zwerg
(`docs/STORY.md`) in mail, tickets and promotions. `DESIGN.md` ("Gnomefield at Night", ADR 0133)
counts the characters among the cast of the game's own illustrations: flat vector shapes without
outlines, every colour a token so that the colour schemes swap them, decorative and hidden from
screen readers unless a picture carries information.

Until now a level could not say who sent its ticket or a mail: a mail's sender was only the
translated `from` text of its catalog, and a ticket had no sender at all. A portrait needs a
language-independent reference to a character, because check rules and data never depend on
translated text.

## Decision

- **A closed list of characters in the content package**: `CHARACTERS = ["kai", "jana",
  "herbert"]`, the user names of `docs/STORY.md`. A level names the character who sent its ticket
  with the optional top-level field `sender`, and a mail its writer with the optional field
  `sender` of its entry in `mails`. Unknown characters are errors. Both fields are optional, so
  format version 1 stays; `docs/LEVEL-AUTHORING.md` documents them and the JSON schema follows.
- **Names and roles are UI texts**: `characters.<id>.name` and `characters.<id>.role` in
  `content/ui/<language>.yaml`. The names are the same in both languages (`docs/STORY.md`); the
  roles are translated. A mail's `from` text stays the line the mail client shows.
- **The portraits are drawn in code** (`apps/ui/src/portraits/portrait.tsx`): head and shoulders
  on a rounded tile of the scene's wall, drawn only with the scene classes and so with the
  `--color-scene-*` tokens; no new colour token. Kai has messy hair in the gnome-hat red, a blue
  hoodie and a pencil behind his ear; Jana a neat dark bun, glasses and a moss-green cardigan;
  Herbert a bald head with a white fringe and moustache, a suit and a tie in lamp amber. A
  portrait is two cells square next to a sender and four cells on a promotion, and is hidden from
  screen readers: the name always stands next to it.
- **Where they appear**: a ticket with a sender shows the portrait, "From", the name and the role
  above its title on the paper; a mail with a sender shows the portrait beside its meta data; every
  promotion shows Herbert Zwerg with his name and role above the moment's text, because the
  managing director promotes the player (ADR 0132).
- **The prototype content gets provisional senders**: `first-steps` comes from Kai, its welcome
  mail from Herbert (whose provisional stand-in is the "Head of IT", `docs/STORY.md`), and
  `switch-backup` from Jana. M4.3 rewrites these levels and their senders with the owner.

## Alternatives considered

- **Derive the portrait from the mail's `from` text:** it is translated and free text; data must
  not depend on it.
- **Portraits as SVG files like the icons:** a file cannot read the scene tokens, so the colour
  schemes could not swap it; the scene is drawn in code for the same reason (ADR 0134).
- **An open list of characters in a content file:** every character needs a drawn portrait in
  code anyway, so the list belongs next to the drawings; a content file would let a level name a
  character without a face.

## Consequences

- Screenshots of the ticket of `first-steps`, of an open mail and of the promotion change; CI
  draws the new images (ADR 0125).
- New characters (ticket senders from the office staff, Bernd Klausmann) need a drawing, two UI
  texts and an entry in the list.
- The badges of M4.D6 can reuse the portraits.
