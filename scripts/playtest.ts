// Command-line entry of `npm run playtest -- <play-file.json> [--out <folder>]` (ROADMAP M3.17,
// ADR 0128), which the `/playtest` skill uses: it builds the game's renderer, opens it in
// Playwright's Chromium with a stub of the desktop that turns the developer mode on (ADR 0127),
// opens the play file's level on the developer bench in each of its languages and does its
// actions there. After every action it takes a screenshot and records what the terminal added and
// how the ticket and the rules changed; it writes one transcript per language next to the
// screenshots, by default into playtest-results/<play file name>/, which git ignores.
//
// Chromium has to be installed once with `npx playwright install chromium`. A machine that cannot
// download it sets STYLEGUIDE_CHROMIUM_PATH to an installed Chromium, like the styleguide tests.
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { basename, extname, isAbsolute, join, resolve } from "node:path";

import { chromium, type Page } from "@playwright/test";
import { build, preview } from "vite";

import {
  actionTitle,
  type PlayAction,
  type PlayFile,
  type PlayLanguage,
  parsePlayFile,
} from "./playtest/play-file.ts";
import {
  type PlayRun,
  type PlayStep,
  screenshotName,
  terminalDelta,
  transcriptMarkdown,
} from "./playtest/transcript.ts";

const root = join(import.meta.dirname, "..");
const rendererConfig = join(root, "apps", "styleguide", "vite.renderer.config.ts");
const rendererOut = join(root, "apps", "styleguide", "out", "playtest-renderer");

/** The size of a new game window (apps/desktop/src/main/window.ts). */
const WINDOW = { width: 1280, height: 800 };

const USAGE = "usage: npm run playtest -- <play-file.json> [--out <folder>]";

interface Arguments {
  readonly playFile: string;
  readonly out: string;
}

/** Paths are relative to where npm was started (INIT_CWD), not to this script. */
function fromCaller(path: string): string {
  return isAbsolute(path) ? path : resolve(process.env["INIT_CWD"] ?? process.cwd(), path);
}

function readArguments(argv: readonly string[]): Arguments {
  const [file, ...rest] = argv;
  if (file === undefined || file.startsWith("--")) {
    throw new Error(USAGE);
  }
  let out = join(root, "playtest-results", basename(file, extname(file)));
  if (rest.length === 2 && rest[0] === "--out" && rest[1] !== undefined) {
    out = fromCaller(rest[1]);
  } else if (rest.length > 0) {
    throw new Error(USAGE);
  }
  return { playFile: fromCaller(file), out };
}

/** What the stub of the desktop answers; plain data, so that Playwright passes it into the page. */
interface StubOptions {
  readonly language: PlayLanguage;
  readonly colorScheme: string;
}

/**
 * Sets `window.penguinOps` to a desktop with the developer mode on, three empty save slots and
 * settings in the play test's language and colour scheme, without sounds or motion. It forgets
 * every write. Runs in the page before its scripts, so it may only use its argument; the
 * screenshot tests' stub (apps/styleguide/e2e/screenshots/desktop-stub.ts) is checked against the
 * preload contract.
 */
function installDesktopStub({ language, colorScheme }: StubOptions): void {
  const done = (): Promise<void> => Promise.resolve();
  const missing = { kind: "missing" };
  const settings = {
    format: "penguin-ops-settings",
    version: 1,
    language,
    volumes: { master: 0, music: 0, effects: 0 },
    fullscreen: false,
    fontSize: 100,
    colorScheme,
    effects: { glow: false, scanlines: false },
    reduceMotion: "on",
  };
  const api = {
    getAppInfo: () =>
      Promise.resolve({ name: "PenguinOps", version: "0.0.0", developerMode: true }),
    quit: () => undefined,
    setCloseHandler: () => undefined,
    saves: {
      readSlots: () => Promise.resolve([0, 1, 2].map(() => ({ save: missing, backup: missing }))),
      writeSlot: done,
      restoreBackup: done,
      deleteSlot: done,
      exportSave: () => Promise.resolve("canceled"),
      importSave: () => Promise.resolve({ kind: "canceled" }),
    },
    settings: {
      read: () => Promise.resolve({ kind: "text", text: JSON.stringify(settings) }),
      write: done,
    },
    display: { setFullscreen: done, setFullscreenListener: () => undefined },
  };
  Object.defineProperty(window, "penguinOps", { value: api });
}

/** Chooses `value` in the bench's select `label`, or says which values it offers. */
async function choose(page: Page, label: string, value: string): Promise<void> {
  const select = page.getByLabel(label, { exact: true });
  const offered = await select
    .locator("option")
    .evaluateAll((options) => options.map((option) => (option as HTMLOptionElement).value));
  if (!offered.includes(value)) {
    const values = offered.filter((entry) => entry !== "").join(", ");
    throw new Error(`The bench has no ${label.toLowerCase()} "${value}"; it offers: ${values}.`);
  }
  await select.selectOption(value);
}

async function act(page: Page, action: PlayAction): Promise<void> {
  const terminal = page.getByRole("main", { name: "Terminal" }).getByRole("textbox");
  switch (action.kind) {
    case "input":
      await terminal.focus();
      await page.keyboard.type(action.line);
      await page.keyboard.press("Enter");
      break;
    case "type":
      await terminal.focus();
      await page.keyboard.type(action.text);
      break;
    case "press":
      await terminal.focus();
      await page.keyboard.press(action.key);
      break;
    case "hint":
      await page.getByRole("button", { name: "Next hint" }).click();
      break;
    case "solution":
      await choose(page, "Solution", String(action.number));
      await page.getByRole("button", { name: "Auto-play" }).click();
      break;
    case "restart":
      await page.getByRole("button", { name: "Restart" }).click();
      break;
  }
  // React draws the change before the next frame.
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(done)));
}

