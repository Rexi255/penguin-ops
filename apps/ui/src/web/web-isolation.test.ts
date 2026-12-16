// The browser version stays out of the desktop app (ADR 0168): no source file outside src/web/
// imports from it, so the app's bundle, which starts at index.html and main.tsx, never contains
// the browser's desktop.
import { describe, expect, test } from "vitest";

const appSources = import.meta.glob<string>(
  ["../**/*.{ts,tsx,css}", "!./**", "!../**/*.test.{ts,tsx}"],
  { query: "?raw", import: "default", eager: true },
);

const WEB_IMPORT = /(?:from\s+|import\s*\(?\s*|@import\s+)["'](?:\.\.?\/)+web\/[^"']*["']/;

describe("the desktop app", () => {
  test("has source files to check", () => {
    expect(Object.keys(appSources)).toContain("../main.tsx");
    expect(Object.keys(appSources)).toContain("../start-app.tsx");
  });

  test("never imports the browser version", () => {
    const offenders = Object.entries(appSources)
      .filter(([, source]) => WEB_IMPORT.test(source))
      .map(([path]) => path);
    expect(offenders).toEqual([]);
  });

  test("detects an import of the browser version", () => {
    expect(WEB_IMPORT.test('import { chooseWebHost } from "./web/web-host";')).toBe(true);
    expect(WEB_IMPORT.test('import { x } from "../web/text-store";')).toBe(true);
    expect(WEB_IMPORT.test('import { App } from "./app";')).toBe(false);
  });
});
