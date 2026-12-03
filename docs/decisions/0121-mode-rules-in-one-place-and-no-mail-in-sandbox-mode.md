# 0121. Mode rules in one place and no mail in Sandbox mode

- Status: Accepted
- Date: 2026-12-03
- Supersedes: –

## Context

ADR 0017 fixes the game mode per save slot: Story mode opens the chapters one after another and
shows story scenes, mails and promotions; Sandbox mode is free play with every chapter and ticket
open from the start, without story scenes, while XP and achievements still count. ROADMAP M3.13
asks for the unlock rules of Sandbox free play. The inbox already opened every chapter in Sandbox
mode (ADR 0099), and a promotion was already a toast there (ADR 0120), but each of these places
compared the mode on its own. The mail of ADR 0115 did not look at the mode at all, so a Sandbox
game received every mail of Story mode, against ADR 0017. The owner confirmed that Sandbox mode
has no mail.

## Decision

- **One place for the rules.** `modeRules(mode)` in `packages/gameplay/src/mode-rules.ts` gives
  what a game of a mode opens and shows:

  | Rule | Story mode | Sandbox mode |
  |---|---|---|
  | `chapters` | `one-after-another` | `all-open` |
  | `mail` | `true` | `false` |
  | `promotion` | `card` | `toast` |

  The inbox (`openChapters`), the resume of a save (`fitSaveToContent`) and the game screen ask
  these rules instead of comparing the mode. A new difference between the modes becomes a new
  rule there.
- **Same counting in both modes.** XP, ranks, achievements, hints, extra goals and the handbook
  work alike in both modes, so the rules have no switch for them.
- **No mail in Sandbox mode.** A Sandbox game delivers no mail: no mail arrives when a ticket is
  opened or solved, there is no mail toast, and the Mail tab stays without a number. Its empty
  panel says "No mail arrives in Sandbox mode. Mail is part of Career mode." ("Im Sandbox-Modus
  kommen keine Mails. Mails gehören zum Karriere-Modus."). The Mail tab stays, so the four tabs
  are the same in both modes.
- **Older Sandbox saves.** `fitSaveToContent` drops the mails of a Sandbox save and delivers none.
  The save format does not change: a Sandbox save simply keeps an empty mail list.
- **Mode card.** The Sandbox card of the new game screen says "without story scenes and mail"
  ("ohne Story-Szenen und Mails"), so the player knows before choosing.
- **Not yet.** The playground of ADR 0017, in Sandbox mode and in Story mode after chapter 0, comes
  with its world in ROADMAP M4.8 and then gets its own rule.

## Alternatives considered

- **Mail in both modes:** the mails so far add flavour and story, not instructions; every ticket
  text stays in Sandbox mode, so nothing needed to solve a ticket is lost. It would also change
  ADR 0017.
- **Hiding the Mail tab in Sandbox mode:** fewer tabs, but the side panel and its keys would differ
  between the modes, and a player would not learn why there is no mail.
- **Keeping the mode checks where they were:** works for three differences, but every new place
  would have to repeat them, and the mail shows how easily one is forgotten.

## Consequences

- A level must not hide anything a ticket needs in a mail, since Sandbox players never read it;
  `docs/LEVEL-AUTHORING.md` says so.
- Tests of mail in the game screen use Story games. The end-to-end test save of Sandbox mode has
  no mail.
