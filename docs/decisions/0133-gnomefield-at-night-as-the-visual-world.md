# 0133. Gnomefield at Night as the visual world

- Status: Accepted
- Date: 2026-12-05
- Supersedes: [0081](0081-label-tape-and-patch-cables-as-the-visual-world.md) and
  [0084](0084-barlow-condensed-inter-and-jetbrains-mono-as-the-typefaces.md) (only the face for
  label tape) and
  [0094](0094-new-game-screen-with-choice-cards-and-games-kept-in-memory-until-the-save-system.md)
  (only the colour of the player's choice)

## Context

ADR 0081 chose "Label Tape & Patch Cable" as the visual world: matte rack metal, label-maker
tape for names and IDs, one cable colour per kind of work, and a strip of tape printing out as
the only motion. `DESIGN.md` turned it into strict rules: colour only on tape and cables (the
Quarantine Rule), no shadows or depth (the Flat Rack Rule), one motion (the One Motion Rule),
and a world that lends only palette, type, density and one signature move, so no pictures.

After playing the game frame of M3, the owner finds the screens too plain to look like a real
game. The story workshop (ADR 0131, ADR 0132) has since given the game a place: Gnomefield GmbH,
a maker of garden gnomes, with an IT team, a predecessor who left traces, and running gags (the
coffee machine with an IP, the printer on the second floor). ROADMAP M4.D1 starts a design pass
before chapter 0, because chapter 0's UI tour explains the screens and every visual change
redraws the approved screenshots.

Asked whether label tape should stay and only become livelier, the owner chose an entirely new
visual world, with motion that is lively but calm: short reward moments and a few slow idle
details, nothing that distracts while typing.

The direction was found with the pinned impeccable skill (ADR 0039, ADR 0080), as for ADR 0081:
seven directions from the audience's world (the company building, office paperwork, the
apprenticeship, the break room's pin board, building signage, the garden centre, the company's
own catalogue), a roll that assigned one of them (`seed:aaba2bc6ee908ec5`), six catalogue
challengers and the category standard. The owner chose on the decision page between HTML
sketches of the workplace screen after a solved ticket, then approved a mockup of the start
screen and the solved ticket, `docs/mockups/design-direction.html`.

Constraints that stay: the workplace layout of ADR 0020 (top bar, side panel with tabs, large
terminal, footer with key hints), design tokens with a contrast test for every pair
(ADR 0082), colour schemes that only swap token values (ADR 0111), "reduce motion" (ADR 0110),
offline assets under the license policy (ADR 0005), and the Debian prompt colours (ADR 0095).

## Decision

**The visual world is "Gnomefield at Night".** The company is a place: its building, seen as a
cut-away dollhouse, with the IT office in it. Every chapter is a room or floor of the building,
and every solved ticket switches on a light. Evening and night are the default mood: a deep
night-indigo ground, warm lamp light, the cool glow of monitors, and paper objects lying on the
desk.

- **Palette.** Night indigo for grounds and panels (no neutral grey); paper (warm off-white
  with dark ink) for the objects the player reads, such as the ticket clipboard and toasts;
  **lamp amber** as the player's colour (the active ticket, the current step, lit windows);
  four colours for the kinds of work (tickets blue, mail violet, handbook green, incidents red),
  shown on tab edges and states. Monitor cyan and the colours of the scenes are decorative. The
  proposed values are in `DESIGN.md` and the mockup.
- **Illustrations.** Own SVG illustrations drawn for the game, flat vector without outlines,
  no third-party art. Scenes (the start screen, promotions, the chapter map) and small scene
  strips (the building in the top bar) may carry the world's full colour. Every colour in an
  illustration comes from a token, so the colour schemes swap it; scene colours are decorative
  and exempt from the contrast minimum, but anything that carries information (a lit window
  meaning a solved ticket) also has a text alternative.
- **Office objects as skins.** Standard controls may wear the office's objects: the ticket list
  as a clipboard, the terminal inside a monitor bezel, keys as key caps, a solved ticket stamped
  "done". They stay standard controls in behaviour, keyboard use and accessible names.
- **Depth.** Soft, offset shadows for objects that lie above the ground (paper, the monitor,
  pressed key caps) and for floating elements. No glass, no neon glow (the optional terminal
  glow of ADR 0112 stays the only glow), no hard offset shadows. Gradients only inside
  illustrations and for the ground that changes with the time of day (ROADMAP M4.D7).
- **Signature moves.** A solved ticket gets a "done" stamp, its XP count up, and a window of
  the building lights up. Solved tickets stay in the list, stamped, instead of disappearing.
