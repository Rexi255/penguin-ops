---
version: 1
slug: "src-app-tsx"
primary_target: "src/app.tsx"
related_targets: ["src/screens/game-screen.tsx"]
---

# Surface brief: workplace screen

## Scope

The in-game workplace screen (ADR 0020): top bar, side panel with the tabs Tickets, Mail,
Handbook and Dossier, the large terminal, toasts and the key-hint footer
(`apps/ui/src/screens/game-screen.tsx`). Visitor mode: Operate. The start screen, promotions and
the chapter map are scenes of the same world and get their own briefs when they are built
(ROADMAP M4.D2, M4.D6, M4.D8).

## Audience and task

IT apprentices and complete beginners (see `PRODUCT.md`) read a ticket, work in the terminal,
take hints and follow their progress. Played in long sessions, evenings or before exams, mostly
on a Windows PC in fullscreen. Important states: an active ticket with steps, a new incident, a
new mail toast, a hint shown, a ticket solved, a rank-up.

## Direction contract

THESIS: Gnomefield is a place, and the player lights it up: every solved ticket switches on a
window of the company building. Refuses the category default of charcoal rounded cards with one
accent and a neon terminal, and the earlier flat label-tape screens.

OWN-WORLD: Night-indigo grounds and panels; paper objects with dark ink (ticket clipboard,
toasts, primary button) with soft offset shadows; lamp amber as the player's light; tab edges
in the four kind-of-work colours; the terminal inside a monitor bezel with Debian's prompt
colours; key caps with an under-edge; flat-vector illustrations whose colours are tokens.

STORY: The player sees at a glance which ticket is active, what kind each item is and where
they are (chapter, ticket, time, host). Solving a ticket feels like a small win at Gnomefield,
and the lit building shows how far they have come.

FIRST VIEWPORT: 96 px top bar: product name and guide words (chapter, ticket n of m) left, the
building strip with one window per ticket of the chapter in the middle, time, host and the rank
with XP right. 432 px side panel: tabs with a 3 px top edge in their kind's colour, the paper
clipboard with ticket rows (solved ones stamped "done", the active one outlined in lamp amber),
the active ticket's text, step boxes and the reward line. The terminal fills the rest inside its
bezel at 16 px JetBrains Mono. Toasts ease in at the terminal's bottom right. 48 px footer with
key caps.

FORM: Gnomefield at Night, the company building as a cut-away dollhouse, position 3 of 7 on the
grounded list. seed:aaba2bc6ee908ec5

Signature interaction: on a solved ticket the "done" stamp lands, XP count up, and the ticket's
window in the building strip lights up; the toast eases in. Motion grammar of `DESIGN.md`:
reward moments up to 700 ms, ease-ins up to 420 ms, idle loops only inside illustrations;
nothing moves in the terminal; "reduce motion" shows every end state at once.

Raises kept from the declined challengers: solved tickets stay and are stamped (ticket wallet);
chapter progress as tabs whose length shows the real extent (manual tab board); steps as fixed
boxes filled when done (timetable slide rack); panels stay put while their content changes
(developer console); on scene screens the illustration is the only large colour field (title
wall).

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Unresolved decisions

- Whether the logo's prompt orange moves to lamp amber (ADR 0088): ROADMAP M4.D2.
- A display face for scenes and big moments.
- The values of the new tokens in the colour schemes (retro CRT, Solarized, high contrast),
  including the illustration tokens.
