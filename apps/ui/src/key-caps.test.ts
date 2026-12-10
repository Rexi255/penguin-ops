// Guards the key caps of ADR 0140 in styles.css and tokens.css: buttons and the keys of key hints
// stand on an under-edge that disappears while they are pressed, as they sink by the edge's
// height; the paper button and the terminal's Tab hint never sink; and every press follows the
// state duration, which "reduce motion" zeroes.
import { describe, expect, test } from "vitest";

import { readCssRules, rootCustomProperties } from "./css-rules";
import stylesCss from "./styles.css?raw";
import tokensCss from "./tokens.css?raw";

const rules = readCssRules(stylesCss);
const tokens = rootCustomProperties(readCssRules(tokensCss));

function declarations(selector: string): ReadonlyMap<string, string> {
  const rule = rules.find((candidate) => candidate.selector === selector);
  if (rule === undefined) {
    throw new Error(`styles.css has no rule for ${selector}`);
  }
  return rule.declarations;
}

describe("key caps", () => {
  test("sink by exactly the height of their under-edge", () => {
    expect(tokens.get("--shadow-key")).toBe("0 0.1875rem 0 var(--color-key-edge)");
    expect(tokens.get("--key-travel")).toBe("0.1875rem");
    expect(tokens.get("--shadow-key-small")).toBe("0 0.125rem 0 var(--color-key-edge)");
    expect(tokens.get("--key-travel-small")).toBe("0.125rem");
  });

  test.each([
    [".button", ".button:active", "--shadow-key", "--key-travel"],
    [
      ".key-hint__key",
      ".key-hint:active .key-hint__key",
      "--shadow-key-small",
      "--key-travel-small",
    ],
  ])("%s stands on its edge and loses it while pressed", (rest, pressed, edge, travel) => {
    expect(declarations(rest).get("box-shadow")).toBe(`var(${edge})`);
    expect(declarations(rest).get("transition")).toMatch(
      /transform var\(--motion-duration-state\)/u,
    );
    expect(declarations(pressed).get("box-shadow")).toBe("none");
    expect(declarations(pressed).get("transform")).toBe(`translateY(var(${travel}))`);
  });

  test("never sink the paper button or the hint of the terminal's Tab", () => {
    expect(declarations(".button--paper:active").get("transform")).toBe("none");
    const tab = declarations(".key-hint--terminal:active .key-hint__key");
    expect(tab.get("transform")).toBe("none");
    expect(tab.get("box-shadow")).toBe("var(--shadow-key-small)");
  });
});
