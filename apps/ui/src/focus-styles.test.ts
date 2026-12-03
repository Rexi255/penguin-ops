// Checks the stylesheet's rules that keep the keyboard focus visible (ROADMAP M3.14, ADR 0122)
// and the rules of the game screen's compact layout (ADR 0124). jsdom lays nothing out and knows no
// `:focus-visible`, so the keyboard-only tests prove where the focus goes and these rules prove that
// it shows there; the end-to-end tests check the ring in the real window.
import { describe, expect, test } from "vitest";

import { type CssRule, readCssRules } from "./css-rules";
import stylesCss from "./styles.css?raw";

const rules = readCssRules(stylesCss);

/** The rule with exactly `selector`, outside any at-rule. Throws if there is none. */
function ruleOf(selector: string): CssRule {
  const rule = rules.find((entry) => entry.selector === selector && entry.conditions.length === 0);
  if (rule === undefined) {
    throw new Error(`styles.css has no rule "${selector}".`);
  }
  return rule;
}

/** Whether `value` of the `outline` property draws no outline. */
function removesOutline(value: string): boolean {
  return /^(?:none|0)\b/u.test(value) || value.includes("transparent");
}

describe("the visible focus", () => {
  test("rings every element that has the keyboard focus", () => {
    const declarations = ruleOf(":focus-visible").declarations;
    expect(declarations.get("outline")).toBe("var(--border-width-focus) solid var(--color-focus)");
    expect(declarations.get("outline-offset")).toBe("var(--focus-offset)");
  });

  test("rings the cards and choices around their visually hidden inputs", () => {
    for (const selector of [
      ".mode-card:has(.mode-card__input:focus-visible)",
      ".choice:has(.choice__input:focus-visible)",
    ]) {
      expect(ruleOf(selector).declarations.get("outline")).toBe(
        "var(--border-width-focus) solid var(--color-focus)",
      );
    }
  });

  test("never takes the ring away, except from the terminal's cursor, which is filled instead", () => {
    const removing = rules.filter((rule) => {
      const outline = rule.declarations.get("outline");
      return outline !== undefined && removesOutline(outline);
    });
    expect(removing.map((rule) => rule.selector)).toEqual([".terminal__cursor:focus-within"]);
    const cursor = ruleOf(".terminal__cursor:focus-within").declarations;
    expect(cursor.get("background")).toBe("var(--color-terminal-cursor)");
    expect(cursor.get("color")).toBe("var(--color-surface-terminal)");
    expect(rules.some((rule) => rule.declarations.get("outline-style") === "none")).toBe(false);
  });
});

describe("the compact layout", () => {
  test("starts below 90 cells, which grow with the font size", () => {
    const probe = ruleOf(".game-screen__layout-probe").declarations;
    expect(probe.get("inline-size")).toBe("calc(var(--cell-inline) * 90)");
    // Fixed, so that a probe wider than the window adds no scroll bar.
    expect(probe.get("position")).toBe("fixed");
    expect(probe.get("visibility")).toBe("hidden");
  });

  test("gives the terminal the whole width and puts the side panel in its place", () => {
    const frame = ruleOf('.game-screen__frame[data-layout="compact"]').declarations;
    expect(frame.get("grid-template-columns")).toBe("minmax(0, 1fr)");
    expect(frame.get("grid-template-areas")).toBe('"top-bar" "terminal" "footer"');
    expect(
      ruleOf(
        '.game-screen__frame[data-layout="compact"] > .game-screen__side-panel',
      ).declarations.get("grid-area"),
    ).toBe("terminal");
  });

  test("hides the part that is inert", () => {
    expect(
      ruleOf('.game-screen__frame[data-layout="compact"] > [inert]').declarations.get("visibility"),
    ).toBe("hidden");
  });

  test("lets the key hints wrap, each in one piece", () => {
    expect(ruleOf(".game-screen__footer").declarations.get("flex-wrap")).toBe("wrap");
    expect(ruleOf(".key-hint").declarations.get("white-space")).toBe("nowrap");
  });

  test("lets the toasts scroll inside the terminal's area instead of covering the footer", () => {
    const toasts = ruleOf(".toasts").declarations;
    expect(toasts.get("max-block-size")).toBe("calc(100% - var(--space-4) * 2)");
    expect(toasts.get("overflow-y")).toBe("auto");
  });
});
