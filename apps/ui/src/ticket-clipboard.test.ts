// Guards the ticket clipboard of ADR 0142 in styles.css: the ticket is a sheet of paper with paper
// ink on a board that casts the soft shadow of things on a desk, a clip holds its top edge, and
// everything printed on it (the steps, the stamp, the state of success, secondary text and the
// rules between sections) takes the paper's colours, while the next ticket below the clipboard
// keeps the panel's.
import { describe, expect, test } from "vitest";

import { readCssRules } from "./css-rules";
import stylesCss from "./styles.css?raw";

const rules = readCssRules(stylesCss);

function declarations(selector: string): ReadonlyMap<string, string> {
  const rule = rules.find((candidate) => candidate.selector === selector);
  if (rule === undefined) {
    throw new Error(`styles.css has no rule for ${selector}`);
  }
  return rule.declarations;
}

describe("the ticket clipboard", () => {
  test("lays the ticket as paper on a board with the shadow of things on a desk", () => {
    const sheet = declarations(".ticket");
    expect(sheet.get("background")).toBe("var(--color-paper)");
    expect(sheet.get("color")).toBe("var(--color-paper-ink)");
    expect(sheet.get("border-radius")).toBe("var(--radius-sheet)");
    expect(sheet.get("box-shadow")).toBe(
      "0 0 0 var(--space-1) var(--color-clipboard), var(--shadow-floating)",
    );
    expect(sheet.get("position")).toBe("relative");
  });

  test("holds the paper with a clip over its top edge", () => {
    const clip = declarations(".ticket::before");
    expect(clip.get("background")).toBe("var(--color-clip)");
    expect(clip.get("inset-block-start")).toBe("calc(-1 * var(--space-2))");
    expect(clip.get("content")).toBe('""');
    // The ticket keeps room above it, so the clip stays inside the side panel.
    expect(declarations(".ticket").get("margin-block-start")).toBe("var(--space-2)");
  });

  test("prints the steps in stamp ink, lamp on paper and muted ink", () => {
    expect(declarations(".ticket__segment--done").get("background")).toBe("var(--color-stamp-ink)");
    expect(declarations(".ticket__segment--current").get("border")).toBe(
      "var(--border-width-choice) solid var(--color-player-on-paper)",
    );
    expect(declarations(".ticket__segment--open").get("border")).toBe(
      "var(--border-width-control) solid var(--color-paper-ink-muted)",
    );
  });

  test("stamps a solved ticket in stamp ink and keeps success in the inbox", () => {
    expect(declarations(".ticket .stamp").get("color")).toBe("var(--color-stamp-ink)");
    expect(declarations(".ticket .stamp").get("border-color")).toBe("var(--color-stamp-ink)");
    expect(declarations(".stamp").get("color")).toBe("var(--color-cable-handbook)");
  });

  test("prints secondary text, success and rules in the paper's colours", () => {
    expect(declarations(".ticket__state").get("color")).toBe("var(--color-paper-ink-muted)");
    expect(declarations(".ticket .ticket__section-title").get("color")).toBe(
      "var(--color-paper-ink-muted)",
    );
    expect(declarations(".ticket .ticket__section").get("border-block-start-color")).toBe(
      "var(--color-paper-rule)",
    );
    expect(declarations(".ticket__goal--reached .ticket__goal-state").get("color")).toBe(
      "var(--color-stamp-ink)",
    );
  });

  test("leaves the next ticket below the clipboard in the panel's colours", () => {
    expect(declarations(".ticket__section-title").get("color")).toBe("var(--color-text-muted)");
    expect(declarations(".ticket__section").get("border-block-start")).toBe(
      "var(--border-width-rule) solid var(--color-rule)",
    );
  });
});
