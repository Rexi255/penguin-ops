import { join } from "node:path";

import { describe, expect, test } from "vitest";

import { headlessShellPlan, playwrightBrowsersPath } from "./plan.ts";

const browsersJson = JSON.stringify({
  browsers: [
    { name: "chromium", revision: "1255", browserVersion: "159.0.8154.6" },
    { name: "chromium-headless-shell", revision: "1255", browserVersion: "159.0.8154.6" },
    { name: "ffmpeg", revision: "1011" },
  ],
});

describe("headlessShellPlan", () => {
  test("downloads the pinned headless shell into Playwright's folder of its revision", () => {
    expect(headlessShellPlan(browsersJson, "/opt/pw-browsers")).toEqual({
      version: "159.0.8154.6",
      url: "https://storage.googleapis.com/chrome-for-testing-public/159.0.8154.6/linux64/chrome-headless-shell-linux64.zip",
      directory: join("/opt/pw-browsers", "chromium_headless_shell-1255"),
      executable: join(
        "/opt/pw-browsers",
        "chromium_headless_shell-1255",
        "chrome-headless-shell-linux64",
        "chrome-headless-shell",
      ),
    });
  });

  test("reads the version of the installed Playwright", () => {
    const plan = headlessShellPlan(
      JSON.stringify({
        browsers: [
          { name: "chromium-headless-shell", revision: "1300", browserVersion: "161.0.1.2" },
        ],
      }),
      "/b",
    );
    expect(plan.version).toBe("161.0.1.2");
    expect(plan.directory).toBe(join("/b", "chromium_headless_shell-1300"));
  });

  test.each([
    ["not a list of browsers", JSON.stringify({ browsers: {} }), "browsers.json has no list"],
    ["no object", "null", "browsers.json has no list"],
    [
      "no headless shell",
      JSON.stringify({
        browsers: [{ name: "chromium", revision: "1", browserVersion: "1.2.3.4" }],
      }),
      "names no chromium-headless-shell",
    ],
    [
      "no version",
      JSON.stringify({ browsers: [{ name: "chromium-headless-shell", revision: "1" }] }),
      "names no chromium-headless-shell",
    ],
    [
      "a version that is not four numbers",
      JSON.stringify({
        browsers: [{ name: "chromium-headless-shell", revision: "1", browserVersion: "../x" }],
      }),
      "unexpected headless shell",
    ],
    [
      "a revision that is not a number",
      JSON.stringify({
        browsers: [
          { name: "chromium-headless-shell", revision: "1/..", browserVersion: "1.2.3.4" },
        ],
      }),
      "unexpected headless shell",
    ],
  ])("fails on %s", (_case, json, message) => {
    expect(() => headlessShellPlan(json, "/b")).toThrow(message);
  });
});

describe("playwrightBrowsersPath", () => {
  test("uses PLAYWRIGHT_BROWSERS_PATH", () => {
    expect(playwrightBrowsersPath({ PLAYWRIGHT_BROWSERS_PATH: "/opt/pw" }, "/home/u")).toBe(
      "/opt/pw",
    );
  });

  test("falls back to Playwright's cache in XDG_CACHE_HOME or the home folder", () => {
    expect(playwrightBrowsersPath({ XDG_CACHE_HOME: "/c" }, "/home/u")).toBe(
      join("/c", "ms-playwright"),
    );
    expect(playwrightBrowsersPath({}, "/home/u")).toBe(join("/home/u", ".cache", "ms-playwright"));
    expect(playwrightBrowsersPath({ PLAYWRIGHT_BROWSERS_PATH: "" }, "/home/u")).toBe(
      join("/home/u", ".cache", "ms-playwright"),
    );
  });

  test("refuses the value 0, which means browsers inside node_modules", () => {
    expect(() => playwrightBrowsersPath({ PLAYWRIGHT_BROWSERS_PATH: "0" }, "/home/u")).toThrow(
      "not supported",
    );
  });
});
