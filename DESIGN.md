---
name: PenguinOps
description: Gnomefield GmbH at night, its building as a cut-away dollhouse, where every solved ticket switches on a light.
colors:
  night-ground: "#17183a"
  night-panel: "#1e1f4a"
  night-raised: "#282a62"
  night-deep: "#0e0f26"
  rule: "#34367a"
  surface-terminal: "#0b0c1e"
  text: "#f4efe6"
  text-muted: "#aeacd0"
  paper: "#f4efe6"
  paper-shade: "#e8e1d3"
  paper-ink: "#22233d"
  paper-ink-muted: "#5c5b78"
  player: "#f2a541"
  player-bright: "#ffd27a"
  player-on-paper: "#a65d08"
  screen-light: "#6fd3c7"
  kind-ticket: "#6b9cf0"
  kind-mail: "#b48cf0"
  kind-handbook: "#5bb56d"
  kind-incident: "#ee6a52"
  stamp-ink: "#1f6b44"
  prompt-user: "#8ae234"
  prompt-directory: "#729fcf"
typography:
  display:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "2.5rem"
    fontWeight: 600
    lineHeight: "3rem"
  title:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "1.75rem"
    fontWeight: 600
    lineHeight: "2.25rem"
  heading:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: "1.5rem"
  body:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: "1.5rem"
  hint:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 500
    lineHeight: "1.125rem"
  terminal:
    fontFamily: "JetBrains Mono, ui-monospace, monospace"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: "1.5rem"
rounded:
  control: "12px"
  paper: "16px"
  small: "6px"
spacing:
  "1": "6px"
  "2": "12px"
  "3": "18px"
  "4": "24px"
  "6": "36px"
  "8": "48px"
motion:
  reward: "700ms"
  ease-in: "420ms"
  press: "120ms"
  idle-min: "3s"
---

# Design System: PenguinOps

The visual world is "Gnomefield at Night" (ADR 0133, which supersedes ADR 0081). Product truth
lives in `PRODUCT.md`; the workplace screen's direction contract lives in
`apps/ui/.impeccable/surfaces/src-app-tsx.md`. The approved mockup of the start screen and of a
solved ticket is `docs/mockups/design-direction.html`.

**Transition.** This file describes the target. The frontmatter holds the proposed token values;
`apps/ui/src/tokens.css` (ADR 0082) still carries the tokens of the old label-tape world until
ROADMAP M4.D2 to M4.D7 rebuild the screens one by one. Each package moves its tokens and then
updates this file from the code, so that the two agree again at the end of the design pass.
Until then, a screen not yet rebuilt follows the old rules recorded in ADR 0081.

## Overview

**Creative North Star: "Gnomefield at Night"**

The game is set in a place: Gnomefield GmbH, a maker of garden gnomes, and its small IT
department. The world draws the company's building as a cut-away dollhouse, seen in the evening:
a deep night-indigo sky, warm lamp light in the windows, the cool glow of monitors, a server rack
whose LEDs blink, garden gnomes on the shelf, the coffee machine with its own IP address and the
printer on the second floor. Every chapter is a room or a floor of the building, and every
solved ticket switches on a light. Playing the game means lighting up Gnomefield.

The world reaches the screens in two strengths:

- **Scenes** (the start screen, promotions, the chapter map, the building strip in the top bar)
  are illustrations at full colour. They are where the game looks like a game.
- **The workplace** stays a working screen (ADR 0020): a top bar, a side panel with tabs, a large
  terminal and a key-hint footer. There the world lends palette, type, density, office objects as
  skins of standard controls, and the signature moves. Someone who has played any coding game
  knows where everything is before they notice the clipboard.

**The signature moves.** When a ticket is solved, a "done" stamp lands on it, its XP count up
and a window of the building lights up. Solved tickets stay in the list, stamped, instead of
disappearing.

**Key Characteristics:**

- Night indigo grounds and panels, never neutral grey; paper objects with dark ink lie on them.
- Lamp amber is the player's light: the active ticket, the current step, lit windows, XP.
- Each kind of work has its colour on tab edges and states: tickets, mail, handbook, incidents.
- Own flat-vector illustrations whose colours all come from tokens.
- Soft depth: paper and the monitor lie above the ground with soft, offset shadows.
- Calm motion: short rewards, eased toasts, slow idle details inside illustrations only.
- The terminal keeps Debian's prompt colours and never moves, so it looks like the real system.
- One grid: every size is a multiple of the terminal's character cell.

