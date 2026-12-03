# 0116. Toasts for new mail over the terminal that never take the focus

- Status: Accepted
- Date: 2026-12-03
- Supersedes: –

## Context

ADR 0020 says that notifications such as new mail appear as small toasts and never interrupt
typing. DESIGN.md makes a new mail print out as a strip of label tape, the only thing that moves
on its own, and gives typed toasts the cable colour of their kind of work. M3.11a (ADR 0115)
delivers mails after every change of the progress, but the only sign of a new mail is the number
on the mail tab, which a player who looks at the terminal does not see. ROADMAP M3.11b needs
answers to five questions: which mails get a toast, where it appears, how a screen reader learns
of it, how long it stays, and whether it plays a sound.

## Decision

- **Which mails:** every mail that arrives while the game screen is open gets a toast, the
  welcome mail of a new game included. The mails of the save the screen starts with arrived
  before and get none, so resuming a game is quiet.
- **Where and how it looks:** a stack over the top right corner of the terminal, in the
  terminal's grid area, newest first, at most three toasts (`MAX_TOASTS`); a fourth pushes out
  the oldest. A toast is a floating card on the panel surface with the floating shadow: a strip
  of violet mail tape with the mail icon and "New mail" in tape ink, the sender in the muted
  colour and the subject in bold. It prints out from left to right at the label maker's speed
  (480 ms, linear); "reduce motion" shows it at once. Clicks between the toasts reach the
  terminal.
- **Never the focus:** a toast never takes the focus, so the player keeps typing. Its two
  buttons are in the tab order after the footer: the toast itself opens the mail, and a close
  button named "Dismiss" and described by the toast removes it.
- **Opening a mail:** the toast opens the mail in the Mail tab, marks it read and gives the
  mail's heading the focus. Opening a mail in any way removes its toast. When a toast goes away
  while it has the focus, the terminal gets the focus.
- **Screen readers:** the stack is a region named "Notifications" that is a polite live region
  for additions only, so a new toast is announced without moving the focus and a toast that goes
  away is not.
- **How long it stays:** eight seconds (`TOAST_DURATION_MS`). The time stops while the pointer
  or the focus is on the toast or the pause menu is open, and starts again in full after
  (WCAG 2.2.1). The mail stays in the Mail tab with the unread count, so a toast that goes away
  loses nothing.
- **Sound:** a new mail plays the notification (ADR 0113), unless the change that delivered it
  already played a sound of the open ticket, such as the fanfare of the solved ticket that sent
  it; one moment plays one sound.

## Alternatives considered

- **Toasts at the bottom right:** they would cover the terminal's prompt, where the player types.
- **A toast that takes the focus or a dialog:** interrupts typing, which ADR 0020 forbids.
- **`role="status"` for the stack:** the ticket panel already has the screen's status region; a
  second one makes "the status" ambiguous for tests and assistive technology, and a named region
  lets screen reader users jump to the toasts.
- **Toasts that stay until dismissed:** they pile up over the terminal while the player works.
- **No toast for the welcome mail of a new game:** the first mail is the best moment to show the
  player that mail exists.

## Consequences

- The game screen has a second place where the focus can land; the end-to-end tests see the
  welcome toast after a new game starts.
- Toasts for other news (a new ticket, a rank, an achievement in M3.12) can use the same stack
  and tape with the cable colour of their kind of work.
- The toasts have no screenshot tests yet; M3.15 adds them with the other screens.
