// @vitest-environment jsdom
// Guards the scene rules of DESIGN.md and ADR 0134 for the office scene: it is hidden from screen
// readers, it writes no colour of its own, every class it uses is styled, and its idle loops stop
// with "reduce motion".
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";

import { readCssRules } from "../css-rules";
import stylesCss from "../styles.css?raw";
import { OfficeScene } from "./office-scene";

const styleRules = readCssRules(stylesCss);

/** The SVG attributes that would give a shape a colour of its own. */
const COLOUR_ATTRIBUTES = ["fill", "stroke", "color", "stop-color", "style", "opacity"];

function renderScene(): SVGSVGElement {
  const { container } = render(<OfficeScene className="start-screen__scene" />);
  const svg = container.querySelector("svg");
  if (svg === null) {
    throw new Error("The scene rendered no SVG.");
  }
  return svg;
}

afterEach(() => {
  cleanup();
});

describe("OfficeScene", () => {
  test("is hidden from screen readers and cannot take the focus", () => {
    const svg = renderScene();
    expect(svg.getAttribute("aria-hidden")).toBe("true");
    expect(svg.getAttribute("focusable")).toBe("false");
  });

  test("keeps its right edge in view and fills the area it is given", () => {
    expect(renderScene().getAttribute("preserveAspectRatio")).toBe("xMaxYMid slice");
  });

  test("adds the class it is given to its own", () => {
    expect(renderScene().getAttribute("class")).toBe("scene start-screen__scene");
  });

  test("writes no colour of its own: every colour comes from a class", () => {
    const coloured = [...renderScene().querySelectorAll("*")].flatMap((element) =>
      COLOUR_ATTRIBUTES.filter((name) => element.hasAttribute(name)).map(
        (name) => `<${element.tagName} ${name}="${element.getAttribute(name) ?? ""}">`,
      ),
    );
    expect(coloured).toEqual([]);
  });

  test("uses only classes that styles.css styles", () => {
    const styled = new Set(
      styleRules.flatMap((rule) => [...rule.selector.matchAll(/\.([\w-]+)/gu)].map((m) => m[1])),
    );
    const classes = new Set(
      [...renderScene().querySelectorAll("[class]")].flatMap((element) =>
        (element.getAttribute("class") ?? "").split(/\s+/u),
      ),
    );
    classes.delete("scene");
    expect([...classes].filter((name) => !styled.has(name))).toEqual([]);
  });

  test("gives every drawn shape a fill or a stroke from a scene class", () => {
    const shapes = [
      ...renderScene().querySelectorAll("rect, circle, ellipse, polygon, polyline, path, line"),
    ];
    const bare = shapes.filter((shape) => shape.closest("[class*='scene__']") === null);
    expect(shapes.length).toBeGreaterThan(0);
    expect(bare.map((shape) => shape.outerHTML)).toEqual([]);
  });
});

describe("the scene styles", () => {
  const sceneRules = styleRules.filter((rule) => rule.selector.includes(".scene__"));

  test("read only scene colour tokens for their colours", () => {
    const colours = sceneRules.flatMap((rule) =>
      ["fill", "stroke"]
        .map((property) => rule.declarations.get(property))
        .filter((value): value is string => value !== undefined && value !== "none"),
    );
    expect(colours.length).toBeGreaterThan(0);
    expect(colours.filter((value) => !/^var\(--color-scene-[\w-]+\)$/u.test(value))).toEqual([]);
  });

  test("run every idle loop and its rhythm on the idle duration, which reduce motion stops", () => {
    const timed = sceneRules.flatMap((rule) =>
      ["animation", "animation-duration", "animation-delay"]
        .map((property) => rule.declarations.get(property))
        .filter((value): value is string => value !== undefined),
    );
    expect(timed.length).toBeGreaterThan(0);
    expect(timed.filter((value) => !value.includes("var(--motion-duration-idle)"))).toEqual([]);
  });

  test("end every idle loop in the resting state of its element", () => {
    // A stopped loop shows the element's own style; each loop's first and last keyframe must be
    // that style, so stopping it never leaves a LED dark or the penguin's eye shut.
    const keyframes = (name: string, frame: string) =>
      styleRules.find(
        (rule) =>
          rule.conditions.at(-1) === `@keyframes ${name}` &&
          rule.selector.split(/,\s*/u).includes(frame),
      )?.declarations;
    const rest = (selector: string) =>
      styleRules.find((rule) => rule.selector === selector)?.declarations;
    expect(keyframes("scene-led", "0%")?.get("opacity")).toBe("1");
    expect(keyframes("scene-led", "100%")?.get("opacity")).toBe("1");
    expect(keyframes("scene-glow", "0%")?.get("opacity")).toBe(
      rest(".scene__glow")?.get("opacity"),
    );
    expect(keyframes("scene-glow", "100%")?.get("opacity")).toBe(
      rest(".scene__glow")?.get("opacity"),
    );
    expect(keyframes("scene-blink", "0%")?.get("transform")).toBe(
      rest(".scene__eyelid")?.get("transform"),
    );
    expect(keyframes("scene-blink", "100%")?.get("transform")).toBe(
      rest(".scene__eyelid")?.get("transform"),
    );
  });
});
