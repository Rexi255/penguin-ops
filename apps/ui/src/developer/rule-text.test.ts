import type { Rule } from "@penguin-ops/engine";
import { describe, expect, test } from "vitest";

import { ruleText } from "./rule-text";

describe("ruleText", () => {
  test.each<[Rule, string]>([
    [{ kind: "cwd_is", path: "~/reports" }, "cwd_is: ~/reports"],
    [{ kind: "exists", path: "/tmp/x" }, "exists: /tmp/x"],
    [{ kind: "file_exists", path: "~/notes.txt" }, "file_exists: ~/notes.txt"],
    [{ kind: "dir_exists", path: "~/docs" }, "dir_exists: ~/docs"],
    [
      { kind: "file_contains", path: "~/a.txt", text: 'say "hi"\n' },
      'file_contains: [~/a.txt, "say \\"hi\\"\\n"]',
    ],
    [{ kind: "same_content", paths: ["~/a", "~/b"] }, "same_content: [~/a, ~/b]"],
    [{ kind: "output_contains", text: "disk full" }, 'output_contains: "disk full"'],
    [{ kind: "output_matches", pattern: "^\\d+$" }, 'output_matches: "^\\\\d+$"'],
    [{ kind: "game_output", output: "help-topic" }, "game_output: help-topic"],
    [{ kind: "all", rules: [] }, "all:"],
    [{ kind: "any", rules: [] }, "any:"],
    [{ kind: "not", rule: { kind: "exists", path: "~/x" } }, "not:"],
  ])("writes %j as %s", (rule, text) => {
    expect(ruleText(rule)).toBe(text);
  });
});
