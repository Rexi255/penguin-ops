// Screenshot tests of the game's screens (ROADMAP M3.15, ADR 0125): every main screen and its
// visible states in both languages and all four colour schemes, compared pixel by pixel with the
// approved images in apps/styleguide/screenshots/. The game runs as the built renderer with a stub
// of the desktop (desktop-stub.ts) in Playwright's Chromium.
//
// A new screen or visible state gets a scene here (.claude/rules/ui.md). Approved images change
// only for intentional changes, after the owner saw them (ADR 0027).
import { expect, type Page, test } from "@playwright/test";
import type { StoredSlot } from "@penguin-ops/ui";

import {
  beforePromotionSave,
  COLOR_SCHEMES,
  EMPTY_SLOT,
  FULL_SLOTS,
  LANGUAGES,
  SANDBOX_SAVE,
} from "./game-data";
import {
  chooseSettingsCategory,
  chooseTab,
  continueGame,
  expectLanguageFocused,
  type GameOptions,
  openGame,
  openNewGame,
  openSettings,
  openSlots,
  run,
  startNewGame,
  waitForToasts,
} from "./game-page";

/** The smallest window of the game (apps/desktop/src/main/window.ts). */
const SMALL_WINDOW = { width: 960, height: 600 };

/** The largest font size of the settings (`FONT_SIZE_MAX` in packages/gameplay). */
const LARGEST_FONT = 200;

/** A screen or state of the game and the way to it from the start screen. */
interface Scene {
  /** The name of the approved images, followed by the language and the colour scheme. */
  readonly name: string;
  /** What the desktop holds; three empty slots by default. */
  readonly game?: Pick<GameOptions, "slots" | "effects" | "fontSize" | "brokenVersion">;
  /** The smallest window instead of the window size of a new game window. */
  readonly small?: boolean;
  /**
   * The errors the scene causes on purpose; the page must report at least one, and every error
   * it reports must match. Every other scene reports none.
   */
  readonly errors?: RegExp;
  /** Goes from the start screen to the state and checks that it is there. */
  readonly reach: (page: Page) => Promise<void>;
}

/** Opens the menu of the first slot with the keyboard. */
async function openSlotMenu(page: Page): Promise<void> {
  await openSlots(page);
  await page.locator(".slot-menu__button").first().press("ArrowDown");
  await expect(page.locator(".slot-menu__entry").first()).toBeFocused();
}

/** Chooses the entry of the open slot menu at `index` (0: export, 1: import, 2: delete). */
async function chooseSlotMenuEntry(page: Page, index: number): Promise<void> {
  await page.locator(".slot-menu__entry").nth(index).press("Enter");
}

/** Plays the first ticket of a new game in `mode` to its solution. */
async function solveFirstTicket(page: Page, mode: "story" | "sandbox"): Promise<void> {
  await startNewGame(page, mode);
  await waitForToasts(page);
  await run(page, "cd welcome");
  await expect(page.locator(".stamp")).toBeAttached();
  // The achievement's toast arrives a moment after the stamp; waiting for the toasts before it
  // arrived would leave it on screen, as the page's clock stands still.
  await expect(page.locator(".toast--achievement")).not.toHaveCount(0);
}

/** The slots with a game in `mode` before the promotion, and two empty slots. */
function beforePromotionSlots(mode: "story" | "sandbox"): readonly StoredSlot[] {
  return [{ save: beforePromotionSave(mode), backup: { kind: "missing" } }, EMPTY_SLOT, EMPTY_SLOT];
}

/**
 * Continues the game before the promotion and solves the last ticket of chapter 2, which promotes
 * the player (ADR 0120, ADR 0132).
 */
async function solveTidyingUp(page: Page): Promise<void> {
  await continueGame(page);
  await run(page, "rm ~/logs/old/*.log");
  await expect(page.locator(".stamp")).toBeAttached();
}

/** Continues the Story game of the full slots and runs a few commands. */
async function terminalWithOutput(page: Page): Promise<void> {
  await continueGame(page);
  await run(page, "pwd");
  await run(page, "ls -l");
  await run(page, "cd projets");
  await run(page, "ls projects");
}

/** Continues the Story game of the full slots in its ticket with two steps and an extra goal. */
async function ticketWithSteps(page: Page): Promise<void> {
  await continueGame(page);
  await expect(page.locator(".ticket__segment")).toHaveCount(2);
}

