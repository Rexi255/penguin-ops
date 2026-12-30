import { describe, expect, test } from "vitest";

import { parseCaseFile } from "./case-files.ts";
import { withGlibcOptionMessages } from "./cygwin.ts";
import { createRecording, parseReferenceOutput, recordedOutcome } from "./recording.ts";
import { referenceScript } from "./reference-script.ts";
import { simulate } from "./simulation.ts";

const base64 = (text: string) => Buffer.from(text, "utf8").toString("base64");

describe("parseCaseFile", () => {
  test("the first paragraph is the setup of all others", () => {
    expect(parseCaseFile("sort", "touch a\ntouch b\n\nls\n\n\ncat << E\n\ttab\nE\n")).toEqual([
      { topic: "sort", setup: "touch a\ntouch b\n", script: "ls\n" },
      { topic: "sort", setup: "touch a\ntouch b\n", script: "cat << E\n\ttab\nE\n" },
    ]);
  });

  test.each([
    ["", "needs a setup and at least one case"],
    ["touch a\n", "needs a setup and at least one case"],
    ["touch a\n\nls\n\nls\n", "has this case twice: ls"],
  ])("rejects %j", (text, message) => {
    expect(() => parseCaseFile("sort", text)).toThrow(`the case file "sort" ${message}`);
  });
});

describe("recordings", () => {
  const [first, second] = parseCaseFile("ls", "touch a\n\nls\n\nls -x\n");
  const outcome = { stdout: "ä\n", stderr: "", status: 0 };

  test("the output of the reference script", () => {
    const text = `system Debian\r\ncase 1 2 out:${base64("ä\n")} err:\nsystem bash 5.2\n`;
    expect(parseReferenceOutput(text)).toEqual({
      system: ["Debian", "bash 5.2"],
      outcomes: new Map([[1, { stdout: "ä\n", stderr: "", status: 2 }]]),
    });
    expect(() => parseReferenceOutput("oops\n")).toThrow("unexpected line: oops");
  });

  test("a case has an outcome only with its own setup and script", () => {
    if (first === undefined || second === undefined) {
      throw new Error("the case file has two cases");
    }
    const recording = createRecording(["Debian"], [first, second], (one) =>
      one === first ? outcome : undefined,
    );
    expect(recording.topics).toEqual({
      ls: { setup: "touch a\n", cases: [{ script: "ls\n", ...outcome }] },
    });
    expect(recordedOutcome(recording, first)).toEqual(outcome);
    expect(recordedOutcome(recording, second)).toBeUndefined();
    expect(recordedOutcome(recording, { ...first, setup: "touch b\n" })).toBeUndefined();
    expect(recordedOutcome(undefined, first)).toBeUndefined();
  });
});

test("the reference script numbers the cases and writes each setup once", () => {
  const cases = [
    ...parseCaseFile("ls", "touch a\n\nls\n\nls -x\n"),
    ...parseCaseFile("cat", "touch b\n\ncat b\n"),
  ];
  const script = referenceScript(cases, "C.UTF-8");
  expect(script.match(/^(?:setup|run \d+) <</gmu)).toEqual([
    "setup <<",
    "run 0 <<",
    "run 1 <<",
    "setup <<",
    "run 2 <<",
  ]);
  expect(script).toContain("LANG=C.UTF-8");
  const [one] = parseCaseFile("cat", "touch b\n\necho END_OF_DIFFERENTIAL_CASE\n");
  expect(() => referenceScript(one === undefined ? [] : [one], "C.UTF-8")).toThrow("contains");
});

test("the messages of Cygwin's getopt become glibc's", () => {
  expect(
    withGlibcOptionMessages(
      "ls: unknown option -- foo\nls: unknown option -- j\nstat: option requires an argument -- c\n" +
        "Try 'ls --help' for more information.\n",
    ),
  ).toBe(
    "ls: unrecognized option '--foo'\nls: invalid option -- 'j'\n" +
      "stat: option requires an argument -- 'c'\nTry 'ls --help' for more information.\n",
  );
});

describe("simulate", () => {
  test("runs the script after the setup", () => {
    const one = { topic: "x", setup: "echo a > f\n", script: "cat f; pwd; ls nope; exit 3\n" };
    expect(simulate(one)).toEqual({
      stdout: "a\n/tmp/penguin-ops-differential/work\n",
      stderr: "ls: cannot access 'nope': No such file or directory\n",
      status: 3,
    });
  });

  test("reports what the game does not simulate", () => {
    expect(simulate({ topic: "x", setup: "cd .\n", script: "nice ls\n" })).toHaveProperty(
      "notSimulated",
    );
  });

  test("a setup must work without a message", () => {
    expect(() => simulate({ topic: "x", setup: "cat nope\n", script: "ls\n" })).toThrow(
      'the setup of "x" fails: cat: nope: No such file or directory',
    );
  });
});
