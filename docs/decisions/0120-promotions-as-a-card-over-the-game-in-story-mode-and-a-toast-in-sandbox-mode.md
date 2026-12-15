# 0120. Promotions as a card over the game in Story mode and a toast in Sandbox mode

- Status: Accepted; partly superseded by
  [0146](0146-the-promotion-as-a-full-screen-moment-that-prints-a-badge.md) (the look of the card in
  Story mode)
- Date: 2026-12-03
- Supersedes: –

## Context

ADR 0018 makes promotions small story moments at the end of a chapter, and ADR 0017 shows story
scenes only in Story mode. ADR 0118 lets a completed chapter promote the player and derives the
rank from the tickets. ROADMAP M3.12c turns a promotion into a story moment. The owner chose a
card over the game for Story mode; Sandbox mode, which has no story scenes, gets a toast. DESIGN.md
names rank-ups as a place for the display size and lets ranks print out as tape.

## Decision

- **When.** The game screen compares the rank after every change of the progress with the rank
  before it. A rank that rises is a promotion. The rank of a resumed game is no promotion, and a
  rank never falls.
- **Story mode: a card.** A modal dialog over the game, like the pause menu: "Promotion" on
  yellow tape, the new rank in display size in caps on white tape, both printing out at the label
  maker's speed (none with reduce motion), the promotion's text, and the button "Back to work"
  ("Zurück an die Arbeit"), which has the focus. Esc closes the card too. The game is paused while
  it is open: the frame is inert, F1, F2 and Esc belong to the card, and toasts wait. Closing it
  gives the focus back to where it was, normally the terminal. The card lies above the toasts. It
  plays no sound of its own; the fanfare of the solved ticket is the moment's sound. The card is
  not saved: a player who quits while it is open keeps the rank.
- **Texts.** The text of the promotion to a rank is the UI text `promotions.<rank-id>`, rich text
  that may have several paragraphs. The content loader requires one for every rank that a
  chapter promotes to and reports a text of a rank no chapter promotes to. The dialog is named by
  its heading ("Promotion Trainee") and described by the text.
- **Sandbox mode: a toast.** "Promotion" on yellow tape with the person icon and "You are now
  Trainee."; clicking it opens the Dossier tab like an achievement's toast.
- **Prototype texts.** The Head of IT congratulates at each of the three promotions. The story
  workshop (M4.1) replaces them.
- **Room for four tabs.** The row of side panel tabs keeps a quarter cell to the panel's edges
  instead of half a cell, which still leaves the first tab's focus ring on screen, so the four
  tabs of ADR 0119 fit in one row in English too.

## Alternatives considered

- **A mail from the Head of IT:** never interrupts, but a promotion is the moment the game
  celebrates, and the mail would drown among the other news of a solved chapter.
- **Card and mail:** the owner chose the card alone; a mail can still be added per chapter.
- **The card in Sandbox mode too:** Sandbox mode has no story scenes (ADR 0017).
- **Saving a pending card:** the rank is visible in the top bar and the dossier; a card shown
  again after a restart would interrupt a game that has moved on.

## Consequences

- Solving the last ticket of a chapter in Story mode now opens a dialog; the end-to-end tests
  close it with Enter, Esc or its button before they go on.
- A chapter that promotes needs a promotion text in every catalog.
