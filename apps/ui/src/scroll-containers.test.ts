// Every element that scrolls or clips its content is the containing block of its absolutely
// positioned descendants. The visually hidden texts (`.visually-hidden`) are positioned absolutely;
// without a positioned ancestor inside the scrolling panel they are placed relative to the page,
// are not clipped by the panel, and a text far down the panel's content makes the page itself
// higher than the window: the page then scrolls and cuts off the top bar (found by the screenshot
// tests, ROADMAP M3.15). jsdom lays nothing out, so the rules of the stylesheet are checked.
import { describe, expect, test } from "vitest";

import { readCssRules } from "./css-rules";
import stylesCss from "./styles.css?raw";

const rules = readCssRules(stylesCss);

const OVERFLOW_PROPERTIES = ["overflow", "overflow-x", "overflow-y", "overflow-block"] as const;

/** Whether an `overflow` value makes the element a scroll container that clips its content. */
function scrolls(value: string): boolean {
  return value.split(/\s+/u).some((part) => ["auto", "scroll", "hidden"].includes(part));
}

/** The selectors of the rules that make an element scroll or clip without positioning it. */
function unpositionedScrollContainers(css: string): string[] {
  return readCssRules(css)
    .filter((rule) =>
      OVERFLOW_PROPERTIES.some((property) => {
        const value = rule.declarations.get(property);
        return value !== undefined && scrolls(value);
      }),
    )
    .filter((rule) => {
      const position = rule.declarations.get("position");
      return position === undefined || position === "static";
    })
    .map((rule) => rule.selector);
}

describe("scroll containers", () => {
  test("the stylesheet has scroll containers to check", () => {
    const containers = rules.filter((rule) =>
      OVERFLOW_PROPERTIES.some((property) => rule.declarations.has(property)),
    );
    expect(containers.map((rule) => rule.selector)).toContain(".side-panel__panel");
  });

  test("are the containing block of their visually hidden texts", () => {
    expect(unpositionedScrollContainers(stylesCss)).toEqual([]);
  });

  test("are found when they scroll or clip without a position", () => {
    expect(
      unpositionedScrollContainers(`
        .a { overflow-y: auto; }
        .b { overflow: hidden scroll; }
        .c { position: static; overflow-x: scroll; }
        .d { position: relative; overflow-y: auto; }
        .e { overflow-wrap: anywhere; }
        .f { overflow: visible; }
      `),
    ).toEqual([".a", ".b", ".c"]);
  });
});
