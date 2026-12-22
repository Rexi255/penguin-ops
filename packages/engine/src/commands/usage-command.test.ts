import { describe, expect, test } from "vitest";

import { testShell } from "./test-shell";
import { defineUsageCommand } from "./usage-command";

const demo = defineUsageCommand<"count" | "all" | "secret">({
  name: "demo",
  options: [
    { id: "count", short: "n", long: "count", argument: "required" },
    { id: "all", short: "a", argument: "none" },
    { id: "secret", long: "secret", argument: "none" },
  ],
  simulated: ["count", "all"],
  usageErrorStatus: 3,
  usage: (name) => `usage of ${name}\n`,
  checkOption: ({ id, argument }) => (id === "count" && argument === "x" ? "bad count" : undefined),
  run: ({ options, operands, stdout }) => {
    stdout(`${options.map(({ id }) => id).join(",")} ${operands.join(",")}\n`);
    return { exitStatus: 0 };
  },
});

const run = testShell([demo]);

describe("a command with its own usage text", () => {
  test("gets its options and operands", () => {
    expect(run("demo -a one --count=2 two")).toMatchObject({
      out: "all,count one,two\n",
      status: 0,
    });
  });

  test("writes the usage after an invalid option", () => {
    expect(run("demo -x")).toMatchObject({
      err: "demo: invalid option -- 'x'\nusage of demo\n",
      status: 3,
    });
  });

  test("writes the usage after an invalid argument, which comes before later errors", () => {
    expect(run("demo -n x -x")).toMatchObject({
      err: "demo: bad count\nusage of demo\n",
      status: 3,
    });
  });

  test("stops at an option that is not simulated", () => {
    expect(run("demo -a --secret -x").notice).toEqual({
      key: "option-not-simulated",
      option: "--secret",
    });
  });

  test("uses the default when it has no check for arguments", () => {
    const plain = defineUsageCommand<"all">({
      name: "plain",
      options: [{ id: "all", short: "a", argument: "none" }],
      simulated: ["all"],
      usageErrorStatus: 1,
      usage: () => "",
      run: () => ({ exitStatus: 0 }),
    });
    expect(testShell([plain])("plain -a").status).toBe(0);
  });
});
