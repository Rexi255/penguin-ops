// End-to-end accessibility tests (ROADMAP M3.14, ADR 0122): a new game started and the first chapter
// solved with the keyboard alone, with a visible focus at every step; axe-core in the states that
// the other end-to-end tests do not check (the achievements' toasts, the dossier, an open mail, the
// slot menu); a hint of the game command `hint`, which only the terminal announces (ADR 0123); and
// the compact layout at the largest font size in the smallest window (ADR 0124).
import type { ElectronApplication, Page } from "@playwright/test";

import { expect, test } from "./app";
import { axeViolations } from "./axe";
import { focusIndicator } from "./focus";

/** Expects the element with the focus to show it with the focus ring or the terminal's cursor. */
async function expectVisibleFocus(page: Page): Promise<void> {
  expect(await focusIndicator(page)).toMatch(/^(?:ring|cursor)$/u);
}

/** The terminal's input line, which has the focus while the player types. */
function commandLine(page: Page) {
  return page.getByRole("textbox", { name: "Command line" });
}

/** Goes from the start screen into a new game in the first slot with the keyboard alone. */
async function startGame(page: Page): Promise<void> {
  await expect(page.getByRole("button", { name: "Play" })).toBeFocused();
  await expectVisibleFocus(page);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Slot 1 New game" })).toBeFocused();
  await expectVisibleFocus(page);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("textbox", { name: "Your name" })).toBeFocused();
  await page.keyboard.type("Max");
  await expectVisibleFocus(page);
  await page.keyboard.press("Enter");
  await expect(commandLine(page)).toBeFocused();
  await expectVisibleFocus(page);
}

/** Types the inputs into the terminal, each followed by Enter. */
async function typeInputs(page: Page, inputs: readonly string[]): Promise<void> {
  for (const input of inputs) {
    await expect(commandLine(page)).toBeFocused();
    await page.keyboard.type(input);
    await page.keyboard.press("Enter");
  }
}

/** Makes the window the smallest the game supports, out of fullscreen. */
async function useSmallestWindow(electronApp: ElectronApplication): Promise<void> {
  // The app shows its window only after it has applied the fullscreen setting; on a fast computer
  // the test gets here earlier, and the late fullscreen would undo the size (ADR 0109).
  await expect
    .poll(() =>
      electronApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.isVisible()),
    )
    .toBe(true);
  await electronApp.evaluate(({ BrowserWindow }) => {
    const window = BrowserWindow.getAllWindows()[0];
    window?.setFullScreen(false);
    window?.setContentSize(960, 600);
  });
}

/**
 * Opens the ticket that the solved one offers next with the keyboard alone: Shift+Tab goes from the
 * terminal to its row.
 */
async function openNextTicket(page: Page, title: string): Promise<void> {
  await page.keyboard.press("Shift+Tab");
  await expect(page.getByRole("button", { name: `${title} New` })).toBeFocused();
  await expectVisibleFocus(page);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("article", { name: title })).toBeVisible();
  await expect(commandLine(page)).toBeFocused();
  await expectVisibleFocus(page);
}

test("plays the first chapter with the keyboard alone and always shows the focus", async ({
  page,
}) => {
  await startGame(page);
  await typeInputs(page, ["pwd", "ls", "cd welcome"]);
  await expect(page.locator(".ticket__state")).toHaveText("Solved");
  // The chapter's first tickets promote nobody (ADR 0157).
  await expect(page.locator(".promotion")).toHaveCount(0);
  await openNextTicket(page, "Forms, forms, forms");
  await typeInputs(page, ["cd welcome/forms", "cd ..", "cd"]);
  await expect(page.locator(".ticket__state")).toHaveText("Solved");
  await openNextTicket(page, "Where the logs live");
  await typeInputs(page, ["ls /etc", "cd /var/log"]);
  await expect(page.locator(".ticket__state")).toHaveText("Solved");
  await openNextTicket(page, "Final, really final");
  await typeInputs(page, ["cd ~/welcome/onboarding-documents-2026-final-v3"]);
  await expect(page.locator(".ticket__state")).toHaveText("Solved");
  await openNextTicket(page, "What did you do?");
  await typeInputs(page, ["cd /var/log", "cd", "history"]);
  await expect(page.locator(".ticket__state")).toHaveText("Solved");
  await openNextTicket(page, "Ask the terminal");
  await typeInputs(page, ["help", "help ls", "hint"]);
  await expect(page.locator(".ticket__state")).toHaveText("Solved");
  await openNextTicket(page, "The company folder");
  await typeInputs(page, ["cd /srv/company", "cd newsletter", "cd ../photos/summer-party-2025"]);
  await expect(page.locator(".ticket__state")).toHaveText("Solved");
  await openNextTicket(page, "The lost checklist");
  await typeInputs(page, ["cd /tmp/kai/stuff-old/new"]);
  await expect(page.locator(".ticket__state")).toHaveText("Solved");
  // Chapter 0 promotes nobody: the promotion to trainee follows chapter 2 (ADR 0132).
  await expect(page.locator(".promotion")).toHaveCount(0);
  await expectVisibleFocus(page);
  // The side panel's tabs, one after the other, then back to the terminal.
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Shift+Tab");
  await expect(page.getByRole("tab", { name: "Tickets" })).toBeFocused();
  await expectVisibleFocus(page);
  for (const name of [/^Mail/u, /^Handbook$/u, /^Dossier$/u]) {
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("tab", { name, selected: true })).toBeFocused();
    await expectVisibleFocus(page);
  }
  await page.keyboard.press("Tab");
  await expect(page.getByRole("tabpanel", { name: "Dossier" })).toBeFocused();
  await expectVisibleFocus(page);
  await page.keyboard.press("Tab");
  await expect(commandLine(page)).toBeFocused();
  expect(await axeViolations(page)).toEqual([]);
});

