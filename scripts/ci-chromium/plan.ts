// Where CI's Chromium comes from and where it goes (ADR 0156). Playwright pins a build of Chrome
// for Testing in `playwright-core/browsers.json`; Google publishes the same build on
// storage.googleapis.com, which cloud sessions can reach while Playwright's own download hosts
// are blocked. The headless shell is the Chromium that Playwright launches for headless tests.

import { join } from "node:path";

/** One browser entry of `playwright-core/browsers.json`. */
interface BrowserEntry {
  readonly name: string;
  readonly revision: string;
  readonly browserVersion?: string;
}

/** What to download and where Playwright looks for it. */
export interface HeadlessShellPlan {
  /** The Chrome for Testing version, for example "159.0.8154.6". */
  readonly version: string;
  /** The zip file of the headless shell for Linux x64. */
  readonly url: string;
  /** The folder of this revision in Playwright's browser folder. */
  readonly directory: string;
  /** The executable that Playwright launches. */
  readonly executable: string;
}

const DOWNLOAD_BASE = "https://storage.googleapis.com/chrome-for-testing-public";
const ARCHIVE_FOLDER = "chrome-headless-shell-linux64";

/**
 * The plan for the headless shell that `browsersJson` (the text of `playwright-core/browsers.json`)
 * pins, inside `browsersPath`, Playwright's browser folder. Throws if the file names no headless
 * shell with a version.
 */
export function headlessShellPlan(browsersJson: string, browsersPath: string): HeadlessShellPlan {
  const parsed: unknown = JSON.parse(browsersJson);
  const browsers =
    typeof parsed === "object" && parsed !== null && "browsers" in parsed
      ? parsed.browsers
      : undefined;
  if (!Array.isArray(browsers)) {
    throw new Error("browsers.json has no list of browsers");
  }
  const entry = (browsers as readonly BrowserEntry[]).find(
    (browser) => browser.name === "chromium-headless-shell",
  );
  if (entry?.browserVersion === undefined) {
    throw new Error("browsers.json names no chromium-headless-shell with a browser version");
  }
  if (!/^\d+(?:\.\d+){3}$/u.test(entry.browserVersion) || !/^\d+$/u.test(entry.revision)) {
    throw new Error(
      `browsers.json names an unexpected headless shell: ${entry.browserVersion} (${entry.revision})`,
    );
  }
  const directory = join(browsersPath, `chromium_headless_shell-${entry.revision}`);
  return {
    version: entry.browserVersion,
    url: `${DOWNLOAD_BASE}/${entry.browserVersion}/linux64/${ARCHIVE_FOLDER}.zip`,
    directory,
    executable: join(directory, ARCHIVE_FOLDER, "chrome-headless-shell"),
  };
}

/**
 * Playwright's browser folder: `PLAYWRIGHT_BROWSERS_PATH`, else its default cache on Linux.
 * Throws for the value "0" (browsers inside `node_modules`), which this script does not support.
 */
export function playwrightBrowsersPath(environment: NodeJS.ProcessEnv, home: string): string {
  const configured = environment["PLAYWRIGHT_BROWSERS_PATH"];
  if (configured === "0") {
    throw new Error("PLAYWRIGHT_BROWSERS_PATH=0 (browsers inside node_modules) is not supported");
  }
  if (configured !== undefined && configured !== "") {
    return configured;
  }
  const cache = environment["XDG_CACHE_HOME"];
  return join(cache !== undefined && cache !== "" ? cache : join(home, ".cache"), "ms-playwright");
}
