import { describe, expect, test } from "vitest";

import { actionTitle, type PlayAction, PlayFileError, parsePlayFile } from "./play-file.ts";

function play(fields: Record<string, unknown>): string {
  return JSON.stringify({ level: "first-steps", actions: ["ls"], ...fields });
}

describe("parsePlayFile", () => {
  test("fills in both languages, the first reference player and the default colour scheme", () => {
    expect(parsePlayFile(play({}))).toEqual({
      level: "first-steps",
      step: undefined,
      languages: ["en", "de"],
      player: "alice",
      colorScheme: "default",
      actions: [{ kind: "input", line: "ls" }],
    });
  });

  test("reads every field and every kind of action", () => {
    const parsed = parsePlayFile(
      play({
        step: "notes",
        languages: ["de"],
        player: "max-2",
        colorScheme: "high-contrast",
        actions: [
          "cd welcome",
          "",
          { type: "cd pro" },
          { press: "Tab" },
          { press: "Control+C" },
          { hint: true },
          { solution: 2 },
          { restart: true },
        ],
      }),
    );
    expect(parsed).toMatchObject({
      step: "notes",
      languages: ["de"],
      player: "max-2",
      colorScheme: "high-contrast",
    });
    expect(parsed.actions).toEqual([
      { kind: "input", line: "cd welcome" },
      { kind: "input", line: "" },
      { kind: "type", text: "cd pro" },
      { kind: "press", key: "Tab" },
      { kind: "press", key: "Control+C" },
      { kind: "hint" },
      { kind: "solution", number: 2 },
      { kind: "restart" },
    ]);
  });

  test.each([
    ["not JSON", "{", "the play file is not JSON"],
    ["not an object", "[]", "the play file must be a JSON object"],
    ["an unknown field", play({ levels: [] }), 'unknown field "levels"'],
    ["no level", play({ level: "" }), '"level" must be a non-empty string'],
    ["an empty step", play({ step: " " }), '"step" must be a non-empty string'],
    ["no actions", play({ actions: [] }), '"actions" must be a non-empty list'],
    ["no languages", play({ languages: [] }), '"languages" must be a non-empty list'],
    [
      "an unknown language",
      play({ languages: ["fr"] }),
      '"languages[0]" must be one of "en", "de"',
    ],
    ["a language twice", play({ languages: ["en", "en"] }), '"languages" names a language twice'],
    ["another player", play({ player: "bob" }), '"player" must be one of "alice", "max-2"'],
    ["an unknown colour scheme", play({ colorScheme: "pink" }), '"colorScheme" must be one of'],
    ["a line break in an input", play({ actions: ["ls\npwd"] }), "must not contain a line break"],
    ["two actions in one", play({ actions: [{ hint: true, restart: true }] }), "must be an input"],
    ["an unknown action", play({ actions: [{ wait: 1 }] }), 'unknown action "wait"'],
    ["an empty text to type", play({ actions: [{ type: "" }] }), "actions[0].type must be text"],
    ["an unknown key", play({ actions: [{ press: "F12" }] }), '"actions[0].press" must be one of'],
    ["a hint that is not true", play({ actions: [{ hint: 1 }] }), "actions[0].hint must be true"],
    ["solution 0", play({ actions: [{ solution: 0 }] }), "actions[0].solution must be a whole"],
    ["solution 1.5", play({ actions: [{ solution: 1.5 }] }), "actions[0].solution must be a whole"],
  ])("rejects %s", (_name, text, message) => {
    expect(() => parsePlayFile(text)).toThrow(PlayFileError);
    expect(() => parsePlayFile(text)).toThrow(message);
  });
});

describe("actionTitle", () => {
  test.each<[PlayAction, string]>([
    [{ kind: "input", line: "ls -a" }, "ls -a + Enter"],
    [{ kind: "input", line: "" }, "Enter"],
    [{ kind: "type", text: "cd pro" }, "type cd pro"],
    [{ kind: "press", key: "Tab" }, "press Tab"],
    [{ kind: "hint" }, "next hint"],
    [{ kind: "solution", number: 3 }, "auto-play solution 3"],
    [{ kind: "restart" }, "restart"],
  ])("names %j %j", (action, title) => {
    expect(actionTitle(action)).toBe(title);
  });
});
