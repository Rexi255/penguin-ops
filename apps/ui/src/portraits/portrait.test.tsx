// @vitest-environment jsdom
// Guards the portraits of ADR 0144: one per story character, each hidden from screen readers,
// drawn only with the scene classes, so that it writes no colour of its own and the colour schemes
// swap it, and sized on the character cell.
import { CHARACTERS } from "@penguin-ops/content";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";

import { readCssRules } from "../css-rules";
import stylesCss from "../styles.css?raw";
import { Portrait, PORTRAIT_SUBJECTS, type PortraitSubject } from "./portrait";

const styleRules = readCssRules(stylesCss);

const COLOUR_ATTRIBUTES = ["fill", "stroke", "color", "stop-color", "style", "opacity"];

function renderPortrait(character: PortraitSubject, size?: "small" | "large"): SVGSVGElement {
  const { container } = render(
    size === undefined ? (
      <Portrait character={character} />
    ) : (
      <Portrait character={character} size={size} />
    ),
  );
  const svg = container.querySelector("svg");
  if (svg === null) {
    throw new Error("The portrait rendered no SVG.");
  }
  return svg;
}

afterEach(() => {
  cleanup();
});

describe.each(PORTRAIT_SUBJECTS)("the portrait of %s", (character) => {
  test("is hidden from screen readers and cannot take the focus", () => {
    const svg = renderPortrait(character);
    expect(svg.getAttribute("aria-hidden")).toBe("true");
    expect(svg.getAttribute("focusable")).toBe("false");
    expect(svg.getAttribute("data-character")).toBe(character);
  });

  test("writes no colour of its own and draws every shape with a styled scene class", () => {
    const svg = renderPortrait(character);
    const shapes = [...svg.querySelectorAll("rect, circle, ellipse, polygon, path, line")];
    expect(shapes.length).toBeGreaterThan(5);
    const coloured = shapes.flatMap((shape) =>
      COLOUR_ATTRIBUTES.filter((name) => shape.hasAttribute(name)),
    );
    expect(coloured).toEqual([]);
    const styled = new Set(
      styleRules.flatMap((rule) => [...rule.selector.matchAll(/\.([\w-]+)/gu)].map((m) => m[1])),
    );
    const classes = shapes.map((shape) => shape.getAttribute("class") ?? "");
    expect(classes.filter((name) => !name.startsWith("scene__") || !styled.has(name))).toEqual([]);
  });
});

describe("Portrait", () => {
  test("draws each character and the penguin differently", () => {
    const drawings = PORTRAIT_SUBJECTS.map((character) => {
      const markup = renderPortrait(character).innerHTML;
      cleanup();
      return markup;
    });
    expect(new Set(drawings).size).toBe(PORTRAIT_SUBJECTS.length);
  });

  test("has a subject for every story character and the penguin", () => {
    expect(PORTRAIT_SUBJECTS).toEqual([...CHARACTERS, "penguin"]);
  });

  test("is small next to a sender unless it is asked to be large", () => {
    expect(renderPortrait("kai").getAttribute("class")).toBe("portrait portrait--small");
    cleanup();
    expect(renderPortrait("herbert", "large").getAttribute("class")).toBe(
      "portrait portrait--large",
    );
  });

  test("is two cells small, three cells medium and four cells large", () => {
    const size = (selector: string) =>
      styleRules.find((rule) => rule.selector === selector)?.declarations.get("inline-size");
    expect(size(".portrait--small")).toBe("calc(var(--cell-block) * 2)");
    expect(size(".portrait--medium")).toBe("calc(var(--cell-block) * 3)");
    expect(size(".portrait--large")).toBe("calc(var(--cell-block) * 4)");
  });
});
