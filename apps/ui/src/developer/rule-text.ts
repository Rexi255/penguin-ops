// A check rule as the level file writes it (docs/LEVEL-AUTHORING.md), for the developer bench's
// view of the rules (ADR 0127): `file_exists: ~/notes.txt`, `file_contains: [~/a.txt, "x"]`.
// `all`, `any` and `not` give only their name; the bench lists the rules inside them below it.
// Texts and patterns are quoted as JSON strings, so that spaces and line breaks show.

import type { Rule } from "@penguin-ops/engine";

export function ruleText(rule: Rule): string {
  switch (rule.kind) {
    case "cwd_is":
    case "exists":
    case "file_exists":
    case "dir_exists":
      return `${rule.kind}: ${rule.path}`;
    case "file_contains":
      return `file_contains: [${rule.path}, ${JSON.stringify(rule.text)}]`;
    case "same_content":
      return `same_content: [${rule.paths[0]}, ${rule.paths[1]}]`;
    case "output_contains":
      return `output_contains: ${JSON.stringify(rule.text)}`;
    case "output_matches":
      return `output_matches: ${JSON.stringify(rule.pattern)}`;
    case "game_output":
      return `game_output: ${rule.output}`;
    case "all":
    case "any":
    case "not":
      return `${rule.kind}:`;
  }
}