## Colors

A committed night palette with warm light as the player's colour; colour always means
something outside the illustrations. Every text and background pair meets WCAG AA (4.5:1 for
text, 3:1 for the focus ring and control boundaries), and a test proves it for every pair
(ADR 0082).

### Primary

- **Lamp Amber** (`player`): the player's light. The outline of the active ticket, the current
  step, the frame of the player's choice, XP, and the lit windows of the building. **Bright
  Lamp** (`player-bright`) marks the light that has just been switched on. On paper, lamp amber is too light for a 3:1
  boundary, so the active ticket's outline on the clipboard uses **Lamp on Paper**
  (`player-on-paper`).

### Grounds

- **Night Ground** (`night-ground`): the page ground and the top bar.
  Over a chapter's working day the top bar and the footer warm towards **Evening Ground**
  (`surface-ground-evening`), the ground in lamp light (ADR 0150).
- **Night Panel** (`night-panel`) and **Night Raised** (`night-raised`): the side panel; inactive
  tabs, key caps and raised controls.
- **Night Deep** (`night-deep`): the footer, and the under-edge of key caps.
- **Terminal Ground** (`surface-terminal`): the terminal's screen, the darkest surface.
- **Rule** (`rule`): hairline dividers and the monitor bezel's edge; decorative, without a
  contrast minimum.

### Paper

- **Paper** (`paper`) with **Paper Ink** (`paper-ink`) and **Muted Ink** (`paper-ink-muted`): the
  objects the player reads like printed paper: the ticket clipboard, toasts, the primary button,
  the dossier and the employee badges of the save slots. **Paper Shade** (`paper-shade`) is a row
  on paper and a paper control under the pointer.
- An **employee badge** (ADR 0145) carries a strap of gnome-hat red with Gnomefield's logo and
  name, a logotype printed in paper ink, and the penguin as the player's photo.
- **Stamp Ink** (`stamp-ink`): the "done" stamp and completed steps on paper.
- The focus ring of a paper control is set off the paper by a gap of ground, so it stands on the
  ground and keeps its pair there (ADR 0135); a ring drawn on paper needs its own pair.

### Kinds of work

One colour per kind of work, on the top edge of its tab, on its toasts and in state text. All
four have about the same lightness, so no kind of work looks louder than another. Never as large
fills, and never alone: each comes with a label or an icon.

- **Ticket Blue** (`kind-ticket`), **Mail Violet** (`kind-mail`), **Handbook Green**
  (`kind-handbook`, also success), **Incident Red** (`kind-incident`, also real errors).

### Terminal

The prompt keeps the colours of Debian's `/etc/skel/.bashrc` (ADR 0095): **Prompt Green**
(`prompt-user`) for `user@host` and **Prompt Blue** (`prompt-directory`) for the working
directory, both bold. They appear nowhere else. The cursor is drawn in the terminal's text
colour and does not blink (ADR 0101). Glow and scanlines stay optional terminal effects
(ADR 0112).

### Illustration colours

Scenes use their own illustration tokens, `--color-scene-*` (ADR 0134): walls, floor, trim, sky,
dark, device, furniture, wood, paper, lamp, screen, moss, gnome hat, coat and skin. They are decorative, so they have no contrast minimum, but they
are tokens too, so that every colour scheme swaps them. Monitor cyan (`screen-light`) is the
glow of screens in scenes.

### Carried over

The tokens for the focus ring (`focus`), the boundary of text fields and choice cards
(`control-border`), selected text (`surface-selection`), the terminal's cursor
(`terminal-cursor`) and its optional scanlines (`terminal-scanline`) keep their roles; each D
package gives them night values with their contrast pairs. The focus ring needs 3:1 on every
ground it can appear on, paper included.

### Named Rules

**The Light Rule.** Lamp amber marks only the player's own light: what they are doing now and
what they have achieved. It never decorates a control.

**The Meaning Rule.** Outside illustrations, every colour has a job: a kind of work, the
player's light, paper, or a state. A colour that appears without a job needs one or goes.

