import { describe, expect, test } from "vitest";

import {
  type PlayRun,
  SCREEN_CHANGED,
  screenshotName,
  terminalDelta,
  transcriptMarkdown,
} from "./transcript.ts";

describe("terminalDelta", () => {
  test("goes on from the input line, which the action typed into", () => {
    expect(terminalDelta("$  ", "$ ls\nprojects\n$  ")).toBe("$ ls\nprojects\n$  ");
    expect(terminalDelta("$ pwd\n/home/alice\n$  ", "$ pwd\n/home/alice\n$ ls\na\n$  ")).toBe(
      "$ ls\na\n$  ",
    );
  });

  test("is the input line alone when nothing was entered", () => {
    expect(terminalDelta("$ pwd\n/\n$  ", "$ pwd\n/\n$ cd pro ")).toBe("$ cd pro ");
  });

  test("gives the whole text after a marker when the screen did not go on", () => {
    expect(terminalDelta("$ ls\na\n$  ", "$  ")).toBe(`${SCREEN_CHANGED}$  `);
  });
});

describe("screenshotName", () => {
  test("numbers the step and names the language and the action", () => {
    expect(screenshotName(0, "en", "start")).toBe("00-en-start.png");
    expect(screenshotName(7, "de", "mkdir -p ~/a/b + Enter")).toBe("07-de-mkdir-p-a-b-enter.png");
    expect(screenshotName(12, "en", "@@@")).toBe("12-en-action.png");
  });

  test("keeps the action's words short", () => {
    const name = screenshotName(1, "en", `cat ${"very-long-name ".repeat(10)}`);
    expect(name).toMatch(/^01-en-[a-z0-9-]{1,40}\.png$/u);
    expect(name).not.toMatch(/-\.png$/u);
  });
});

describe("transcriptMarkdown", () => {
  const run: PlayRun = {
    playFile: "play/first-steps.json",
    level: "first-steps",
    step: undefined,
    language: "de",
    player: "alice",
    colorScheme: "default",
    steps: [
      {
        title: "start",
        screenshot: "00-de-start.png",
        terminal: "$  ",
        ticket: "Erste Schritte",
        rules: "# Rules",
      },
      {
        title: "echo ``` + Enter",
        screenshot: "01-de-echo-enter.png",
        terminal: "$ echo ```\n```\n$  ",
        ticket: undefined,
        rules: undefined,
      },
      {
        title: "next hint",
        screenshot: "02-de-next-hint.png",
        terminal: "",
        ticket: "Hinweis 1 von 3",
        rules: undefined,
      },
    ],
    pageErrors: [],
  };

  test("writes the run's facts, then every step with what changed", () => {
    expect(transcriptMarkdown(run)).toBe(
      [
        "# Play test: first-steps (de)",
        "",
        "- Play file: play/first-steps.json",
        "- Level: first-steps, from the beginning",
        "- Language: de, player: alice, colour scheme: default",
        "- Page errors: none",
        "",
        "## 0. start",
        "",
        "Screenshot: 00-de-start.png",
        "",
        "Terminal:",
        "",
        "```text",
        "$  ",
        "```",
        "",
        "Ticket panel:",
        "",
        "```text",
        "Erste Schritte",
        "```",
        "",
        "Rules:",
        "",
        "```text",
        "# Rules",
        "```",
        "",
        "## 1. echo ``` + Enter",
        "",
        "Screenshot: 01-de-echo-enter.png",
        "",
        "Terminal:",
        "",
        "````text",
        "$ echo ```",
        "```",
        "$  ",
        "````",
        "",
        "## 2. next hint",
        "",
        "Screenshot: 02-de-next-hint.png",
        "",
        "Terminal:",
        "",
        "```text",
        "(no change)",
        "```",
        "",
        "Ticket panel:",
        "",
        "```text",
        "Hinweis 1 von 3",
        "```",
        "",
      ].join("\n"),
    );
  });

  test("lists the page errors and names the step it started from", () => {
    const text = transcriptMarkdown({ ...run, step: "notes", pageErrors: ["boom", "bang"] });
    expect(text).toContain("- Level: first-steps, from the step notes\n");
    expect(text).toContain("- Page errors: 2\n  - boom\n  - bang\n");
  });
});
