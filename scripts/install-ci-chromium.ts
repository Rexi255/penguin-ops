// `npm run chromium:ci` (ADR 0156): installs the headless Chromium that the installed Playwright
// pins, from Chrome for Testing on storage.googleapis.com, into Playwright's browser folder. Meant
// for cloud sessions whose network blocks Playwright's own download hosts: afterwards
// `npm run screenshots` draws the same pixels as CI. Other machines run
// `npx playwright install chromium` instead. Linux only, like the screenshot tests; needs `unzip`.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";

import { headlessShellPlan, playwrightBrowsersPath } from "./ci-chromium/plan.ts";

const root = join(import.meta.dirname, "..");

async function install(): Promise<void> {
  if (process.platform !== "linux" || process.arch !== "x64") {
    throw new Error("only Linux x64 is supported; run `npx playwright install chromium` instead");
  }
  const browsersJson = await readFile(
    join(root, "node_modules", "playwright-core", "browsers.json"),
    "utf8",
  );
  const plan = headlessShellPlan(browsersJson, playwrightBrowsersPath(process.env, homedir()));
  if (existsSync(plan.executable)) {
    console.log(`Chromium ${plan.version} is already installed: ${plan.executable}`);
    return;
  }
  console.log(`Downloading Chromium ${plan.version} from ${plan.url}`);
  const response = await fetch(plan.url);
  if (!response.ok) {
    throw new Error(`the download failed with HTTP ${String(response.status)}`);
  }
  const temporary = await mkdtemp(join(tmpdir(), "penguin-ops-chromium-"));
  try {
    const archive = join(temporary, "chromium.zip");
    await writeFile(archive, new Uint8Array(await response.arrayBuffer()));
    await mkdir(plan.directory, { recursive: true });
    execFileSync("unzip", ["-q", "-o", archive, "-d", plan.directory], { stdio: "inherit" });
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
  if (!existsSync(plan.executable)) {
    throw new Error(`the archive did not contain ${plan.executable}`);
  }
  // Playwright's own installer leaves this marker; a later `playwright install` then skips it.
  await writeFile(join(plan.directory, "INSTALLATION_COMPLETE"), "");
  console.log(`Installed Chromium ${plan.version}: ${plan.executable}`);
}

try {
  await install();
} catch (error) {
  console.error(
    `Chromium could not be installed: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exitCode = 1;
}