**The Scheme Rule.** Every colour, illustration colours included, is a semantic token, so the
colour schemes (retro CRT, Solarized, high contrast; ADR 0111) only swap values and never
require a screen change. High contrast needs 7:1 for text and visible dividers and may flatten
scenes to fewer colours.

**The Pair Rule.** A new colour token comes with the pairs it appears in, or with the reason why
it is decorative.

## Typography

**Interface:** Inter, for running text, headings, tabs, buttons, menus, key hints and the stamp.
**Mono:** JetBrains Mono for the terminal, commands, paths, file names and data such as XP and
the clock, always with ligatures turned off. Both are bundled under the SIL OFL 1.1
(ADR 0084, ADR 0085).

Label tape and its face, Barlow Condensed, leave the screens during M4.D2 to M4.D7; the face is
removed with the last tape. Scenes and big moments use Inter 600 as their display face for
now (ADR 0134); a face of their own would need its own decision.

**Scale:** one size and line height per role, in the tokens `--text-<role>-size` and
`--text-<role>-leading`. Every line height is a whole number of quarter cells (6 px):

| Role | Size | Line height | Face and weight |
|---|---|---|---|
| Display: the start screen, promotions | 40 px | 48 px | Inter 600 |
| Title: screen titles | 28 px | 36 px | Inter 600 |
| Heading: side panel headings, ticket titles | 20 px | 24 px | Inter 600 |
| Body: running text | 16 px | 24 px | Inter 400 |
| Terminal | 16 px | 24 px, one cell | JetBrains Mono 400 |
| Hint: key hints, the footer, meta data | 13 px | 18 px | Inter 500 |

### Named Rules

**The Real-Code Rule.** Monospace only for terminal output, commands, paths, file names and data,
never as a "technical" costume for labels or headings. Conversely, commands, paths and user names
are always monospace, also inside running text, because Inter draws `I` and `l` alike.

**The Stamp Rule.** Capitals with tracking only on stamps ("done"), which are short and printed.
Running text, buttons and headings are never in capitals.

## Layout

The workplace layout of ADR 0020: a top bar, a side panel of 432 px with tabs, the terminal
filling the rest inside a monitor bezel, and a footer with key hints. The top bar names where
the player is (chapter, ticket), shows the building strip with its lights, and on the right the
in-game time, the host name and the rank with XP.

Every size and gap snaps to the terminal's character cell: one line of terminal text (1.5rem,
24 px at the default size) by one column (0.6rem, 9.6 px). The spacing scale is quarter steps of
the line: 6, 12, 18, 24, 36 and 48 px. Density is medium: tight space within a group (6 to
12 px), generous space between groups (24 px) and between areas (48 px).

The start screen puts the menu on the left over the darkened edge of the scene, with
"Continue" as the first, paper-coloured button for the last save; the scene fills the rest. A shade of the plain ground lies
over the scene's left edge, solid for 40 columns and gone by column 72, so the menu's text stands
on the ground; the scene is anchored at its right edge, and below 45rem it is not drawn
(ADR 0134).

The chapter map covers the window like a promotion: a heading and a line on how to read it over
Gnomefield's building in elevation, one floor of the facade per chapter from the ground up, each
with a paper nameplate on the left and one window per ticket on the right, lit like the building
strip's; the button back to work stands below (ADR 0167).

### Settings

The settings use the whole window (ADR 0114): a top bar with the title, a vertical list of
categories at the left (30 columns wide, at most 40 % of the window), the chosen category's
settings on the ground, and a footer with Back. The groups of a category stand side by side in
columns of at least 45 columns, each group at most 60 columns wide; only the settings scroll.
The chosen category is marked by the raised surface, the full text colour and a bar in the text
colour, not by a kind-of-work colour, because a category is no kind of work.

## Elevation & Depth

Soft depth. Grounds are flat; objects that lie on them cast one soft, offset shadow
(`0 12px 28px` of black at 45 %): paper (the clipboard, toasts, the primary button), the monitor
bezel, and floating elements (menus, dialogs). Key caps and buttons stand on a short under-edge
(`0 3px 0` to `0 5px 0` in a darker shade) that disappears when they are pressed.

### Named Rules

**The Desk Rule.** Only things that would lie on a desk or float above it cast a shadow. No
nested shadows, no glass, no glow (the optional terminal glow excepted), no hard offset shadows.

## Shapes

