import { expect, test } from "vitest";

import { testShell } from "./test-shell";
import { colon, falseCommand, trueCommand } from "./true-false";

const run = testShell([colon, trueCommand, falseCommand]);

test.each([
  ["true", 0],
  ["true --help x", 0],
  ["false", 1],
  ["false --version", 1],
  [":", 0],
  [": > file", 0],
  ["false || true", 0],
  ["true && false", 1],
])("%s has the exit status %i and writes nothing", (input, status) => {
  expect(run(input)).toMatchObject({ out: "", err: "", status, notice: undefined });
});
