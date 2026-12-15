// `npm run e2e:cloud -- [playwright arguments]` (ADR 0160): builds the app and runs the desktop
// end-to-end tests in a cloud container, where everything runs as root and Electron would refuse
// to start. The tests run as the ordinary user `e2e` under `xvfb-run`, which the container must
// have. Linux and root only; elsewhere use `npm run e2e`.
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { type Command, E2E_USER, e2eCloudPlan } from "./e2e-cloud/plan.ts";

const root = join(import.meta.dirname, "..");

function userExists(): boolean {
  return spawnSync("id", [E2E_USER], { stdio: "ignore" }).status === 0;
}

function run(command: Command, cwd: string): void {
  execFileSync(command.program, [...command.args], { cwd, stdio: "inherit" });
}

try {
  if (process.platform !== "linux" || process.getuid?.() !== 0) {
    throw new Error("e2e:cloud is for Linux containers that run as root; use `npm run e2e`");
  }
  // Playwright empties and recreates its output folder, so the user gets a folder of its own to
  // create it in.
  const parent = mkdtempSync(join(tmpdir(), "penguin-ops-e2e-"));
  chmodSync(parent, 0o777);
  const outputDir = join(parent, "test-results");
  const plan = e2eCloudPlan({
    userExists: userExists(),
    nodeBin: dirname(process.execPath),
    outputDir,
    extraArgs: process.argv.slice(2),
  });
  if (plan.createUser !== undefined) {
    run(plan.createUser, root);
  }
  run(plan.build, root);
  run(plan.test, join(root, "apps", "desktop"));
  console.log(`Playwright's output (traces, screenshots of failures): ${outputDir}`);
} catch (error) {
  console.error(`e2e:cloud failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
