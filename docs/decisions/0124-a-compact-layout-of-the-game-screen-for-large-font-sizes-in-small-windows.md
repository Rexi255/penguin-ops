# 0124. A compact layout of the game screen for large font sizes in small windows

- Status: Accepted
- Date: 2026-12-03
- Supersedes: –

## Context

The font size setting scales every size of the design, the terminal's character cell included
(ADR 0110). The game screen puts the side panel, 45 columns wide but at most 45 % of the window,
next to the terminal. At 200 % in the smallest window of 960 × 600 px the whole window is only
about 50 cells wide: the side panel's tabs took three rows and the terminal had 22 columns, so
that the output of `ls -l` broke after every few words. ADR 0110 left a layout for large font sizes
in small windows to ROADMAP M3.14. The window is also short: at 200 % in 600 px it holds about 12
lines, so stacking the side panel above the terminal would leave each of them a few lines.

## Decision

- **Two layouts.** The game screen is wide while it is at least 90 cells wide, and compact below.
  The limit is written in cells (`calc(var(--cell-inline) * 90)`), so it grows with the font size:
  at 100 % every supported window is wide, and nothing changes there. Wide keeps the layout of
  ADR 0110, in which the terminal now always has at least about 44 columns. Examples: 960 px is
  compact from 120 %, 1366 px from 160 %, 1920 px never.
- **Measuring.** A hidden probe element of the stylesheet is exactly as wide as the limit; the
  game screen compares its frame with it whenever either of them changes size (a `ResizeObserver`,
  `useCompactLayout` in `apps/ui/src/screens/compact-layout.ts`) and sets `data-layout` on the
  frame, which the stylesheet reads. So the window and the font size both switch the layout, and
  the stylesheet keeps the only copy of the limit. The probe is fixed, so that it adds no scroll
  bar.
- **One area at a time.** In the compact layout the terminal fills the width between the top bar
  and the footer. The side panel takes its place when the player shows it; the part that is not
  shown is `inert` and hidden, and the side panel is then the screen's main landmark.
- **F3 and its key hint.** A new key hint "F3 Side panel" ("F3 Seitenleiste") appears in the
  footer only in the compact layout, a button with `aria-expanded` that controls the side panel.
  F3 or the button shows the side panel with the focus on its chosen tab, and the terminal again
  with the focus in the input line. F3 does nothing in the wide layout and is no key the terminal
  needs.
- **The game's ways into the side panel show it.** F1 shows the side panel with the new hint and
  gives the Tickets tab the focus, unless the side panel is shown already (then the focus stays).
  F2, the pause menu's Handbook entry and a toast show it with their usual focus. The game command
  `hint` does not: its hint is in the terminal. Opening a ticket goes back to the terminal, where
  the player plays it. A dismissed toast gives the focus to the part that is shown.
- **Esc still opens the pause menu.** It does not close the side panel, so the footer's "Esc Menu"
  stays true in both layouts.
- **Changing layouts.** A window that becomes compact shows the side panel if it has the focus,
  and the terminal otherwise, so that the focus is never in a hidden part.
- **Large font sizes in general.** The footer's key hints wrap into a second row instead of breaking
  inside a hint, and the toast stack scrolls inside the terminal's area instead of covering the
  footer (ADR 0122).

## Alternatives considered

- **Stacking the side panel above or below the terminal:** a 600 px window at 200 % holds about 12
  lines, so both would be a few lines high, and the ticket text would scroll in a slit.
- **A narrower side panel:** the window is 50 cells wide at 200 %; any split leaves one of the two
  unreadable.
- **A terminal tab next to the side panel's tabs:** the tabs are the side panel's own pattern
  (ADR 0096); a fifth tab would wrap into a second row at exactly the sizes it is meant for, and
  the terminal would change between being a landmark and a tab panel.
- **A CSS container query alone:** the stylesheet could switch the layout, but the game must know
  it too, for F3, the focus and the inert part; one measurement for both keeps them in line.
- **Esc closes the shown side panel first:** quick to learn, but the footer says "Esc Menu", and
  the key would mean two things depending on the layout.

## Consequences

- At 200 % in 960 × 600 px the terminal has about 44 columns instead of 22, and the side panel the
  whole width when it is shown.
- The screenshot tests of M3.15 should cover the compact layout with the terminal and with the side
  panel.
- Toasts float over the side panel in the compact layout, as they float over the terminal in the
  wide one; at 200 % they cover much of it until they go after eight seconds.
- The top bar's guide words can wrap into two lines at 200 % in the smallest window; the top bar
  grows with them.
