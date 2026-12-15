import { describe, expect, test } from "vitest";

import { e2eCloudPlan } from "./plan.ts";

const options = { nodeBin: "/opt/node/bin", outputDir: "/tmp/out", extraArgs: [] };

describe("e2eCloudPlan", () => {
  test("creates the test user when it does not exist", () => {
    expect(e2eCloudPlan({ ...options, userExists: false }).createUser).toEqual({
      program: "useradd",
      args: ["--create-home", "e2e"],
    });
    expect(e2eCloudPlan({ ...options, userExists: true }).createUser).toBeUndefined();
  });

  test("builds the app as root and runs the built project's tests as the user on Xvfb", () => {
    const plan = e2eCloudPlan({ ...options, userExists: true, extraArgs: ["e2e/saves.spec.ts"] });
    expect(plan.build).toEqual({ program: "npm", args: ["run", "build"] });
    expect(plan.test).toEqual({
      program: "runuser",
      args: [
        "-u",
        "e2e",
        "--",
        "env",
        "-u",
        "NODE_EXTRA_CA_CERTS",
        "PATH=/opt/node/bin:/usr/local/bin:/usr/bin:/bin",
        "HOME=/home/e2e",
        "xvfb-run",
        "--auto-servernum",
        "npx",
        "playwright",
        "test",
        "--project",
        "built",
        "--output",
        "/tmp/out",
        "e2e/saves.spec.ts",
      ],
    });
  });
});
