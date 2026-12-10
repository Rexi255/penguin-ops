// @vitest-environment jsdom
// Tests of the building strip (ADR 0138): one window per ticket of the chapter, lit when solved,
// hidden from screen readers, and the reward moment only for windows of the same chapter that
// light up while the strip is on screen.
import type { ChapterProgress } from "@penguin-ops/gameplay";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";

import { BuildingStrip, stripWidth } from "./building-strip";

afterEach(() => {
  cleanup();
});

function strip(chapterId: string, chapter: ChapterProgress) {
  return <BuildingStrip chapterId={chapterId} chapter={chapter} />;
}

function windows(container: HTMLElement) {
  return [...container.querySelectorAll("[data-window]")].map((window) =>
    window.getAttribute("data-window"),
  );
}

function lighting(container: HTMLElement) {
  return [...container.querySelectorAll(".building__window")].map((window) =>
    window.classList.contains("building__window--lighting"),
  );
}

describe("BuildingStrip", () => {
  test("draws one window per ticket, lit when solved, and hides the picture", () => {
    const { container } = render(strip("tidying-up", { solved: 2, count: 3 }));
    expect(windows(container)).toEqual(["lit", "lit", "dark"]);
    const svg = container.querySelector("svg");
    expect(svg?.getAttribute("aria-hidden")).toBe("true");
    expect(svg?.getAttribute("viewBox")).toBe(`0 0 ${String(stripWidth(3))} 24`);
  });

  test("shows the windows lit before it appeared without a moment", () => {
    const { container } = render(strip("tidying-up", { solved: 2, count: 3 }));
    expect(lighting(container)).toEqual([false, false, false]);
    expect(container.querySelector(".building__halo")).toBeNull();
  });

  test("lights the window of a ticket solved while it is on screen, once", () => {
    const view = render(strip("tidying-up", { solved: 1, count: 3 }));
    view.rerender(strip("tidying-up", { solved: 2, count: 3 }));
    expect(windows(view.container)).toEqual(["lit", "lit", "dark"]);
    expect(lighting(view.container)).toEqual([false, true, false]);
    expect(view.container.querySelectorAll(".building__halo")).toHaveLength(1);
    // The next solved ticket lights only its own window.
    view.rerender(strip("tidying-up", { solved: 3, count: 3 }));
    expect(lighting(view.container)).toEqual([false, false, true]);
  });

  test("shows another chapter's floor without a moment", () => {
    const view = render(strip("first-day", { solved: 1, count: 1 }));
    view.rerender(strip("tidying-up", { solved: 2, count: 3 }));
    expect(windows(view.container)).toEqual(["lit", "lit", "dark"]);
    expect(lighting(view.container)).toEqual([false, false, false]);
  });

  test("shows fewer solved tickets without a moment", () => {
    const view = render(strip("tidying-up", { solved: 2, count: 3 }));
    view.rerender(strip("tidying-up", { solved: 0, count: 3 }));
    expect(windows(view.container)).toEqual(["dark", "dark", "dark"]);
    view.rerender(strip("tidying-up", { solved: 0, count: 3 }));
    expect(lighting(view.container)).toEqual([false, false, false]);
  });

  test("draws nothing for a chapter without tickets", () => {
    const { container } = render(strip("empty", { solved: 0, count: 0 }));
    expect(container.querySelector("svg")).toBeNull();
  });
});

describe("stripWidth", () => {
  test("grows by a window and a gap per ticket", () => {
    expect(stripWidth(1)).toBe(20);
    expect(stripWidth(3)).toBe(48);
  });
});
