# 0146. The promotion as a full-screen moment that prints a badge

- Status: Accepted
- Date: 2026-12-14
- Supersedes: [0120](0120-promotions-as-a-card-over-the-game-in-story-mode-and-a-toast-in-sandbox-mode.md)
  (only the look of the card in Story mode)

## Context

ROADMAP M4.D6 asks for the save slots as employee badges (M4.D6a, ADR 0145) and for the
promotion as a full-screen moment in which a new badge prints (M4.D6b). Until now a promotion in
Story mode was a floating card over the game (ADR 0120): "Promotion" and the new rank on tape,
Herbert Zwerg (ADR 0144), the text and "Back to work". `DESIGN.md` ("Gnomefield at Night", ADR
0133) counts promotions among the scenes where the game looks like a game and lists "a
promotion prints a new badge" among the reward moments.

The owner was asleep when this package was built and gave the go-ahead to work through the
roadmap without questions; the look waits for the owner's review.

## Decision

- **The moment covers the whole window.** The dialog keeps its role, name, description, focus
  and keys from ADR 0120, but its layer is opaque in the ground's colour and fills the window
  instead of floating over the game. A window too low for the moment scrolls it.
- **Two columns below the tapes.** The tapes stay on top. Below them, at the left, the badge
  printer prints the new badge; at the right stand Herbert Zwerg, the moment's text (at most 40
  columns wide) and the button back to work. A window narrower than both columns stacks them;
  both fit side by side in the smallest window (960 × 600).
- **The badge printer** is a machine 48 columns wide, drawn with the scene's tokens (furniture,
  trim, a moss-green light and a dark slot along its lower edge); it is decorative, so its colours
  have no contrast minimum.
- **The new badge** is the employee badge of ADR 0145: the penguin's photo, the label "New"
  ("Neu", a new UI text `promotion.badge-label`), the player's user name in the heading weight
  and the new rank on white label tape with a hairline in muted ink. It repeats the heading's
  rank and the player's own name, so the printer and the badge are hidden from screen readers.
- **Motion.** After both tapes have printed (twice `print`), the badge slides down out of the
  slot over the length of a reward moment (`reward`, 700 ms) with its easing. "Reduce motion"
  shows it at once, through the motion tokens.
- **Screenshot tests.** `game-promotion` changes, and the new scene `small-promotion` shows the
  moment in the smallest window.

## Alternatives considered

- **Keep the floating card and add the badge to it:** the card would grow past the smallest
  window's height, and the moment would still look like a dialog rather than a scene.
- **Draw the whole night office behind the moment:** the scene's colours have no contrast
  minimum, so text could not stand on it; the office stays the start screen's picture.
- **Read the badge to screen readers:** it repeats the heading and the player's own name.

## Consequences

- The approved screenshots of the promotion change, and eight new ones show it in the smallest
  window; CI draws them (ADR 0125).
- M4.3 moves the trainee promotion to `tidying-up` and gives Herbert a new text; the moment
  itself stays.
- The badge shows the user name; once the player has a face or a display name of their own, the
  badge can show it.
