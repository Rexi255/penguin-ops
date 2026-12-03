// @vitest-environment jsdom
// Tests of the compact layout's rule (ADR 0124): a game screen narrower than its probe is compact,
// one not measured yet is not, and without ResizeObserver the hook measures once.
import { cleanup, render, screen } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, describe, expect, test, vi } from "vitest";

import { isCompactLayout, useCompactLayout } from "./compact-layout";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("isCompactLayout", () => {
  test("is compact below the probe's width", () => {
    expect(isCompactLayout(899.5, 900)).toBe(true);
    expect(isCompactLayout(480, 1728)).toBe(true);
  });

  test("is wide at and above the probe's width", () => {
    expect(isCompactLayout(900, 900)).toBe(false);
    expect(isCompactLayout(1920, 864)).toBe(false);
  });

  test("stays wide while the frame or the probe is not measured", () => {
    expect(isCompactLayout(0, 900)).toBe(false);
    expect(isCompactLayout(800, 0)).toBe(false);
    expect(isCompactLayout(0, 0)).toBe(false);
  });
});

/** A frame and a probe with the hook's answer as text. */
function Probe() {
  const frame = useRef<HTMLDivElement>(null);
  const probe = useRef<HTMLDivElement>(null);
  const compact = useCompactLayout(frame, probe);
  return (
    <>
      <div ref={probe} className="probe" />
      <div ref={frame} className="frame">
        {compact ? "compact" : "wide"}
      </div>
    </>
  );
}

describe("useCompactLayout", () => {
  test("measures once without ResizeObserver", () => {
    vi.stubGlobal("ResizeObserver", undefined);
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement,
    ) {
      return DOMRect.fromRect({ width: this.classList.contains("frame") ? 600 : 864 });
    });
    render(<Probe />);
    expect(screen.getByText("compact")).toBeDefined();
  });

  test("is wide while jsdom lays nothing out", () => {
    render(<Probe />);
    expect(screen.getByText("wide")).toBeDefined();
  });
});
