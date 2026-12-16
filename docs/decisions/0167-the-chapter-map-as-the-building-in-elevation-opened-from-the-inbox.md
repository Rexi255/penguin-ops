# 0167. The chapter map as the building in elevation, opened from the inbox

- Status: Accepted
- Date: 2026-12-16
- Supersedes: –

## Context

ROADMAP M4.D8 asks for a chapter map: a floor plan of Gnomefield's building in which each
chapter is a room or floor that unlocks. `DESIGN.md` lists the chapter map among the scenes, and
the building strip in the top bar already draws the open ticket's chapter as a floor with one
window per ticket, lit when the ticket is solved (ADR 0138). The inbox lists only the open
chapters, so until now the player could not see what lies ahead or how far the whole game has
come.

## Decision

- **The building in elevation, one floor per chapter.** The map draws Gnomefield's building from
  the front: a roof, one floor per chapter with the first chapter on the ground, and the ground in
  front of it. Each floor has one window per ticket, lit in lamp amber for a solved ticket and
  dark with a frame otherwise, the same rule and tokens as the building strip.
- **Nameplates carry the text.** Each floor has a paper nameplate with the chapter's title and
  "n of m solved"; a chapter the game has not opened shows a lock and "Locked" on a shaded plate.
  The floor of the open ticket's chapter says "You are here" and is framed in the player's colour
  (`aria-current="location"`). Locked chapters show their titles as a look ahead.
- **A scene over the game.** The map is a modal dialog that covers the window like the promotion,
  with a heading, a line on how to read it and a button back to work, which has the focus; Esc
  closes it too. The game is paused while it is open, and the focus returns to the button that
  opened it.
- **Opened from the inbox.** A "Chapter map" button with a new `building` icon stands next to the
  inbox's heading. No F-key: F1 to F3 are taken, and the map belongs to the inbox's overview.
- **Floors lead to their tickets.** An open floor's nameplate is a button: it closes the map and
  shows the inbox with the focus on the chapter's first unsolved ticket, or on its first ticket
  when every one is solved. Locked plates are not controls.
- **Accessible order.** The floors are an ordered list in chapter order, so the keyboard and
  screen readers go from the ground floor up; the stylesheet stacks them from the bottom. The
  windows are hidden from screen readers; each plate says the same in words.
- **Gameplay's view.** `chapterMap(chapters, mode, solved)` in the gameplay package gives every
  chapter's floor: whether it is open (`openChapters`), its progress and the ticket it leads to.
- **Contrast.** The focus ring and the paper's edge on the facade (`--color-scene-wall`) join
  the checked token pairs.

## Alternatives considered

- **A floor plan of rooms seen from above:** reads like a real floor plan, but needs a drawn room
  per chapter, which the story has not placed yet (chapters 0 to 2 all happen around `it-pc03`);
  floors grow with every new chapter without new drawings.
- **The map inside the Tickets tab, above the inbox:** always visible, but the side panel is
  432 px wide and the building would push the tickets down; as a scene it can be large and look
  like a game, as `DESIGN.md` asks.
- **An F-key for the map:** fast, but F4 sits next to Alt+F4, and the key-hint footer is already
  full at large font sizes.
- **A reward moment when a floor unlocks:** a lamp lighting up floor by floor would make the
  unlocking felt, but needs its own motion and a moment to show it; it is a ROADMAP idea for now.

## Consequences

- The player sees every chapter of the game, its progress and what is still locked, and can jump
  to any open chapter's next ticket.
- With about 50 chapters the building grows tall; the dialog scrolls, and a later design may group
  chapters into buildings or wings.
- New screenshot scenes `chapter-map` and `chapter-map-new`; the inbox's images show the button,
  and the styleguide page shows the new icon.
