// Tells how the element with the keyboard focus shows it in the app window (ROADMAP M3.14,
// ADR 0122), so that a test can prove that the focus is visible: the focus ring of `:focus-visible`
// around the element, or around the card of a visually hidden radio button or checkbox, or the
// terminal's filled cursor, which takes the place of the ring in the input line (ADR 0101).
import type { Page } from "@playwright/test";

/**
 * `ring` or `cursor` when the focus shows, otherwise a sentence that says what is wrong, so that a
 * failing test names it.
 */
export async function focusIndicator(page: Page): Promise<string> {
  return page.evaluate(() => {
    const active = document.activeElement;
    if (!(active instanceof HTMLElement) || active === document.body) {
      return "No element has the focus.";
    }
    const name = active.outerHTML.slice(0, 120);
    if (!active.matches(":focus-visible")) {
      return `The focus is not visible (:focus-visible) on ${name}`;
    }
    const cursor = active.closest(".terminal__cursor");
    const shown = cursor ?? active.closest(".mode-card, .choice") ?? active;
    if (!shown.checkVisibility({ visibilityProperty: true })) {
      return `The focus is on an element that is not shown: ${name}`;
    }
    const style = getComputedStyle(shown);
    if (cursor !== null) {
      return style.backgroundColor === "rgba(0, 0, 0, 0)"
        ? `The terminal's cursor is not filled around ${name}`
        : "cursor";
    }
    return style.outlineStyle !== "none" && Number.parseFloat(style.outlineWidth) > 0
      ? "ring"
      : `No focus ring around ${name}`;
  });
}
