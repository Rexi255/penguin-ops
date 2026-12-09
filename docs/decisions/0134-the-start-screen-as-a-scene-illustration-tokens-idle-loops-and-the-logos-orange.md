# 0134. The start screen as a scene: illustration tokens, idle loops and the logo's orange

- Status: Accepted
- Date: 2026-12-09
- Supersedes: –

## Context

ADR 0133 chose "Gnomefield at Night" as the visual world, and ROADMAP M4.D2 turns the start
screen into its first scene: the IT office of Gnomefield at night, with the server rack whose
LEDs blink, garden gnomes, the coffee machine with its IP address, the printer and the penguin
at its desk, and the menu on the left over the darkened edge of the scene. The approved mockup
is `docs/mockups/design-direction.html`.

The first scene sets the pattern for every later one (promotions, the chapter map, the building
strip), so it has to answer how a picture fits the token rules of ADR 0082 and the colour
schemes of ADR 0111, how its idle loops obey "reduce motion" (ADR 0110), and how it holds at
the smallest window (960 × 600) and the largest font size. Two questions of ADR 0133 were left
for M4.D2: whether the logo's prompt orange gives way to lamp amber, and which display face the
scenes use.

M4.D2 is split in two. M4.D2a, recorded here, builds the scene, its tokens and the layout. M4.D2b
adds "Continue" for the last save as a paper button, which needs a focus ring that meets 3:1 on
paper.

## Decision

- **A scene is an inline SVG React component** (`apps/ui/src/scenes/`), flat shapes without
  outlines, hidden from screen readers (`aria-hidden`, not focusable). It writes no colour:
  every shape carries a class in `styles.css` whose fill or stroke reads a `--color-scene-*`
  token. A test renders the scene and fails on any colour attribute, on a class that
  `styles.css` does not style, and on a scene rule whose colour is not a scene token.
- **Illustration colours are decorative tokens.** The 17 `--color-scene-*` tokens (walls, floor,
  trim, sky, dark, device, furniture, wood, paper, lamp, screen, moss, gnome hat, coat, skin)
  are listed in `DECORATIVE_COLOR_TOKENS`: they have no contrast minimum, because no text sits
  on the colourful parts of a scene. Every colour scheme redefines them; high contrast flattens
  the scene to greys with a few clear accents.
- **Text over a scene stands on the plain ground.** A shade lays `--color-surface-ground` over
  the scene's left edge, solid for 40 columns and fading out by column 72, so the menu keeps the
  contrast pairs it already has. The scene is anchored at its right edge (`xMaxYMid slice`).
  Below a width of 45rem, measured with a container query so that the game's font size counts,
  the scene and the shade are not drawn and the menu stands alone.
- **Idle loops run on one token.** `--motion-duration-idle` (4 s) drives the LEDs, the monitor's
  glow and the penguin's blink; each loop derives its own rhythm from it with `calc()`. "Reduce
  motion" sets it to 0ms like every other duration. Every loop starts and ends in the resting
  style of its element, so a stopped loop shows the scene at rest; a test checks it.
- **The logo keeps its prompt orange.** The orange is the brand and stays in the logo files;
  lamp amber is the player's light inside the game and does not replace it.
- **The display face stays Inter 600 for now.** A separate display face needs its own licence
  check and decision; scenes and big moments use Inter until a later package shows a need.
- The start screen gets a tagline under the logo, "IT department, Gnomefield GmbH", and the
  coffee machine's sticker reads `10.0.4.2`.

## Alternatives considered

- **SVG files imported as images:** an `<img>` cannot read CSS variables, so the colour schemes
  could not swap the scene; inlining the file as HTML would bypass React and the tests.
- **Canvas or WebGL:** ruled out by `DESIGN.md` (light on older PCs, no text alternative needed,
  CSS animation suffices).
- **Colours as SVG attributes with `var()`:** support in presentation attributes is uneven, and
  the stylesheet tests would not see the colours.
- **Switching the grounds to night indigo now:** it would redraw every screen and every approved
  screenshot and pull M4.D3 to M4.D7 into this package. The start screen's ground keeps the
  current `--color-surface-ground` until the workplace is rebuilt.
- **`animation: none` under reduce motion:** the reduce-motion rules only zero durations and turn
  effects off (ADR 0110, ADR 0112); a duration token keeps that one mechanism.
- **Lamp amber in the logo:** it would change the brand files, the app icons and the social
  preview for a colour the Light Rule reserves for the player's progress.

## Consequences

- Later scenes reuse the pattern: a component in `apps/ui/src/scenes/`, classes in `styles.css`,
  scene tokens in every scheme. New shapes may need new scene tokens, each defined four times.
- The start screen's approved screenshots and the styleguide page's (which lists every token)
  change; they come from CI's Linux run (ADR 0125).
- In a narrow window the start screen loses its picture; that is accepted, because the menu
  must stay readable.
- Until M4.D3 to M4.D7 change the grounds, the scene fades into today's rack-black ground
  instead of night indigo.