/**
 * The rules panel as text, each rule indented under the `all`, `any` or `not` it is in, without
 * the output of the last input, which the terminal shows. Runs in the page, so it may only use
 * its argument.
 */
function rulesText(panel: Element): string {
  const lines: string[] = [];
  for (const element of panel.querySelectorAll("h2, h3, p, .developer-rule")) {
    if (element.closest(".developer-rules__last-output") !== null) {
      continue;
    }
    if (element.classList.contains("developer-rule")) {
      let depth = 0;
      for (let parent = element.parentElement; parent !== null; parent = parent.parentElement) {
        if (parent.classList.contains("developer-rule")) {
          depth += 1;
        }
      }
      const state = element.querySelector(":scope > .developer-rule__state")?.textContent ?? "";
      const rule = element.querySelector(":scope > code")?.textContent ?? "";
      lines.push(`${"  ".repeat(depth + 1)}${state} ${rule}`);
    } else if (element.tagName === "H2" || element.tagName === "H3") {
      lines.push(`${element.tagName === "H2" ? "#" : "##"} ${element.textContent}`);
    } else {
      lines.push(element.textContent);
    }
  }
  return lines.join("\n");
}

/** The texts of the bench's three areas. */
async function benchTexts(page: Page) {
  return {
    terminal: await page.getByRole("main", { name: "Terminal" }).innerText(),
    ticket: await page.getByRole("region", { name: "Ticket" }).innerText(),
    rules: await page.getByRole("region", { name: "Rules" }).evaluate(rulesText),
  };
}

async function playLanguage(
  page: Page,
  url: string,
  play: PlayFile,
  language: PlayLanguage,
  out: string,
  playFile: string,
): Promise<PlayRun> {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" || message.type() === "warning") {
      pageErrors.push(message.text());
    }
  });
  // A browser asks for a favicon, which the app has not (Electron never asks for it).
  await page.route("**/favicon.ico", (route) => route.fulfill({ status: 204 }));
  await page.addInitScript(installDesktopStub, { language, colorScheme: play.colorScheme });
  await page.goto(`${url}index.html`);
  await page.getByRole("button", { name: "Developer mode" }).click();
  await choose(page, "Level", play.level);
  if (play.step !== undefined) {
    await choose(page, "Step", play.step);
  }
  await choose(page, "Player", play.player);
  await page.evaluate(async () => {
    await Promise.all([...document.fonts].map((font) => font.load()));
  });

  const steps: PlayStep[] = [];
  let before = { terminal: "", ticket: "", rules: "" };
  const record = async (title: string) => {
    const now = await benchTexts(page);
    const screenshot = screenshotName(steps.length, language, title);
    await page.screenshot({ path: join(out, screenshot) });
    steps.push({
      title,
      screenshot,
      terminal: terminalDelta(before.terminal, now.terminal),
      ticket: now.ticket === before.ticket ? undefined : now.ticket,
      rules: now.rules === before.rules ? undefined : now.rules,
    });
    before = now;
  };
  await record("start");
  for (const action of play.actions) {
    await act(page, action);
    await record(actionTitle(action));
  }
  return {
    playFile,
    level: play.level,
    step: play.step,
    language,
    player: play.player,
    colorScheme: play.colorScheme,
    steps,
    pageErrors,
  };
}

/** Removes what an earlier play test with the same output folder wrote, and nothing else. */
async function clearOutput(out: string): Promise<void> {
  await mkdir(out, { recursive: true });
  for (const name of await readdir(out)) {
    if (/^\d{2}-[a-z]{2}-.*\.png$|^transcript-[a-z]{2}\.md$/u.test(name)) {
      await rm(join(out, name));
    }
  }
}

async function main(): Promise<void> {
  const { playFile, out } = readArguments(process.argv.slice(2));
  const play = parsePlayFile(await readFile(playFile, "utf8"));
  await clearOutput(out);
  // Only errors: the renderer's single chunk is larger than Vite's warning limit on purpose.
  await build({
    configFile: rendererConfig,
    logLevel: "error",
    build: { outDir: rendererOut, emptyOutDir: true },
  });
  const server = await preview({
    configFile: rendererConfig,
    logLevel: "warn",
    build: { outDir: rendererOut },
    preview: { port: 0, strictPort: false, open: false },
  });
  const url = server.resolvedUrls?.local[0];
  const executablePath = process.env["STYLEGUIDE_CHROMIUM_PATH"];
  const browser = await chromium.launch(executablePath === undefined ? {} : { executablePath });
  try {
    if (url === undefined) {
      throw new Error("The preview server of the renderer has no local address.");
    }
    for (const language of play.languages) {
      const context = await browser.newContext({
        viewport: WINDOW,
        deviceScaleFactor: 1,
        locale: language === "de" ? "de-DE" : "en-US",
        timezoneId: "UTC",
        colorScheme: "dark",
        reducedMotion: "reduce",
      });
      const run = await playLanguage(await context.newPage(), url, play, language, out, playFile);
      const transcript = join(out, `transcript-${language}.md`);
      await writeFile(transcript, transcriptMarkdown(run));
      await context.close();
      const errors =
        run.pageErrors.length === 0 ? "" : `, ${String(run.pageErrors.length)} page errors`;
      console.log(`${transcript} (${String(run.steps.length)} screenshots${errors})`);
    }
  } finally {
    await browser.close();
    await server.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
