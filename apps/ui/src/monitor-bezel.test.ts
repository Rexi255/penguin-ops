// Guards the monitor bezel of ADR 0141 in styles.css: the terminal's area is framed by the bezel
// with its hairline edge and soft shadow, clips the rounded screen as the containing block of its
// hidden texts, and gives the terminal half a cell of padding, so that bezel and gap take about
// the width that the padding gave up; the compact layout narrows the gap.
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

describe("the monitor bezel", () => {
  test("frames the terminal's area with an edge and the shadow of things on a desk", () => {
    const bezel = declarations(".game-screen__terminal");
    expect(bezel.get("border")).toBe("var(--space-1) solid transparent");
    expect(bezel.get("border-radius")).toBe("var(--radius-bezel)");
    expect(bezel.get("box-shadow")).toBe(
      "0 0 0 var(--border-width-rule) var(--color-rule), var(--shadow-floating)",
    );
    expect(bezel.get("overflow")).toBe("hidden");
    expect(bezel.get("position")).toBe("relative");
  });

  test("is brushed metal: grain over the bezel, a sheen on its top edge (ADR 0151, ADR 0152)", () => {
    const background = declarations(".game-screen__terminal").get("background") ?? "";
    expect(background).toContain(
      "linear-gradient(var(--color-surface-terminal), var(--color-surface-terminal)) padding-box",
    );
    expect(background).toContain(
      "repeating-linear-gradient(transparent 0 2px, var(--color-bezel-grain) 2px 3px) border-box",
    );
    expect(background).toContain(
      "linear-gradient(var(--color-bezel-sheen) 0 var(--space-1), var(--color-bezel) 0) border-box",
    );
  });

  test("keeps the terminal's columns by halving its padding", () => {
    expect(declarations(".game-screen__terminal").get("margin")).toBe("var(--space-2)");
    expect(declarations(".terminal").get("padding-inline")).toBe("var(--space-2)");
  });

  test("stands only a quarter cell off the areas in the compact layout", () => {
    expect(
      declarations('.game-screen__frame[data-layout="compact"] > .game-screen__terminal').get(
        "margin",
      ),
    ).toBe("var(--space-1)");
  });
});
