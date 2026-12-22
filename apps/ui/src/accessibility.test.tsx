// @vitest-environment jsdom
// Accessibility tests of the whole app (ROADMAP M3.14, ADR 0122). axe-core checks every main
// screen and every state the player can see for the rules of WCAG 2.2 A and AA and axe's best
// practices: the start screen, the save slot screen with its slot menu and the question before a
// slot is deleted, the new game screen, the settings in every category, the game screen with the
// terminal, the ticket, its hints and its explanation, the inbox, the mail, the handbook, the
// dossier, the toasts, the promotion's card, the chapter map, the playground, the pause menu, the
// settings dialog with its question before a new language, Sandbox mode and the compact layout
// (ADR 0124). jsdom lays nothing out,
// so colour contrast is left to the token contrast tests and the end-to-end tests in the real
// window, which run axe-core there too.
//
// The keyboard-only play test starts a new game and solves the first two tickets in both languages
// with the keyboard alone, as the game promises (ADR 0020): every step says where the focus is, and
// the focus is never lost, hidden or covered. `focus-styles.test.ts` proves that the focus shows
// there.
import { DEFAULT_SETTINGS, newSaveGame, type Settings } from "@penguin-ops/gameplay";
import { MANDATORY_LANGUAGES, type MandatoryLanguage } from "@penguin-ops/content";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, beforeAll, describe, expect, test, vi } from "vitest";

import { App } from "./app";
import { loadTestContent } from "./content/test-content";
import type { SaveFilesApi } from "./desktop-api";
import { EMPTY_SLOT, type SlotState } from "./saves/save-slots";

const content = loadTestContent();

/** The axe-core rule sets that the game must meet, as in the end-to-end tests. */
const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];

/**
 * The accessibility violations of the page as it is now, one line per rule with the elements that
 * break it, so that a failing test names them. Colour contrast needs a layout, which jsdom does
 * not have.
 */
async function axeViolations(): Promise<string[]> {
  const results = await axe.run(document, {
    runOnly: { type: "tag", values: AXE_TAGS },
    rules: { "color-contrast": { enabled: false } },
  });
  return results.violations.map(
    ({ id, nodes }) => `${id}: ${nodes.map((node) => node.target.join(" ")).join(", ")}`,
  );
}

/**
 * The time a test that plays through several screens and runs axe-core many times may take; on a
 * busy machine it takes longer than Vitest's five seconds.
 */
const SLOW_TEST_TIMEOUT = 30_000;

/** Expects axe-core to find no violations in the page as it is now. */
async function expectNoViolations(): Promise<void> {
  expect(await axeViolations()).toEqual([]);
}

/** Fakes of the desktop's files that keep what the app writes and change nothing else. */
function renderApp(
  language: MandatoryLanguage = "en",
  slots: readonly SlotState[] = [EMPTY_SLOT, EMPTY_SLOT, EMPTY_SLOT],
) {
  const saveFiles: Omit<SaveFilesApi, "readSlots" | "restoreBackup"> = {
    writeSlot: () => Promise.resolve(),
    deleteSlot: () => Promise.resolve(),
    exportSave: () => Promise.resolve("canceled"),
    importSave: () => Promise.resolve({ kind: "canceled" }),
  };
  const settings: Settings = { ...DEFAULT_SETTINGS, language, fullscreen: false };
  return render(
    <App
      info={{ name: "PenguinOps", version: "1.2.3", developerMode: false }}
      content={content}
      locale="en-US"
      settings={settings}
      settingsFile={{ write: () => Promise.resolve() }}
      display={{ setFullscreen: () => Promise.resolve(), setFullscreenListener: () => undefined }}
      onSettingsError={() => undefined}
      sounds={{ play: () => undefined }}
      reservedUserNames={new Set(["root"])}
      slots={slots}
      saveFiles={saveFiles}
      now={() => 1_795_168_800_000}
      setCloseHandler={() => undefined}
      onSaveError={() => undefined}
      onQuit={() => undefined}
    />,
  );
}

/** The element with the keyboard focus, which must be one the player can see and use. */
function focused(): HTMLElement {
  const element = document.activeElement;
  if (!(element instanceof HTMLElement) || element === document.body) {
    throw new Error("The focus is lost: no element has it.");
  }
  if (element.closest("[hidden], [inert]") !== null) {
    throw new Error(`The focus is on a hidden or inert element: ${element.outerHTML}`);
  }
  return element;
}