- **Motion grammar** (replaces the One Motion Rule). Three kinds, each with duration tokens:
  - reward moments, once per event, at most about 700 ms (stamp, XP, light, promotion);
  - ease-ins of toasts and panels, at most about 420 ms, exponential ease-out;
  - idle loops only inside illustrations (rack LEDs, the penguin blinking), slow (3 s or
    longer per cycle) and small.

  Typing never triggers motion, nothing moves inside the terminal, and the terminal's cursor
  keeps not blinking (ADR 0101). "Reduce motion" shows every end state at once and stops every
  idle loop; screenshot tests run with motion off.
- **Type.** Inter for the interface and JetBrains Mono for the terminal and real code stay
  (ADR 0084). Label tape leaves the screens one by one during M4.D2 to M4.D7; its face,
  Barlow Condensed, is removed with the last tape. A display face for scenes and big moments is
  not decided here.
- **Unchanged rules.** The layout of ADR 0020, tokens only, the contrast test, the Scheme Rule,
  the Real-Code Rule, Debian's prompt colours only in the terminal, information never by colour
  alone, full keyboard control, and no hacker cliché (green on black, matrix rain, neon).

`DESIGN.md` describes this world as the target. The surface brief
`apps/ui/.impeccable/surfaces/src-app-tsx.md` carries the direction contract for the workplace
screen.

## Alternatives considered

- **Keep "Label Tape & Patch Cable" and only make it livelier:** the owner declined it and
  wanted a new world.
- **"Folder & Stamp" (office paperwork: ring binder spines as tabs, a routing slip per ticket,
  a violet rubber stamp):** close to everyday office life, but it reads more like an office
  simulation than an IT department, and it is the direction most runs land on. Its stamp lives
  on as the "done" stamp.
- **Catalogue challengers:** a split-flap departure board (already declined in ADR 0081), a
  streaming title wall, a boxed-software manual with tab dividers, a dark developer console,
  a jet-age ticket wallet and a timetable on a light table. None of them is recognisable as
  Gnomefield or as a game for this audience. Kept from them: solved tickets stay and are
  stamped (ticket wallet), chapter progress as tabs whose length shows the real extent (manual),
  steps as fixed boxes filled when done (timetable), the illustration as the only large colour
  field on the start and chapter screens (title wall), and panels that stay put while their
  content changes (developer console).
- **The category standard (dark rounded cards, one accent, a neon terminal):** what the owner
  calls too plain, and indistinguishable from other coding games.

## Consequences

- The screens are rebuilt in ROADMAP M4.D2 to M4.D7: the start screen as a scene (D2), the game
  feel with stamp, XP and ease-ins (D3), office objects as controls (D4), character portraits
  (D5), save slots as employee badges (D6) and the atmosphere with the time of day (D7). Each
  package moves its part of `apps/ui/src/tokens.css` to the new world, so the code carries the
  old label-tape tokens until then; `DESIGN.md` marks which parts are still to come.
- Every rebuilt screen redraws the approved screenshots (ADR 0125) in both languages and all
  colour schemes. Idle loops make screenshots non-deterministic unless motion is off, so the
  screenshot tests switch motion off.
- The colour schemes (ADR 0111) need values for the new tokens, including the illustration
  tokens; the high-contrast scheme may flatten scenes to fewer colours.
- The logo keeps its prompt orange for now; whether it moves to lamp amber (ADR 0088) is
  decided with the start screen in M4.D2.
- The icons (ADR 0086) keep their grid and stroke rules; the ticket icon, drawn as a strip of
  label tape, is redrawn when the tape leaves the screens (M4.D4).
- Other records describe label-tape details of single screens: step segments as tape
  (ADR 0097), mail toasts as tape (ADR 0116), the dossier tab and achievement toasts in the XP
  tape (ADR 0119) and the ticket icon (ADR 0086). Each stays valid until the D package that
  rebuilds its screen; that package records the change and partly supersedes the record.
- On paper, lamp amber is too light for the active ticket's outline (1.6:1); the outline uses a
  darker "lamp on paper" (3.9:1), and the stamp ink is dark enough for text on paper (5.0:1).
- Drawing scenes as SVG takes more time per package than flat panels, and they must stay
  light enough for older PCs; scenes are static SVG with CSS animation, no canvas or WebGL.
- The decision page's sketches stay local in impeccable's ignored `mocks/` folder; the approved
  mockup is committed as the reference for the D packages.