Friendly, rounded corners: 12 px on controls, rows and tabs (tabs only at the top), 16 px on
paper, 6 px on small things like key caps and the stamp. Lines come in three widths: the 1 px
hairline rule, the 3 px top edge of tabs in their kind's colour, and the 2 px focus ring, set
2 px off the control. Progress is exact: ticket steps are fixed boxes, filled when done; the
building strip has one window per ticket of the chapter.

## Motion

Motion is calm and earned. Three kinds, with duration tokens:

- **Reward moments**, once per event, at most `reward` (700 ms): the stamp lands, XP counts up,
  a window lights up, a promotion prints a new badge.
- **Ease-ins** of toasts and panels, at most `ease-in` (420 ms), with an exponential ease-out,
  from a state that is already readable.
- **Idle loops** only inside illustrations: the rack's LEDs, the penguin blinking, the glow of a
  monitor in a scene. Slow (one cycle `idle-min`, 3 s, or longer) and small.

Presses and hovers answer within `press` (120 ms).

### Named Rules

**The Quiet Terminal Rule.** Typing never triggers motion, nothing moves inside the terminal,
and the cursor does not blink.

**The Still Rule.** "Reduce motion" shows every end state at once and stops every idle loop.
Screenshot tests run with motion off, so every screenshot is deterministic.

## Illustrations

Own illustrations drawn for the game, no third-party art. Flat vector shapes without outlines,
simple geometry, a cut-away dollhouse view for rooms and an elevation or isometric view for the
building. The cast: the penguin (slim and upright, its beak the `>` of a prompt, ADR 0040), the
characters of `docs/STORY.md` (portraits in M4.D5), garden gnomes, the server rack, the coffee
machine with its IP, the printer on the second floor.

- Every colour is a token (see Illustration colours), so the colour schemes swap it.
- Illustrations are decorative and hidden from screen readers; a picture that carries
  information, such as the lit windows of the building strip, has a text alternative.
- Scenes are static SVG with CSS animation; no canvas or WebGL, so they stay light on older PCs.
- Text over a scene sits on a part the scene keeps dark on purpose.

## Icons

Own outline icons (ADR 0086). The ticket icon, today a strip of label tape, is redrawn when the
tape leaves the screens (M4.D4).

- **Grid:** one SVG per icon, `viewBox="0 0 24 24"`, drawn on whole-pixel coordinates; strokes
  and miter tips stay at least 1 unit inside the edge.
- **Size:** one cell (`--cell-block`, 24 px at the default size), never a fraction of a cell.
- **Stroke:** outlines only, 2 units, `currentColor`, no fill. Dots are 2 × 2 butt-capped
  strokes.
- **Corners:** square caps and miter joins; arcs only where the object is round.
- **Files:** one file per icon in `apps/ui/src/icons/`; tests check every rule above
  (ADR 0087).

### Named Rules

**The Labelled Icon Rule.** An icon never stands alone: it sits next to a visible text label, or
its control has an accessible name. The icon itself is hidden from screen readers.

**The Icon Colour Rule.** An icon has the colour of its text. It takes its kind's colour only
where it marks a kind of work or a state.

## Do's and Don'ts

### Do:

- **Do** draw scenes for the moments that should feel like a game: the start screen, promotions,
  the chapter map.
- **Do** let a solved ticket stay in the list with its stamp, and switch on its light.
- **Do** keep lamp amber for the player's own light.
- **Do** keep every control a standard, recognisable one, even when it wears an office object.
- **Do** build every screen and illustration from the tokens in `apps/ui/src/tokens.css`; a
  missing value becomes a new token, not a literal.
- **Do** keep Debian's prompt colours in the terminal, and only there.

### Don't:

- **Don't** use the hacker cliché: green on black, matrix rain, neon glow, scanlines as the
  default look. The green of Debian's prompt is the real system's, not a costume.
- **Don't** fall back to the category standard of charcoal rounded cards with one blue accent.
- **Don't** move anything in the terminal, or animate while the player types.
- **Don't** use glass, glow or hard offset shadows; gradients only inside illustrations, for
  the ground's time of day and for the textures of office objects, such as the monitor bezel's
  brushed metal (ADR 0151).
- **Don't** write a colour, a gap or a duration directly in a component.
- **Don't** convey a state by colour alone; every kind-of-work colour comes with a label or icon.
- **Don't** use third-party art, icon sets or illustrations.
