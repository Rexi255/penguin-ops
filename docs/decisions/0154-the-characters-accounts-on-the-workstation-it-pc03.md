# 0154. The characters' accounts on the workstation it-pc03

- Status: Accepted
- Date: 2026-12-15
- Supersedes: –

## Context

ADR 0131 named the player's workstation in chapters 0–2 `it-pc03`
(`it-pc03.gnomefield.internal`) and the user names of the characters (`kai`, `jana`, `bernd`,
`herbert`). It left the provisional host `itdesk` of the office world in place until M4.3 and
said that M4.3 adds the characters' accounts "to the worlds where the story needs them".

The chapters 0–2 will be written next (M4.3 to M4.5). Their tickets refer to the host name in
prompts and texts, and the predecessor's handover in chapter 1 needs his account. The player's
user name is checked against every user and group of every base world (ADR 0093), and a save
whose user name a later world reserves is locked (ADR 0106). No version has been released, so
no player's save can be affected yet; after v0.1 every new character account would lock saves.

## Decision

ROADMAP M4.3a, agreed with the owner on 2026-12-15:

- The office world's only host is `it-pc03`. `/etc/hostname` holds `it-pc03`, and `/etc/hosts`
  holds the lines the Debian installer writes, with `127.0.1.1` mapped to
  `it-pc03.gnomefield.internal it-pc03`.
- The host has the accounts of the four characters, each with a group of the same name, in the
  order in which they came to Gnomefield's computers: `bernd` (UID and GID 1001), `kai` (1002),
  `jana` (1003) and `herbert` (1004). The player keeps UID and GID 1000 (ADR 0076); the numbers
  are not part of the story and nothing checks them.
- Each of them has an empty home directory `/home/<name>` with mode `rwx------`, owned by the
  user and the group, like a home made by Debian 13's `adduser` and like the player's home.
  A level that needs files in a character's home adds them with its start files.
- Herbert's account is on the IT workstation as well: the managing director insists on an
  account on every computer, even if he never logs in. The real reason is that his name is
  reserved for the player from now on, before any world needs his account.
- The content test checks the host name, the `/etc/hosts` line and that the four names are
  reserved.

## Alternatives considered

- **A list of reserved story names in the code, without accounts:** the names would be
  reserved, but `ls /home` and `/etc/passwd` would not show the colleagues of a company
  workstation, and the rule "the reserved names are the users and groups of the worlds"
  (ADR 0093) would get an exception.
- **Only the accounts that chapter 0 needs (`kai`):** `bernd` and `jana` are needed in chapters
  1 and 2, and adding them later would change the world under levels that are already written.
- **Homes readable by everyone (`rwxr-xr-x`, the default before Debian 12):** Debian 12 and 13
  create homes with mode 0700. A level that wants a readable home sets it in its start files.
- **Skeleton files (`.bashrc`, `.profile`) in the homes:** the player's home has none either;
  dot files come with chapter 1, which teaches `ls -a`.

## Consequences

- Every prompt, the top bar's clock and the tests show `it-pc03` instead of `itdesk`; the
  screenshot images with a prompt or the top bar change.
- A player can no longer choose `bernd`, `kai`, `jana` or `herbert` as user name.
- `ls /home` shows five homes; `cd` into a character's home fails with "Permission denied" until
  a level opens it.
- M4.3 is split into parts: M4.3a (this world), M4.3b (the ticket plan of chapter 0 with the
  owner), M4.3c (the levels of chapter 0 and the mail senders) and M4.3d (the promotion and the
  new-game text).
- The rest of M4.3 (the tickets of chapter 0, the mail senders and the promotion) builds on this
  world.