test("has no accessibility violations with the achievements' toasts, the dossier and a mail", async ({
  page,
}) => {
  await startGame(page);
  await typeInputs(page, ["cd welcome"]);
  const notifications = page.getByRole("region", { name: "Notifications" });
  await expect(notifications.getByRole("button", { name: /^Achievement / })).not.toHaveCount(0);
  expect(await axeViolations(page)).toEqual([]);
  await page.getByRole("tab", { name: "Dossier" }).click();
  await expect(page.getByRole("tabpanel", { name: "Dossier" })).toBeVisible();
  expect(await axeViolations(page)).toEqual([]);
  await page.getByRole("tab", { name: /^Mail/u }).click();
  await page
    .getByRole("tabpanel")
    .getByRole("button", { name: /Welcome to Gnomefield!/u })
    .click();
  await expect(page.getByRole("button", { name: "Back to the mail" })).toBeVisible();
  expect(await axeViolations(page)).toEqual([]);
});

test("opens the slot menu with the keyboard and has no accessibility violations", async ({
  page,
}) => {
  await expect(page.getByRole("button", { name: "Play" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Slot 1 New game" })).toBeFocused();
  // The slot's menu button comes right after the slot.
  await page.keyboard.press("Tab");
  const actions = page.getByRole("button", { name: "Actions for slot 1" });
  await expect(actions).toBeFocused();
  await expectVisibleFocus(page);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem", { name: "Import" })).toBeFocused();
  await expectVisibleFocus(page);
  expect(await axeViolations(page)).toEqual([]);
});

test("announces a hint of the game command hint only in the terminal", async ({ page }) => {
  await startGame(page);
  await typeInputs(page, ["hint"]);
  await expect(page.getByRole("log")).toContainText("Hint 1 of 3");
  await expect(page.locator(".ticket__hint-label")).toHaveText(["Hint 1 of 3"]);
  const announcement = page.locator(".ticket__hint-announcement");
  await expect(announcement).toHaveText("");
  await page.keyboard.press("F1");
  await expect(announcement).toContainText("Hint 2 of 3");
  await expect(commandLine(page)).toBeFocused();
});

test("shows the terminal alone at the largest font size in the smallest window", async ({
  electronApp,
  page,
}) => {
  await useSmallestWindow(electronApp);
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("tab", { name: "Display" }).click();
  const slider = page.getByRole("slider", { name: "Font size" });
  await slider.focus();
  await page.keyboard.press("End");
  await expect(slider).toHaveAttribute("aria-valuetext", "200%");
  // Esc goes back to the start screen with the focus on Settings; Play is just before it.
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Settings" })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await startGame(page);
  await expect(page.locator(".game-screen__frame")).toHaveAttribute("data-layout", "compact");
  const sidePanelHint = page.getByRole("button", { name: "F3 Side panel" });
  await expect(sidePanelHint).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("tabpanel", { name: "Tickets" })).toBeHidden();
  // The terminal has the whole width: far more columns than next to the side panel.
  const columns = await page.evaluate(() => {
    const page = document.querySelector(".terminal__page");
    const measure = document.querySelector(".terminal__measure");
    return page === null || measure === null
      ? 0
      : page.clientWidth / (measure.getBoundingClientRect().width / 10);
  });
  expect(columns).toBeGreaterThanOrEqual(40);
  // Nothing sticks out of the window, and the key hints are all on screen.
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    ),
  ).toBe(true);
  await expect(page.getByRole("button", { name: "Esc Menu" })).toBeInViewport({ ratio: 1 });
  expect(await axeViolations(page)).toEqual([]);

  await page.keyboard.press("F3");
  await expect(page.getByRole("tab", { name: "Tickets" })).toBeFocused();
  await expectVisibleFocus(page);
  await expect(page.getByRole("main", { name: "Side panel" })).toBeVisible();
  await expect(page.locator(".terminal")).toBeHidden();
  await expect(sidePanelHint).toHaveAttribute("aria-expanded", "true");
  expect(await axeViolations(page)).toEqual([]);

  await page.keyboard.press("F3");
  await expect(commandLine(page)).toBeFocused();
  await expect(page.getByRole("tabpanel", { name: "Tickets" })).toBeHidden();
  // F1 shows the hint in the side panel, which the Tickets tab's focus leads to.
  await page.keyboard.press("F1");
  await expect(page.getByRole("tab", { name: "Tickets" })).toBeFocused();
  await expect(page.locator(".ticket__hint-label")).toHaveText(["Hint 1 of 3"]);
  await expect(page.locator(".ticket__hint-label")).toBeVisible();
});