/** Types every input of the level's first reference solution into the terminal. */
async function solve(levelId: string): Promise<void> {
  const solution = content.levels.get(levelId)?.solutions[0];
  if (solution === undefined) {
    throw new Error(`The level "${levelId}" has no solution.`);
  }
  for (const input of solution) {
    expect(focused().classList.contains("terminal__input")).toBe(true);
    await userEvent.keyboard(`${input.replaceAll("{", "{{").replaceAll("[", "[[")}{Enter}`);
  }
}

/** The texts the keyboard-only test finds its way by, in both languages. */
const TEXTS: Readonly<
  Record<
    MandatoryLanguage,
    {
      play: string;
      continue: string;
      slot: string;
      name: string;
      input: string;
      backToWork: string;
      solved: string;
      printer: string;
      main: string;
      menu: string;
    }
  >
> = {
  en: {
    play: "Play",
    continue: "Continue",
    slot: "Slot 1 New game",
    name: "Your name",
    input: "Command line",
    backToWork: "Back to work",
    solved: "Solved",
    printer: "The printer on the second floor New",
    main: "Main menu",
    menu: "Paused",
  },
  de: {
    play: "Spielen",
    continue: "Weiterspielen",
    slot: "Spielstand 1 Neues Spiel",
    name: "Dein Name",
    input: "Befehlszeile",
    backToWork: "Zurück an die Arbeit",
    solved: "Gelöst",
    printer: "Der Drucker im zweiten Stock Neu",
    main: "Hauptmenü",
    menu: "Pause",
  },
};

/** jsdom lays nothing out, so it has no scrollIntoView; the panels scroll. */
beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn<Element["scrollIntoView"]>();
  // The title that index.html gives the page; the app sets the document's language itself.
  document.title = "PenguinOps";
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the axe-core check", () => {
  test("finds the violations it is meant to find, so that a clean result means something", async () => {
    // The app sets the document's language; this page has none of the app.
    document.documentElement.lang = "en";
    render(
      <main>
        <h1>Check</h1>
        <button type="button" />
        <img src="logo.svg" />
      </main>,
    );
    const violations = await axeViolations();
    expect(violations.map((line) => line.split(":")[0])).toEqual(["button-name", "image-alt"]);
  });
});

describe("keyboard-only play", () => {
  test.each(MANDATORY_LANGUAGES)(
    "starts a new game and solves two tickets with the keyboard alone in %s",
    async (language) => {
      const expected = TEXTS[language];
      renderApp(language);
      // The start screen: Play has the focus.
      expect(focused()).toBe(screen.getByRole("button", { name: expected.play }));
      await expectNoViolations();
      await userEvent.keyboard("{Enter}");
      // The save slot screen: the first slot has the focus.
      expect(focused()).toBe(screen.getByRole("button", { name: expected.slot }));
      await expectNoViolations();
      await userEvent.keyboard("{Enter}");
      // The new game screen: the name field has the focus, and Enter starts the game.
      expect(focused()).toBe(screen.getByRole("textbox", { name: expected.name }));
      await userEvent.keyboard("Max");
      await expectNoViolations();
      await userEvent.keyboard("{Enter}");
      // The game: the terminal's input line has the focus.
      expect(focused()).toBe(screen.getByRole("textbox", { name: expected.input }));
      await expectNoViolations();
      await solve("first-steps");
      // Solving the first chapter promotes the player: the card has the focus.
      expect(focused()).toBe(screen.getByRole("button", { name: expected.backToWork }));
      await expectNoViolations();
      await userEvent.keyboard("{Enter}");
      expect(focused()).toBe(screen.getByRole("textbox", { name: expected.input }));
      expect(screen.getByRole("status").textContent).toBe(expected.solved);
      // Shift+Tab goes back from the terminal to the next ticket that the solved one offers.
      await userEvent.tab({ shift: true });
      expect(focused()).toBe(screen.getByRole("button", { name: expected.printer }));
      await expectNoViolations();
      await userEvent.keyboard("{Enter}");
      expect(focused()).toBe(screen.getByRole("textbox", { name: expected.input }));
      await solve("printer-floor2");
      // Chapter 1 promotes nobody (ADR 0132): no card, the input line keeps the focus.
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(focused()).toBe(screen.getByRole("textbox", { name: expected.input }));
      expect(screen.getByRole("status").textContent).toBe(expected.solved);
      await expectNoViolations();
      // Esc opens the pause menu, and three Tabs reach Main menu.
      await userEvent.keyboard("{Escape}");
      expect(screen.getByRole("dialog", { name: expected.menu })).toBeDefined();
      await userEvent.tab();
      await userEvent.tab();
      await userEvent.tab();
      expect(focused()).toBe(screen.getByRole("button", { name: expected.main }));
      await userEvent.keyboard("{Enter}");
      // Back on the start screen, Continue has the focus, and Enter plays the save again.
      expect(focused()).toBe(screen.getByRole("button", { name: expected.continue }));
      await expectNoViolations();
      await userEvent.keyboard("{Enter}");
      expect(focused()).toBe(screen.getByRole("textbox", { name: expected.input }));
    },
    SLOW_TEST_TIMEOUT,
  );

  test("reaches every tab of the side panel and comes back to the terminal", async () => {
    renderApp();
    await userEvent.keyboard("{Enter}{Enter}Max{Enter}");
    const input = screen.getByRole("textbox", { name: "Command line" });
    expect(focused()).toBe(input);
    // Start again, back to the inbox, the ticket's panel, then the chosen tab.
    await userEvent.tab({ shift: true });
    await userEvent.tab({ shift: true });
    await userEvent.tab({ shift: true });
    await userEvent.tab({ shift: true });
    expect(focused()).toBe(screen.getByRole("tab", { name: "Tickets" }));
    for (const name of [/^Mail/u, /^Handbook$/u, /^Dossier$/u]) {
      await userEvent.keyboard("{ArrowRight}");
      expect(focused()).toBe(screen.getByRole("tab", { name, selected: true }));
      await expectNoViolations();
    }
    // Tab leaves the tabs for the dossier's panel and goes on to the terminal.
    await userEvent.tab();
    expect(focused()).toBe(screen.getByRole("tabpanel", { name: "Dossier" }));
    await userEvent.tab();
    expect(focused()).toBe(input);
  });
});