const SCENES: readonly Scene[] = [
  {
    // A screen failed while React drew it (ADR 0173): here the start screen, whose version from
    // the desktop is no text. React's minified message and the app's own are expected.
    name: "error",
    game: { brokenVersion: true },
    errors: /Minified React error #31|PenguinOps could not draw a screen/,
    reach: async (page) => {
      await expect(page.locator(".error-screen .button")).toBeFocused();
    },
  },
  {
    name: "start",
    reach: async (page) => {
      await expect(page.locator(".menu__entry").first()).toBeFocused();
    },
  },
  {
    // A slot holds a game: Continue stands first as a paper button and has the focus (ADR 0135).
    name: "start-continue",
    game: { slots: FULL_SLOTS },
    reach: async (page) => {
      await expect(page.locator(".menu__entry.button--paper")).toBeFocused();
    },
  },
  { name: "slots-empty", reach: openSlots },
  {
    name: "slots",
    game: { slots: FULL_SLOTS },
    reach: async (page) => {
      await openSlots(page);
      // The Story and the Sandbox game were read; only the third slot is damaged.
      await expect(page.locator(".save-slot--locked")).toHaveCount(1);
      await expect(page.locator(".save-slot__details")).toHaveCount(2);
    },
  },
  { name: "slot-menu", game: { slots: FULL_SLOTS }, reach: openSlotMenu },
  {
    name: "slot-exported",
    game: { slots: FULL_SLOTS },
    reach: async (page) => {
      await openSlotMenu(page);
      await chooseSlotMenuEntry(page, 0);
      await expect(page.locator(".save-slot-screen__message")).not.toBeEmpty();
    },
  },
  {
    name: "slot-import-dialog",
    game: { slots: FULL_SLOTS },
    reach: async (page) => {
      await openSlotMenu(page);
      await chooseSlotMenuEntry(page, 1);
      await expect(page.locator(".dialog")).toBeVisible();
    },
  },
  {
    name: "slot-delete-dialog",
    game: { slots: FULL_SLOTS },
    reach: async (page) => {
      await openSlotMenu(page);
      await chooseSlotMenuEntry(page, 2);
      await expect(page.locator(".dialog")).toBeVisible();
    },
  },
  {
    name: "new-game",
    reach: async (page) => {
      await openNewGame(page);
      await page.keyboard.type("Ada Lovelace");
      await expect(page.locator(".field__input").nth(1)).toHaveValue("ada-lovelace");
    },
  },
  {
    name: "new-game-problem",
    reach: async (page) => {
      await openNewGame(page);
      await page.keyboard.press("Enter");
      await expect(page.locator(".field__problem").first()).not.toBeEmpty();
    },
  },
  { name: "settings-general", reach: openSettings },
  {
    name: "settings-display",
    reach: async (page) => {
      await openSettings(page);
      await chooseSettingsCategory(page, 1);
    },
  },
  {
    name: "settings-sound",
    reach: async (page) => {
      await openSettings(page);
      await chooseSettingsCategory(page, 2);
    },
  },
  {
    name: "game-new-mail",
    reach: async (page) => {
      await startNewGame(page, "story");
      // The welcome mail of the first ticket arrives with a toast (ADR 0115, ADR 0116).
      await expect(page.locator(".toast")).toHaveCount(1);
    },
  },
  {
    name: "game-hint",
    reach: async (page) => {
      await startNewGame(page, "story");
      await waitForToasts(page);
      await page.keyboard.type("cd wel");
      await page.keyboard.press("F1");
      await expect(page.locator(".ticket__hint-label")).toHaveCount(1);
    },
  },
  {
    name: "game-promotion",
    game: { slots: beforePromotionSlots("story") },
    reach: async (page) => {
      await solveTidyingUp(page);
      await expect(page.locator(".promotion__dialog button")).toBeFocused();
    },
  },
  {
    name: "game-solved",
    reach: async (page) => {
      // The first chapter has more tickets, so its first one promotes nobody (ADR 0157).
      await solveFirstTicket(page, "story");
      await expect(page.locator(".promotion")).toHaveCount(0);
      await waitForToasts(page);
      await expect(page.locator(".next-ticket")).toBeVisible();
    },
  },
  {
    name: "game-sandbox-toasts",
    game: { slots: beforePromotionSlots("sandbox") },
    reach: async (page) => {
      // In Sandbox mode the achievements and the promotion print out as toasts (ADR 0120):
      // the second extra goal unlocks "Above and beyond", and completing chapter 2 unlocks
      // "Clean desk" and promotes the player.
      await solveTidyingUp(page);
      await expect(page.locator(".toast")).toHaveCount(3);
    },
  },
  { name: "game-terminal", game: { slots: FULL_SLOTS }, reach: terminalWithOutput },
  {
    // Glow and scanlines (ADR 0112) are only in the terminal; one scene covers them.
    name: "game-effects",
    game: { slots: FULL_SLOTS, effects: true },
    reach: async (page) => {
      await terminalWithOutput(page);
      await expect(page.locator("html")).toHaveAttribute("data-glow", "on");
      await expect(page.locator("html")).toHaveAttribute("data-scanlines", "on");
    },
  },
  {
    name: "game-steps",
    game: { slots: FULL_SLOTS },
    reach: ticketWithSteps,
  },
  {
    // The question before a ticket starts again (ADR 0182).
    name: "game-restart-dialog",
    game: { slots: FULL_SLOTS },
    reach: async (page) => {
      await continueGame(page);
      await page.locator(".restart-button").press("Enter");
      await expect(page.locator(".dialog .button").first()).toBeFocused();
    },
  },
  {
    name: "inbox",
    game: { slots: FULL_SLOTS },
    reach: async (page) => {
      await continueGame(page);
      await page.locator(".back-button").press("Enter");
      await expect(page.locator(".inbox")).toBeVisible();
    },
  },
  {
    // A visit to the playground (ADR 0166): its intro in place of a ticket, no F1 key hint, and
    // the practice files in a fresh terminal.
    name: "playground",
    game: { slots: FULL_SLOTS },
    reach: async (page) => {
      await continueGame(page);
      await page.locator(".back-button").press("Enter");
      await page.locator(".inbox-ticket--playground").press("Enter");
      await expect(page.locator(".terminal__input")).toBeFocused();
      await run(page, "ls practice/reports");
      await run(page, "head -n 3 practice/inventory.csv");
      await run(page, "hint");
      await expect(page.locator(".terminal__game")).toHaveCount(1);
    },
  },
  {
    // The chapter map (ADR 0167) of a game in chapter 2: every floor open, lights on the solved
    // tickets, "You are here" on the floor of the open ticket.
    name: "chapter-map",
    game: { slots: FULL_SLOTS },
    reach: async (page) => {
      await continueGame(page);
      await page.locator(".back-button").press("Enter");
      await page.locator(".inbox__head .back-button").press("Enter");
      await expect(page.locator(".chapter-map .button")).toBeFocused();
    },
  },
  {
    // The chapter map of a new Story game: the floors above the first are locked.
    name: "chapter-map-new",
    reach: async (page) => {
      await startNewGame(page, "story");
      await waitForToasts(page);
      await page.locator(".back-button").press("Enter");
      await page.locator(".inbox__head .back-button").press("Enter");
      await expect(page.locator(".chapter-map__plate--locked")).toHaveCount(2);
    },
  },
  {
    name: "mail-list",
    game: { slots: FULL_SLOTS },
    reach: async (page) => {
      await continueGame(page);
      await chooseTab(page, 1);
      await expect(page.locator(".mail-row")).toHaveCount(5);
    },
  },
  {
    name: "mail-open",
    game: { slots: FULL_SLOTS },
    reach: async (page) => {
      await continueGame(page);
      await chooseTab(page, 1);
      await page.locator(".mail-row--unread").press("Enter");
      await expect(page.locator(".mail__subject")).toBeFocused();
    },
  },
  {
    name: "mail-sandbox",
    game: { slots: [{ save: SANDBOX_SAVE, backup: { kind: "missing" } }, EMPTY_SLOT, EMPTY_SLOT] },
    reach: async (page) => {
      await continueGame(page);
      await chooseTab(page, 1);
      await expect(page.locator(".side-panel__empty")).toBeVisible();
    },
  },
  {
    name: "handbook",
    game: { slots: FULL_SLOTS },
    reach: async (page) => {
      await continueGame(page);
      await page.keyboard.press("F2");
      await expect(page.locator(".handbook-tab .field__input")).toBeFocused();
    },
  },
  {
    name: "handbook-entry",
    game: { slots: FULL_SLOTS },
    reach: async (page) => {
      await continueGame(page);
      await page.keyboard.press("F2");
      await page.locator(".handbook-row").first().press("Enter");
      await expect(page.locator(".handbook-entry__command")).toBeFocused();
    },
  },
  {
    name: "dossier",
    game: { slots: FULL_SLOTS },
    reach: async (page) => {
      await continueGame(page);
      await chooseTab(page, 3);
      await expect(page.locator(".achievement--unlocked")).toHaveCount(9);
    },
  },
  {
    name: "pause",
    game: { slots: FULL_SLOTS },
    reach: async (page) => {
      await continueGame(page);
      await page.keyboard.press("Escape");
      await expect(page.locator(".pause-menu .menu__entry").first()).toBeFocused();
    },
  },
  {
    name: "game-settings",
    game: { slots: FULL_SLOTS },
    reach: async (page) => {
      await continueGame(page);
      await page.keyboard.press("Escape");
      await page.locator(".pause-menu .menu__entry").nth(1).press("Enter");
      await expectLanguageFocused(page);
    },
  },
  // The smallest window, for the screens whose layout is tightest there.
  {
    name: "small-slots",
    small: true,
    game: { slots: FULL_SLOTS },
    reach: openSlots,
  },
  {
    name: "small-settings-display",
    small: true,
    reach: async (page) => {
      await openSettings(page);
      await chooseSettingsCategory(page, 1);
    },
  },
  {
    name: "small-game-terminal",
    small: true,
    game: { slots: FULL_SLOTS },
    reach: terminalWithOutput,
  },
  {
    name: "small-game-steps",
    small: true,
    game: { slots: FULL_SLOTS },
    reach: ticketWithSteps,
  },
  {
    // The promotion covers the whole window; in the smallest one its columns stack (ADR 0146).
    name: "small-promotion",
    small: true,
    game: { slots: beforePromotionSlots("story") },
    reach: async (page) => {
      await solveTidyingUp(page);
      await expect(page.locator(".promotion__dialog button")).toBeFocused();
    },
  },
  // The largest font size in the smallest window: the compact layout of the game screen
  // (ADR 0124) and the menu screens with the least room.
  {
    name: "large-game-terminal",
    small: true,
    game: { slots: FULL_SLOTS, fontSize: LARGEST_FONT },
    reach: async (page) => {
      await terminalWithOutput(page);
      await expect(page.locator(".game-screen__frame")).toHaveAttribute("data-layout", "compact");
      await expect(page.locator(".game-screen__side-panel")).toHaveAttribute("inert");
    },
  },
  {
    name: "large-game-panel",
    small: true,
    game: { slots: FULL_SLOTS, fontSize: LARGEST_FONT },
    reach: async (page) => {
      await continueGame(page);
      await expect(page.locator(".game-screen__frame")).toHaveAttribute("data-layout", "compact");
      await page.keyboard.press("F3");
      await expect(page.locator(".game-screen__terminal")).toHaveAttribute("inert");
      await expect(page.locator(".game-screen__side-panel")).not.toHaveAttribute("inert");
    },
  },
  {
    name: "large-new-game",
    small: true,
    game: { fontSize: LARGEST_FONT },
    reach: async (page) => {
      await openNewGame(page);
      await page.keyboard.type("Ada Lovelace");
      await expect(page.locator(".field__input").nth(1)).toHaveValue("ada-lovelace");
    },
  },
  {
    name: "large-settings-display",
    small: true,
    game: { fontSize: LARGEST_FONT },
    reach: async (page) => {
      await openSettings(page);
      await chooseSettingsCategory(page, 1);
    },
  },
];

test("every scene has a name of its own, apart from the styleguide page's images", () => {
  const names = SCENES.map((scene) => scene.name);
  expect(new Set(names).size).toBe(names.length);
  expect(names.filter((name) => name.startsWith("styleguide"))).toEqual([]);
});

for (const scene of SCENES) {
  test.describe(scene.name, () => {
    if (scene.small === true) {
      test.use({ viewport: SMALL_WINDOW });
    }
    for (const language of LANGUAGES) {
      for (const colorScheme of COLOR_SCHEMES) {
        test(`${language}, ${colorScheme}`, async ({ page }) => {
          const errors = await openGame(page, { ...scene.game, language, colorScheme });
          await scene.reach(page);
          await expect(page).toHaveScreenshot(`${scene.name}-${language}-${colorScheme}.png`);
          const { errors: expected } = scene;
          if (expected === undefined) {
            expect(errors).toEqual([]);
          } else {
            expect(errors.length).toBeGreaterThan(0);
            expect(errors.filter((error) => !expected.test(error))).toEqual([]);
          }
        });
      }
    }
  });
}
