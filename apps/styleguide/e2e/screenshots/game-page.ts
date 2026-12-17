// Opens the built renderer of the game for a screenshot test (ADR 0125) and gives the steps that
// lead to its screens. Every step uses the keyboard or language-independent class names, waits for
// the state it leads to, and checks it, so that a screenshot never shows a state half reached.
import type { StoredSlot } from "@penguin-ops/ui";
import { expect, type Page } from "@playwright/test";

import { installDesktopStub } from "./desktop-stub";
import { EMPTY_SLOTS, type PageSettings, REAL_TIME, settingsFile, STORY_SAVE } from "./game-data";

/**
 * How long a toast stays (`TOAST_DURATION_MS` in apps/ui, 8 s) with a margin; `waitForToasts`
 * fails if a toast stays longer.
 */
const TOAST_TIME = 10_000;

/** What the game finds on the desktop when a screenshot test opens it. */
export interface GameOptions extends PageSettings {
  /** The save slots; three empty ones by default. */
  readonly slots?: readonly StoredSlot[];
  /**
   * Whether the desktop sends a version the start screen cannot draw, so that the game opens on
   * the error screen instead (ADR 0173).
   */
  readonly brokenVersion?: boolean;
}

/**
 * Opens the game on its start screen with `options`, or on the error screen with a broken
 * version. The page's clock stands still at
 * `REAL_TIME`: timers run only when a test runs the clock, so toasts stay until a test lets them
 * go. Every bundled font is loaded before the first screenshot. Returns the errors and warnings
 * that the page reports from then on, which a test expects to stay empty.
 */
export async function openGame(page: Page, options: GameOptions): Promise<readonly string[]> {
  const errors: string[] = [];
  page.on("pageerror", (error) => {
    errors.push(error.message);
  });
  page.on("console", (message) => {
    if (message.type() === "error" || message.type() === "warning") {
      errors.push(message.text());
    }
  });
  // A browser asks for a favicon, which the app has not (Electron never asks for it).
  await page.route("**/favicon.ico", (route) => route.fulfill({ status: 204 }));
  // The fake clock runs from its installation until it is paused; it starts a minute early, so
  // that it has not passed the time to pause at yet, even on a slow machine.
  await page.clock.install({ time: REAL_TIME - 60_000 });
  await page.clock.pauseAt(REAL_TIME);
  await page.addInitScript(installDesktopStub, {
    version: "0.1.0",
    developerMode: false,
    settings: settingsFile(options),
    slots: options.slots ?? EMPTY_SLOTS,
    importedFile: STORY_SAVE,
    brokenVersion: options.brokenVersion ?? false,
  });
  await page.goto("/index.html");
  await expect(
    page.locator(options.brokenVersion === true ? ".error-screen" : ".start-screen"),
  ).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", options.language);
  await expect(page.locator("html")).toHaveAttribute("data-color-scheme", options.colorScheme);
  await page.evaluate(async () => {
    await Promise.all([...document.fonts].map((font) => font.load()));
  });
  return errors;
}

/**
 * Lets every toast go, as if the player waited. A toast starts its timer in an effect after it
 * appears, or when the promotion card closes; if the clock ran before that, it runs again.
 */
export async function waitForToasts(page: Page): Promise<void> {
  await expect(async () => {
    await page.clock.runFor(TOAST_TIME);
    await expect(page.locator(".toast")).toHaveCount(0, { timeout: 200 });
  }).toPass();
}

/**
 * From the start screen to Play: it has the focus, or, when a slot holds a game, Continue has it
 * and Play is one Tab further (ADR 0135).
 */
async function focusPlay(page: Page): Promise<void> {
  const entries = page.locator(".menu__entry");
  await expect(entries.first()).toBeFocused();
  if ((await page.locator(".menu__entry.button--paper").count()) > 0) {
    await page.keyboard.press("Tab");
    await expect(entries.nth(1)).toBeFocused();
  }
}

/** From the start screen to the save slot screen, with Enter on Play. */
export async function openSlots(page: Page): Promise<void> {
  await focusPlay(page);
  await page.keyboard.press("Enter");
  await expect(page.locator(".save-slot").first()).toBeFocused();
}

/** From the start screen to the settings screen, with Enter on Settings. */
export async function openSettings(page: Page): Promise<void> {
  await focusPlay(page);
  await page.keyboard.press("Tab");
  // Settings follows Play, which follows Continue when there is one.
  const continueCount = await page.locator(".menu__entry.button--paper").count();
  await expect(page.locator(".menu__entry").nth(continueCount + 1)).toBeFocused();
  await page.keyboard.press("Enter");
  await expectLanguageFocused(page);
}

/** The settings appeared: the chosen language has the focus. */
export async function expectLanguageFocused(page: Page): Promise<void> {
  await expect(page.locator('.settings-frame__body input[type="radio"]:focus')).toHaveCount(1);
}

/**
 * Opens the settings category at `index` (1: display, 2: sound) with the keyboard, from the
 * category list's first entry (general).
 */
export async function chooseSettingsCategory(page: Page, index: number): Promise<void> {
  const tabs = page.locator(".settings-nav__tab");
  await tabs.first().focus();
  for (let step = 0; step < index; step += 1) {
    await page.keyboard.press("ArrowDown");
  }
  await expect(tabs.nth(index)).toBeFocused();
  await expect(tabs.nth(index)).toHaveAttribute("aria-selected", "true");
}

/** From the save slot screen, Enter on the first (empty) slot opens the new game screen. */
export async function openNewGame(page: Page): Promise<void> {
  await openSlots(page);
  await page.keyboard.press("Enter");
  await expect(page.locator(".field__input").first()).toBeFocused();
}

/**
 * Starts a new game in the first of three empty slots as Ada Lovelace in `mode`, and waits for the
 * terminal's focus and, in Story mode, the welcome mail's toast.
 */
export async function startNewGame(page: Page, mode: "story" | "sandbox"): Promise<void> {
  await openNewGame(page);
  await page.keyboard.type("Ada Lovelace");
  const modeInput = page.locator(`.mode-card[data-mode="${mode}"] input`);
  await modeInput.press("Space");
  await expect(modeInput).toBeChecked();
  await page.locator(".field__input").first().press("Enter");
  await expect(page.locator(".terminal__input")).toBeFocused();
  if (mode === "story") {
    // The welcome mail's toast arrives a moment after the terminal; a test that waited for the
    // toasts before it arrived would leave it on screen, as the page's clock stands still.
    await expect(page.locator(".toast--mail")).toHaveCount(1);
  }
}

/** Continues the game in the first slot from the start screen. */
export async function continueGame(page: Page): Promise<void> {
  await openSlots(page);
  await page.keyboard.press("Enter");
  await expect(page.locator(".terminal__input")).toBeFocused();
}

/** Types `input` into the terminal and runs it. */
export async function run(page: Page, input: string): Promise<void> {
  const lines = await page.locator(".terminal__line").count();
  await page.keyboard.type(input);
  await page.keyboard.press("Enter");
  await expect(page.locator(".terminal__line")).not.toHaveCount(lines);
  await expect(page.locator(".terminal__input")).toHaveValue("");
}

/** Brings the side panel's tab at `index` (0: tickets, 1: mail, 2: handbook, 3: dossier) to front. */
export async function chooseTab(page: Page, index: number): Promise<void> {
  const tab = page.locator(".side-panel__tab").nth(index);
  await tab.press("Enter");
  await expect(tab).toHaveAttribute("aria-selected", "true");
}