describe("axe-core on every screen and state", () => {
  test("finds no violations on the main menu's screens and the settings", async () => {
    renderApp("en", [EMPTY_SLOT, gameSlot(), EMPTY_SLOT]);
    await userEvent.click(screen.getByRole("button", { name: "Settings" }));
    for (const category of ["General", "Display", "Sound"]) {
      await userEvent.click(screen.getByRole("tab", { name: category }));
      await expectNoViolations();
    }
    await userEvent.click(screen.getByRole("button", { name: "Back" }));
    await userEvent.click(screen.getByRole("button", { name: "Play" }));
    await expectNoViolations();
    // The slot menu of a slot with a game, and the question before it is deleted.
    await userEvent.click(screen.getByRole("button", { name: "Actions for slot 2" }));
    expect(screen.getByRole("menu")).toBeDefined();
    await expectNoViolations();
    await userEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
    expect(screen.getByRole("alertdialog", { name: "Delete slot 2?" })).toBeDefined();
    await expectNoViolations();
    await userEvent.keyboard("{Escape}");
    // The new game screen, with its problems shown.
    await userEvent.click(screen.getByRole("button", { name: "Slot 1 New game" }));
    await expectNoViolations();
    await userEvent.click(screen.getByRole("button", { name: "Start game" }));
    expect(screen.getByText("Enter your name.")).toBeDefined();
    await expectNoViolations();
  });

  test(
    "finds no violations in the game's tabs, toasts, cards and menus",
    async () => {
      renderApp();
      await userEvent.keyboard("{Enter}{Enter}Max{Enter}");
      // The toast of the welcome mail is shown.
      expect(
        within(screen.getByRole("region", { name: "Notifications" })).getAllByRole("button"),
      ).not.toHaveLength(0);
      await userEvent.keyboard("{F1}hint{Enter}help{Enter}help ls{Enter}ls /nowhere{Enter}");
      await expectNoViolations();
      await solve("first-steps");
      expect(screen.getByRole("dialog", { name: "Promotion Trainee" })).toBeDefined();
      await expectNoViolations();
      await userEvent.keyboard("{Enter}");
      // The explanation, the next ticket and the toasts of the achievements.
      await expectNoViolations();
      await userEvent.click(screen.getByRole("tab", { name: /^Mail/u }));
      await expectNoViolations();
      await userEvent.click(
        within(screen.getByRole("tabpanel")).getByRole("button", { name: /Welcome to the team!/u }),
      );
      expect(screen.getByRole("button", { name: "Back to the mail" })).toBeDefined();
      await expectNoViolations();
      await userEvent.click(screen.getByRole("tab", { name: "Handbook" }));
      await userEvent.type(screen.getByRole("searchbox", { name: "Search the handbook" }), "zzz");
      expect(screen.getByText("No command you have learned matches your search.")).toBeDefined();
      await expectNoViolations();
      await userEvent.clear(screen.getByRole("searchbox", { name: "Search the handbook" }));
      await userEvent.click(screen.getByRole("button", { name: /^cd /u }));
      expect(screen.getByRole("article", { name: "cd" })).toBeDefined();
      await expectNoViolations();
      await userEvent.click(screen.getByRole("tab", { name: "Dossier" }));
      await expectNoViolations();
      await userEvent.click(screen.getByRole("tab", { name: "Tickets" }));
      await userEvent.click(screen.getByRole("button", { name: "Back to the inbox" }));
      expect(screen.getByRole("heading", { level: 2, name: "Inbox" })).toBeDefined();
      await expectNoViolations();
      // The chapter map (ADR 0167), then a visit to the playground (ADR 0166).
      await userEvent.click(screen.getByRole("button", { name: "Chapter map" }));
      expect(screen.getByRole("dialog", { name: "The Gnomefield building" })).toBeDefined();
      await expectNoViolations();
      await userEvent.keyboard("{Escape}");
      await userEvent.click(screen.getByRole("button", { name: "Playground Free practice" }));
      expect(screen.getByRole("article", { name: "Playground" })).toBeDefined();
      await expectNoViolations();
      // The pause menu, the settings dialog and its question before a new language.
      await userEvent.keyboard("{Escape}");
      expect(screen.getByRole("dialog", { name: "Paused" })).toBeDefined();
      await expectNoViolations();
      await userEvent.click(screen.getByRole("button", { name: "Settings" }));
      await expectNoViolations();
      await userEvent.click(screen.getByRole("radio", { name: "Deutsch" }));
      expect(screen.getByRole("alertdialog", { name: "Switch the language?" })).toBeDefined();
      await expectNoViolations();
    },
    SLOW_TEST_TIMEOUT,
  );

  test("finds no violations in a Sandbox game, with its promotion as a toast", async () => {
    renderApp();
    await userEvent.click(screen.getByRole("button", { name: "Play" }));
    await userEvent.click(screen.getByRole("button", { name: "Slot 1 New game" }));
    await userEvent.type(screen.getByRole("textbox", { name: "Your name" }), "Max");
    await userEvent.click(screen.getByRole("radio", { name: "Sandbox" }));
    await userEvent.click(screen.getByRole("button", { name: "Start game" }));
    await userEvent.click(screen.getByRole("tab", { name: "Mail" }));
    await expectNoViolations();
    await userEvent.click(screen.getByRole("textbox", { name: "Command line" }));
    await solve("first-steps");
    expect(
      within(screen.getByRole("region", { name: "Notifications" })).getByRole("button", {
        name: /You are now Trainee/u,
      }),
    ).toBeDefined();
    await expectNoViolations();
  });

  test("finds no violations in the compact layout, with the terminal or the side panel", async () => {
    // A window narrower than the compact layout's limit, measured once without ResizeObserver.
    vi.stubGlobal("ResizeObserver", undefined);
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement,
    ) {
      if (this.classList.contains("game-screen__frame")) {
        return DOMRect.fromRect({ width: 480 });
      }
      return DOMRect.fromRect({
        width: this.classList.contains("game-screen__layout-probe") ? 864 : 0,
      });
    });
    renderApp();
    await userEvent.keyboard("{Enter}{Enter}Max{Enter}");
    expect(screen.getByRole("button", { name: "F3 Side panel" })).toBeDefined();
    await expectNoViolations();
    await userEvent.keyboard("{F3}");
    expect(focused()).toBe(screen.getByRole("tab", { name: "Tickets" }));
    expect(screen.getByRole("main", { name: "Side panel" })).toBeDefined();
    await expectNoViolations();
    await act(async () => {
      await userEvent.keyboard("{F3}");
    });
    expect(focused()).toBe(screen.getByRole("textbox", { name: "Command line" }));
  });
});

/** A save slot that holds a new game of Max, for the slot menu's entries of a game. */
function gameSlot(): SlotState {
  return {
    kind: "game",
    save: newSaveGame({ playerName: "Max", userName: "max", mode: "story" }, "first-steps", 0),
  };
}
