// @vitest-environment jsdom
// Tests of the game screen in both languages: the areas of the workplace layout as landmarks, the
// terminal that has the focus and plays the level, the ticket in the tickets panel and the top
// bar that follow the player's progress (ADR 0097), the hints that F1 or its key hint shows and the
// explanation after solving (ADR 0098), and the pause menu that Esc or the key hint opens and
// closes, with the settings dialog in its place (ADR 0109). It plays the sound of every change in
// the open ticket (ADR 0113). It delivers the mails of opened and solved tickets, shows them in the
// Mail tab and marks an opened mail read (ADR 0115), in Story mode only (ADR 0121). The ticket panel
// announces a hint of F1 and the terminal one of `hint` (ADR 0123); the compact layout shows the
// terminal or the side panel, switched with F3 (ADR 0124). A ticket starts again after a question
// (ADR 0182).
import { type Content, MANDATORY_LANGUAGES, type MandatoryLanguage } from "@penguin-ops/content";
import {
  GAME_START_TIME,
  type GameMode,
  type MailRecord,
  newSaveGame,
  newTicketRecord,
  type SaveGame,
  type TicketRecord,
  workdayTime,
} from "@penguin-ops/gameplay";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";

import { loadTestContent } from "../content/test-content";
import { COMPANION_DURATION_MS } from "../companion/penguin-companion";
import { TOAST_DURATION_MS } from "../toasts/toasts";
import { type PlaySound, SoundsProvider } from "../sounds/sounds-context";
import { TextsProvider } from "../texts/texts-context";
import { createTexts } from "../texts/ui-texts";
import { type GameProgress, GameScreen } from "./game-screen";

const content = loadTestContent();
const { uiCatalogs } = content;

const EXPECTED: Readonly<
  Record<
    MandatoryLanguage,
    {
      title: string;
      sidePanel: string;
      terminal: string;
      input: string;
      menuHint: string;
      completeHint: string;
      hintHint: string;
      handbookHint: string;
      tickets: string;
      pause: string;
    }
  >
> = {
  en: {
    title: "Workplace",
    sidePanel: "Side panel",
    terminal: "Terminal",
    input: "Command line",
    menuHint: "Esc Menu",
    completeHint: "Tab Complete",
    hintHint: "F1 Hint",
    handbookHint: "F2 Handbook",
    tickets: "Tickets",
    pause: "Paused",
  },
  de: {
    title: "Arbeitsplatz",
    sidePanel: "Seitenleiste",
    terminal: "Terminal",
    input: "Befehlszeile",
    menuHint: "Esc Menü",
    completeHint: "Tab Vervollständigen",
    hintHint: "F1 Hinweis",
    handbookHint: "F2 Handbuch",
    tickets: "Tickets",
    pause: "Pause",
  },
};

/** A new game of Max in `mode` that starts with `firstTicket`. */
function newGame(firstTicket = "first-steps", mode: GameMode = "story"): SaveGame {
  return newSaveGame({ playerName: "Max", userName: "max", mode }, firstTicket, 0);
}

/**
 * The game screen of a new game that starts with `firstTicket`, or of `save`. A first ticket
 * outside the first chapter is only open in Sandbox mode.
 */
function renderGameScreen(
  language: MandatoryLanguage = "en",
  firstTicket = "first-steps",
  mode: GameMode = firstTicket === "first-steps" ? "story" : "sandbox",
  save: SaveGame = newGame(firstTicket, mode),
  saveFailed = false,
  gameContent: Content = content,
) {
  const onMainMenu = vi.fn<() => void>();
  const onProgress = vi.fn<(progress: GameProgress, autosave: boolean) => void>();
  const play = vi.fn<PlaySound>();
  const view = render(
    <TextsProvider texts={createTexts(uiCatalogs, language)}>
      <SoundsProvider play={play}>
        <GameScreen
          content={gameContent}
          save={save}
          onProgress={onProgress}
          saveFailed={saveFailed}
          onMainMenu={onMainMenu}
          settingsDialog={settingsStub}
        />
      </SoundsProvider>
    </TextsProvider>,
  );
  return { onMainMenu, onProgress, play, view };
}

/** A stand-in for the app's settings dialog: the dialog itself has tests of its own. */
function settingsStub(onBack: () => void) {
  return (
    <div role="dialog" aria-label="Settings stub">
      <button type="button" onClick={onBack}>
        Back from the stub
      </button>
    </div>
  );
}

function settingsDialog() {
  return screen.queryByRole("dialog", { name: "Settings stub" });
}

function pauseMenu() {
  return screen.queryByRole("dialog", { name: "Paused" });
}

function menuHint() {
  return screen.getByRole("button", { name: "Esc Menu" });
}

function commandLine() {
  return screen.getByRole("textbox", { name: "Command line" });
}

/** The element that holds the four areas and turns inert while the pause menu is open. */
function frame() {
  const frameElement = screen.getByRole("banner", { hidden: true }).parentElement;
  if (frameElement === null) {
    throw new Error("The top bar has no parent.");
  }
  return frameElement;
}

/** The ticket's title, step and state in the top bar. */
function guideWords() {
  const words = screen.getByRole("banner").querySelector(".guide-words");
  if (words === null) {
    throw new Error("The top bar has no guide words.");
  }
  return words;
}

/** The ticket in the tickets panel. */
function ticket() {
  return screen.getByRole("article");
}

/** The labels of the hints the ticket panel shows, such as "Hint 1 of 3". */
function hintLabels() {
  return [...document.querySelectorAll(".ticket__hint-label")].map((label) => label.textContent);
}

const TICKETS: Readonly<
  Record<
    MandatoryLanguage,
    {
      firstDay: string;
      tidyingUp: string;
      firstSteps: string;
      welcome: string;
      backup: string;
      solved: string;
      step: (current: number) => string;
      updates: string;
      backupDone: string;
      movedConfig: string;
      hint: (number: number) => string;
      explanation: string;
      next: string;
    }
  >
> = {
  en: {
    firstDay: "First day",
    tidyingUp: "Tidying up",
    firstSteps: "First steps",
    welcome: "Welcome to the IT department!",
    backup: "Backup before the switch update",
    solved: "Solved",
    step: (current) => `Step ${String(current)} of 2`,
    updates: "Updates",
    backupDone: "Step doneThe backup is safe.",
    movedConfig: "TipThe configuration is now only in ~/backup",
    hint: (number) => `Hint ${String(number)} of 3`,
    explanation: "What you learned",
    next: "Next ticket",
  },
  de: {
    firstDay: "Der erste Tag",
    tidyingUp: "Aufräumen",
    firstSteps: "Erste Schritte",
    welcome: "Willkommen in der IT-Abteilung!",
    backup: "Backup vor dem Switch-Update",
    solved: "Gelöst",
    step: (current) => `Schritt ${String(current)} von 2`,
    updates: "Verlauf",
    backupDone: "Schritt erledigtDas Backup ist in Sicherheit.",
    movedConfig: "TippDie Konfiguration liegt jetzt nur noch in ~/backup",
    hint: (number) => `Hinweis ${String(number)} von 3`,
    explanation: "Was du gelernt hast",
    next: "Nächstes Ticket",
  },
};

/** jsdom lays nothing out, so it has no scrollIntoView; the ticket panel scrolls new messages. */
const scrollIntoView = vi.fn<Element["scrollIntoView"]>();

beforeAll(() => {
  Element.prototype.scrollIntoView = scrollIntoView;
});

afterEach(() => {
  cleanup();
});

describe("GameScreen", () => {
  test.each(MANDATORY_LANGUAGES)("shows the four areas as landmarks in %s", (language) => {
    renderGameScreen(language);
    const { title, sidePanel, terminal } = EXPECTED[language];
    expect(screen.getByRole("banner")).toBeDefined();
    expect(screen.getByRole("complementary", { name: sidePanel })).toBeDefined();
    expect(screen.getByRole("main", { name: terminal })).toBeDefined();
    expect(screen.getByRole("contentinfo")).toBeDefined();
    // The heading names the screen for screen readers; the areas show where the player is.
    const heading = screen.getByRole("heading", { level: 1, name: title });
    expect(heading.className).toBe("visually-hidden");
  });

  test.each(MANDATORY_LANGUAGES)("gives the terminal's input line the focus in %s", (language) => {
    renderGameScreen(language);
    const input = screen.getByRole("textbox", { name: EXPECTED[language].input });
    expect(input).toBe(document.activeElement);
    const hint = screen.getByRole("button", { name: EXPECTED[language].menuHint });
    expect(hint.getAttribute("aria-keyshortcuts")).toBe("Escape");
    expect(hint.querySelector("kbd")?.textContent).toBe("Esc");
  });

  test.each(MANDATORY_LANGUAGES)(
    "shows the key hints of the keys that work in the footer in %s",
    (language) => {
      renderGameScreen(language);
      const { completeHint, menuHint: menu, hintHint, handbookHint } = EXPECTED[language];
      const footer = screen.getByRole("contentinfo");
      const hints = [...footer.querySelectorAll(".key-hint")];
      expect(hints.map((hint) => hint.textContent)).toEqual([
        hintHint,
        handbookHint,
        completeHint,
        menu,
      ]);
      const hint = screen.getByRole("button", { name: hintHint });
      expect(hint.getAttribute("aria-keyshortcuts")).toBe("F1");
      expect(hint.querySelector("kbd")?.textContent).toBe("F1");
      const handbook = screen.getByRole("button", { name: handbookHint });
      expect(handbook.getAttribute("aria-keyshortcuts")).toBe("F2");
      // The terminal answers Tab itself, so its hint is text, not a button.
      expect(hints[2]?.tagName).toBe("SPAN");
      expect(hints[2]?.querySelector("kbd")?.textContent).toBe("Tab");
      expect(screen.queryByRole("button", { name: completeHint })).toBeNull();
    },
  );

  test.each(MANDATORY_LANGUAGES)("shows the side panel's tabs in %s", (language) => {
    renderGameScreen(language);
    const { sidePanel, tickets } = EXPECTED[language];
    const panel = screen.getByRole("complementary", { name: sidePanel });
    const tab = screen.getByRole("tab", { name: tickets, selected: true });
    expect(panel.contains(tab)).toBe(true);
    expect(screen.getAllByRole("tab")).toHaveLength(4);
  });

  test("leaves the terminal for the ticket's buttons, the ticket and the tabs with Shift+Tab", async () => {
    renderGameScreen();
    await userEvent.tab({ shift: true });
    expect(screen.getByRole("button", { name: "Start again" })).toBe(document.activeElement);
    await userEvent.tab({ shift: true });
    expect(screen.getByRole("button", { name: "Back to the inbox" })).toBe(document.activeElement);
    await userEvent.tab({ shift: true });
    expect(screen.getByRole("tabpanel", { name: "Tickets" })).toBe(document.activeElement);
    await userEvent.tab({ shift: true });
    expect(screen.getByRole("tab", { name: "Tickets" })).toBe(document.activeElement);
  });

  test("keeps the terminal's focus and input when the player switches tabs", async () => {
    renderGameScreen();
    await userEvent.keyboard("pw");
    await userEvent.tab({ shift: true });
    await userEvent.tab({ shift: true });
    await userEvent.tab({ shift: true });
    await userEvent.tab({ shift: true });
    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: /^Mail/u, selected: true })).toBe(
      document.activeElement,
    );
    // The panel, then the row of the welcome mail, then the terminal.
    await userEvent.tab();
    await userEvent.tab();
    await userEvent.tab();
    expect(commandLine()).toBe(document.activeElement);
    await userEvent.keyboard("d{Enter}");
    expect(screen.getByRole("log").textContent).toContain("max@it-pc03:~$ pwd");
  });

  test("opens the pause menu with Esc from a tab and gives the focus back to it", async () => {
    renderGameScreen();
    await userEvent.tab({ shift: true });
    await userEvent.tab({ shift: true });
    await userEvent.tab({ shift: true });
    await userEvent.tab({ shift: true });
    await userEvent.keyboard("{Escape}");
    expect(pauseMenu()).not.toBeNull();
    await userEvent.keyboard("{Escape}");
    expect(screen.getByRole("tab", { name: "Tickets" })).toBe(document.activeElement);
  });

  test("plays the level in the terminal as the player", async () => {
    renderGameScreen();
    const terminal = screen.getByRole("log", { name: "Terminal output" });
    expect(terminal.textContent).toContain("max@it-pc03:~$");
    await userEvent.keyboard("cd welcome{Enter}");
    expect(terminal.textContent).toContain("max@it-pc03:~/welcome$");
  });

  test("opens the pause menu with Esc from the terminal and keeps the input line", async () => {
    renderGameScreen();
    await userEvent.keyboard("ls");
    await userEvent.keyboard("{Escape}");
    expect(pauseMenu()).not.toBeNull();
    await userEvent.keyboard("{Escape}");
    expect(commandLine()).toBe(document.activeElement);
    await userEvent.keyboard(" -a{Enter}");
    expect(screen.getByRole("log").textContent).toContain("max@it-pc03:~$ ls -a");
  });

  test("starts without the pause menu", () => {
    renderGameScreen();
    expect(pauseMenu()).toBeNull();
    expect(frame().hasAttribute("inert")).toBe(false);
  });

  test.each(MANDATORY_LANGUAGES)("opens the pause menu with Esc in %s", async (language) => {
    renderGameScreen(language);
    await userEvent.keyboard("{Escape}");
    expect(screen.getByRole("dialog", { name: EXPECTED[language].pause })).toBeDefined();
  });

  test("makes the game inert and focuses Continue while the pause menu is open", async () => {
    renderGameScreen();
    await userEvent.keyboard("{Escape}");
    expect(frame().hasAttribute("inert")).toBe(true);
    expect(screen.getByRole("button", { name: "Continue" })).toBe(document.activeElement);
  });

  test("opens the pause menu when the player clicks the key hint", async () => {
    renderGameScreen();
    await userEvent.click(menuHint());
    expect(pauseMenu()).not.toBeNull();
  });

  test("opens the pause menu with Enter on the focused key hint", async () => {
    renderGameScreen();
    menuHint().focus();
    await userEvent.keyboard("{Enter}");
    expect(pauseMenu()).not.toBeNull();
  });

  test("opens the pause menu with Esc wherever the focus is", async () => {
    renderGameScreen();
    commandLine().blur();
    await userEvent.keyboard("{Escape}");
    expect(pauseMenu()).not.toBeNull();
  });

  test("keeps the pause menu open while Esc is held down", async () => {
    renderGameScreen();
    await userEvent.keyboard("{Escape>3/}");
    expect(pauseMenu()).not.toBeNull();
  });

  test("closes the pause menu with a second Esc and gives the focus back", async () => {
    renderGameScreen();
    await userEvent.keyboard("{Escape}");
    await userEvent.keyboard("{Escape}");
    expect(pauseMenu()).toBeNull();
    expect(frame().hasAttribute("inert")).toBe(false);
    expect(commandLine()).toBe(document.activeElement);
  });

  test("closes the pause menu with Continue and gives the focus back", async () => {
    renderGameScreen();
    await userEvent.click(menuHint());
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(pauseMenu()).toBeNull();
    expect(menuHint()).toBe(document.activeElement);
  });

  test("gives the focus to the terminal when it was on no control before the pause", async () => {
    renderGameScreen();
    commandLine().blur();
    await userEvent.keyboard("{Escape}");
    await userEvent.keyboard("{Escape}");
    expect(commandLine()).toBe(document.activeElement);
  });

  test("opens and closes the pause menu again and again", async () => {
    renderGameScreen();
    for (let round = 0; round < 3; round += 1) {
      await userEvent.keyboard("{Escape}");
      expect(pauseMenu()).not.toBeNull();
      await userEvent.keyboard("{Escape}");
      expect(pauseMenu()).toBeNull();
    }
  });

  test("leaves for the main menu from the pause menu", async () => {
    const { onMainMenu } = renderGameScreen();
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("button", { name: "Main menu" }));
    expect(onMainMenu).toHaveBeenCalledExactlyOnceWith();
  });

  test("shows the settings in place of the pause menu and keeps the game inert", async () => {
    renderGameScreen();
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("button", { name: "Settings" }));
    expect(settingsDialog()).not.toBeNull();
    expect(pauseMenu()).toBeNull();
    expect(frame().hasAttribute("inert")).toBe(true);
  });

  test("returns from the settings to the pause menu with the focus on Settings", async () => {
    renderGameScreen();
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("button", { name: "Settings" }));
    await userEvent.click(screen.getByRole("button", { name: "Back from the stub" }));
    expect(settingsDialog()).toBeNull();
    expect(screen.getByRole("button", { name: "Settings" })).toBe(document.activeElement);
    // Esc from there returns to the game, where the player was.
    await userEvent.keyboard("{Escape}");
    expect(pauseMenu()).toBeNull();
    expect(commandLine()).toBe(document.activeElement);
  });

  test("leaves Esc to the settings while they are open", async () => {
    renderGameScreen();
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("button", { name: "Settings" }));
    await userEvent.keyboard("{Escape}");
    expect(settingsDialog()).not.toBeNull();
    expect(pauseMenu()).toBeNull();
  });

  test("focuses Continue when the pause menu opens again after the settings", async () => {
    renderGameScreen();
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("button", { name: "Settings" }));
    await userEvent.click(screen.getByRole("button", { name: "Back from the stub" }));
    await userEvent.keyboard("{Escape}");
    await userEvent.keyboard("{Escape}");
    expect(screen.getByRole("button", { name: "Continue" })).toBe(document.activeElement);
  });

  test("never leaves the game with Esc alone", async () => {
    const { onMainMenu } = renderGameScreen();
    await userEvent.keyboard("{Escape}{Escape}{Escape}");
    expect(onMainMenu).not.toHaveBeenCalled();
    expect(pauseMenu()).not.toBeNull();
  });

  test.each(MANDATORY_LANGUAGES)(
    "shows the ticket in the tickets panel and its title in the top bar in %s",
    (language) => {
      renderGameScreen(language);
      const expected = TICKETS[language];
      const panel = screen.getByRole("tabpanel", { name: EXPECTED[language].tickets });
      expect(panel.contains(ticket())).toBe(true);
      expect(screen.getByRole("heading", { level: 2, name: expected.firstSteps })).toBeDefined();
      expect(ticket().textContent).toContain(expected.welcome);
      // A ticket with a single goal has no step to show until it is solved.
      expect(guideWords().textContent).toBe(`${expected.firstDay}${expected.firstSteps}`);
      expect(screen.getByRole("status").textContent).toBe("");
    },
  );

  test.each(MANDATORY_LANGUAGES)("shows the solved ticket in %s", async (language) => {
    renderGameScreen(language);
    const expected = TICKETS[language];
    await userEvent.keyboard("ls{Enter}");
    expect(screen.getByRole("status").textContent).toBe("");
    await userEvent.keyboard("cd welcome{Enter}");
    expect(screen.getByRole("status").textContent).toBe(expected.solved);
    expect(guideWords().textContent).toBe(
      `${expected.firstDay}${expected.firstSteps}${expected.solved}`,
    );
    // Solving shows the explanation and no message.
    expect(
      screen.getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent),
    ).toEqual([expected.explanation, expected.next]);
    expect(ticket().querySelector(".ticket__example code")?.textContent).toBe("cd ~/welcome");
  });

  test.each(MANDATORY_LANGUAGES)(
    "follows the steps, the step messages and the tips of a ticket in %s",
    async (language) => {
      const { view } = renderGameScreen(language, "switch-backup");
      const expected = TICKETS[language];
      const segments = () =>
        [...view.container.querySelectorAll(".ticket__segment")].map((segment) =>
          segment.className.replace("ticket__segment ticket__segment--", ""),
        );
      expect(guideWords().textContent).toBe(
        `${expected.tidyingUp}${expected.backup}${expected.step(1)}`,
      );
      expect(screen.getByRole("status").textContent).toBe(expected.step(1));
      expect(segments()).toEqual(["current", "open"]);

      // A typical mistake gives a tip.
      await userEvent.keyboard("mv ~/network/switch-floor2.conf ~/backup/{Enter}");
      expect(screen.getByRole("heading", { level: 3, name: expected.updates })).toBeDefined();
      const messages = () =>
        screen
          .getAllByRole("listitem")
          .filter((item) => item.closest(".ticket__messages") !== null);
      expect(messages()).toHaveLength(1);
      expect(messages()[0]?.textContent).toContain(expected.movedConfig);

      // The first step completes with its message, after the tip.
      await userEvent.keyboard("mv ~/backup/switch-floor2.conf ~/network/{Enter}");
      await userEvent.keyboard("cp ~/network/switch-floor2.conf ~/backup/{Enter}");
      expect(guideWords().textContent).toBe(
        `${expected.tidyingUp}${expected.backup}${expected.step(2)}`,
      );
      expect(screen.getByRole("status").textContent).toBe(expected.step(2));
      expect(segments()).toEqual(["done", "current"]);
      expect(messages()).toHaveLength(2);
      expect(messages()[1]?.textContent).toContain(expected.backupDone);

      // The last step solves the ticket.
      await userEvent.keyboard("mv ~/downloads/firmware-3.0.bin ~/network/firmware/{Enter}");
      expect(guideWords().textContent).toBe(
        `${expected.tidyingUp}${expected.backup}${expected.solved}`,
      );
      expect(screen.getByRole("status").textContent).toBe(expected.solved);
      expect(segments()).toEqual(["done", "done"]);
      expect(messages()).toHaveLength(2);
    },
  );

  test("announces the ticket's state, new hints and new messages politely", async () => {
    renderGameScreen("en", "switch-backup");
    const [hints, messages] = ticket().querySelectorAll("[aria-live]");
    expect(hints?.getAttribute("aria-live")).toBe("polite");
    expect(messages?.getAttribute("aria-live")).toBe("polite");
    expect(messages?.textContent).toBe("");
    await userEvent.keyboard("mv ~/network/switch-floor2.conf ~/backup/{Enter}");
    expect(messages?.textContent).toContain("The configuration is now only in");
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
    expect(hints?.textContent).toBe("");
    await userEvent.keyboard("{F1}");
    expect(hints?.textContent).toContain("Hint 1 of 3");
  });

  test.each(MANDATORY_LANGUAGES)(
    "marks an extra goal reached and announces it, also after solving, in %s",
    async (language) => {
      const { view } = renderGameScreen(language, "project-folders");
      const reached = language === "en" ? "Reached" : "Erreicht";
      const done = language === "en" ? "Extra goal reached" : "Extraziel erreicht";
      const goalState = () => view.container.querySelector(".ticket__goal-state")?.textContent;
      const [, messages] = ticket().querySelectorAll("[aria-live]");
      expect(goalState()).toBe(language === "en" ? "Open" : "Offen");
      await solve("project-folders");
      expect(screen.getByRole("status").textContent).toBe(TICKETS[language].solved);
      expect(goalState()).toBe(language === "en" ? "Open" : "Offen");
      await userEvent.keyboard("touch ~/projects/relaunch/README.txt{Enter}");
      expect(goalState()).toBe(reached);
      expect(messages?.querySelector(".ticket__message--extra-goal")?.textContent).toContain(
        `${done}+20 XP`,
      );
      // The extra goal is reached once: doing it again adds no message.
      await userEvent.keyboard("touch ~/projects/relaunch/README.txt{Enter}");
      expect(messages?.querySelectorAll(".ticket__message--extra-goal")).toHaveLength(1);
    },
  );

  test("keeps the ticket's progress while inputs change nothing in the game", async () => {
    renderGameScreen("en", "switch-backup");
    await userEvent.keyboard("cp ~/network/switch-floor2.conf ~/backup/{Enter}");
    await userEvent.keyboard("pwd{Enter}ls{Enter}{ArrowUp}{ArrowUp}");
    await userEvent.keyboard("{Control>}c{/Control}{Control>}l{/Control}");
    expect(screen.getByRole("status").textContent).toBe("Step 2 of 2");
    expect(
      screen.getAllByRole("listitem").filter((item) => item.closest(".ticket__messages") !== null),
    ).toHaveLength(1);
  });

  test.each(MANDATORY_LANGUAGES)(
    "shows the next hint with F1 from the terminal and keeps typing there in %s",
    async (language) => {
      renderGameScreen(language);
      const expected = TICKETS[language];
      await userEvent.keyboard("cd wel");
      await userEvent.keyboard("{F1}");
      expect(hintLabels()).toEqual([expected.hint(1)]);
      expect(screen.getByRole("textbox", { name: EXPECTED[language].input })).toBe(
        document.activeElement,
      );
      await userEvent.keyboard("come{Enter}");
      expect(screen.getByRole("log").textContent).toContain("max@it-pc03:~$ cd welcome");
      expect(screen.getByRole("status").textContent).toBe(expected.solved);
    },
  );

  test("shows one more hint with every F1, up to the solution", async () => {
    renderGameScreen();
    await userEvent.keyboard("{F1}{F1}");
    expect(hintLabels()).toEqual(["Hint 1 of 3", "Hint 2 of 3"]);
    await userEvent.keyboard("{F1}");
    expect(hintLabels()).toEqual(["Hint 1 of 3", "Hint 2 of 3", "Hint 3 of 3"]);
    expect(ticket().textContent).toContain("Type cd welcome.");
    // There are no more hints; F1 changes nothing.
    await userEvent.keyboard("{F1}");
    expect(hintLabels()).toHaveLength(3);
  });

  test("shows the hint of the game command hint in the terminal and the ticket", async () => {
    renderGameScreen();
    await userEvent.click(screen.getByRole("tab", { name: /^Mail/u }));
    await userEvent.click(screen.getByRole("textbox", { name: "Command line" }));
    await userEvent.keyboard("hint{Enter}");
    expect(screen.getByRole("tab", { name: "Tickets", selected: true })).toBeDefined();
    expect(hintLabels()).toEqual(["Hint 1 of 3"]);
    expect(document.querySelector(".terminal__game-label")?.textContent).toBe("Hint 1 of 3");
    expect(screen.getByRole("textbox", { name: "Command line" })).toBe(document.activeElement);
  });

  test("counts the hints of F1 and of the game command hint together", async () => {
    renderGameScreen("de");
    await userEvent.keyboard("{F1}hint{Enter}");
    expect(hintLabels()).toEqual(["Hinweis 1 von 3", "Hinweis 2 von 3"]);
    expect(
      [...document.querySelectorAll(".terminal__game-label")].map((label) => label.textContent),
    ).toEqual(["Hinweis 2 von 3"]);
    await userEvent.keyboard("hint{Enter}{F1}hint{Enter}");
    expect(hintLabels()).toHaveLength(3);
    expect(screen.getByRole("log").textContent).toContain(
      "Du hast alle drei Hinweise zu diesem Ticket gesehen.",
    );
  });

  test("shows only one hint while F1 is held down", async () => {
    renderGameScreen();
    await userEvent.keyboard("{F1>3/}");
    expect(hintLabels()).toEqual(["Hint 1 of 3"]);
  });

  test("shows the next hint when the player clicks the key hint", async () => {
    renderGameScreen();
    await userEvent.click(screen.getByRole("button", { name: "F1 Hint" }));
    expect(hintLabels()).toEqual(["Hint 1 of 3"]);
    await userEvent.keyboard("{Enter}");
    expect(hintLabels()).toEqual(["Hint 1 of 3", "Hint 2 of 3"]);
  });

  test("brings the tickets panel to the front with F1 and keeps the focus", async () => {
    renderGameScreen();
    await userEvent.click(screen.getByRole("tab", { name: /^Mail/u }));
    await userEvent.keyboard("{F1}");
    expect(screen.getByRole("tab", { name: "Tickets", selected: true })).toBeDefined();
    expect(screen.getByRole("tabpanel", { name: "Tickets" }).contains(ticket())).toBe(true);
    expect(hintLabels()).toEqual(["Hint 1 of 3"]);
    expect(screen.getByRole("tab", { name: /^Mail/u })).toBe(document.activeElement);
  });

  test("still shows hints after the ticket is solved", async () => {
    renderGameScreen();
    // Solving the first chapter's only ticket shows the promotion; Enter returns to the game.
    await userEvent.keyboard("cd welcome{Enter}{Enter}{F1}");
    expect(hintLabels()).toEqual(["Hint 1 of 3"]);
    expect(screen.getByRole("heading", { level: 3, name: "What you learned" })).toBeDefined();
  });

  test("shows no hint with F1 while the pause menu is open", async () => {
    renderGameScreen();
    await userEvent.keyboard("{Escape}{F1}");
    await userEvent.keyboard("{Escape}");
    expect(hintLabels()).toEqual([]);
  });

  test("keeps the hints while the player plays on", async () => {
    renderGameScreen("en", "switch-backup");
    await userEvent.keyboard("{F1}cp ~/network/switch-floor2.conf ~/backup/{Enter}{F1}");
    expect(hintLabels()).toEqual(["Hint 1 of 3", "Hint 2 of 3"]);
    expect(screen.getByRole("status").textContent).toBe("Step 2 of 2");
  });

  test("ignores other keys", async () => {
    renderGameScreen();
    commandLine().blur();
    await userEvent.keyboard("{F2}{F3}q{ArrowDown}");
    expect(pauseMenu()).toBeNull();
  });
});

const INBOX: Readonly<
  Record<
    MandatoryLanguage,
    {
      inbox: string;
      back: string;
      chapters: readonly [string, string, string, string, string];
      printer: string;
      chapterOpen: string;
      allSolved: string;
      progress: (solved: number, count: number) => string;
      states: { new: string; started: string; solved: string };
    }
  >
> = {
  en: {
    inbox: "Inbox",
    back: "Back to the inbox",
    chapters: [
      "First day",
      "What others left behind",
      "Tidying up",
      "Search and find",
      "Pipes and redirection",
    ],
    printer: "The printer on the second floor",
    chapterOpen: "A new chapter is open: What others left behind",
    allSolved: "Every ticket in your inbox is solved.",
    progress: (solved, count) => `${String(solved)} of ${String(count)} solved`,
    states: { new: "New", started: "In progress", solved: "Solved" },
  },
  de: {
    inbox: "Posteingang",
    back: "Zurück zum Posteingang",
    chapters: [
      "Der erste Tag",
      "Was andere liegen ließen",
      "Aufräumen",
      "Suchen und Finden",
      "Pipes und Umleitungen",
    ],
    printer: "Der Drucker im zweiten Stock",
    chapterOpen: "Ein neues Kapitel ist offen: Was andere liegen ließen",
    allSolved: "Alle Tickets in deinem Posteingang sind gelöst.",
    progress: (solved, count) => `${String(solved)} von ${String(count)} gelöst`,
    states: { new: "Neu", started: "Begonnen", solved: "Gelöst" },
  },
};

/** The rows of the inbox as their title and state, chapter by chapter. */
function inboxRows() {
  return [...document.querySelectorAll(".inbox__chapter")].map((chapter) => ({
    chapter: chapter.querySelector("h3")?.textContent,
    progress: chapter.querySelector(".inbox__progress")?.textContent,
    tickets: [...chapter.querySelectorAll(".inbox-ticket")].map((row) => ({
      title: row.querySelector(".inbox-ticket__title")?.textContent,
      state: row.querySelector(".inbox-ticket__state, .stamp")?.textContent,
      current: row.getAttribute("aria-current") === "true",
    })),
  }));
}

/** Types the first reference solution of the level `levelId` into the terminal. */
async function solve(levelId: string) {
  const solution = content.levels.get(levelId)?.solutions[0];
  if (solution === undefined) {
    throw new Error(`The level "${levelId}" has no solution.`);
  }
  for (const input of solution) {
    await userEvent.keyboard(`${input.replaceAll("{", "{{").replaceAll("[", "[[")}{Enter}`);
  }
}

/** The section that offers the next ticket after solving. */
function nextTicketSection() {
  const section = document.querySelector(".next-ticket");
  if (!(section instanceof HTMLElement)) {
    throw new Error("There is no next ticket section.");
  }
  return section;
}

describe("GameScreen: the chapter inbox", () => {
  test.each(MANDATORY_LANGUAGES)(
    "shows only the first chapter of a new story game in %s",
    async (language) => {
      renderGameScreen(language);
      const expected = INBOX[language];
      await userEvent.click(screen.getByRole("button", { name: expected.back }));
      expect(screen.getByRole("heading", { level: 2, name: expected.inbox })).toBeDefined();
      expect(inboxRows()).toEqual([
        {
          chapter: expected.chapters[0],
          progress: expected.progress(0, 1),
          tickets: [
            { title: TICKETS[language].firstSteps, state: expected.states.started, current: true },
          ],
        },
      ]);
    },
  );

  test.each(MANDATORY_LANGUAGES)(
    "shows every chapter of a new sandbox game in %s",
    async (language) => {
      renderGameScreen(language, "first-steps", "sandbox");
      const expected = INBOX[language];
      await userEvent.click(screen.getByRole("button", { name: expected.back }));
      const rows = inboxRows();
      expect(rows.map((row) => row.chapter)).toEqual(expected.chapters);
      expect(rows.map((row) => row.progress)).toEqual([
        expected.progress(0, 1),
        expected.progress(0, 1),
        expected.progress(0, 3),
        expected.progress(0, 1),
        expected.progress(0, 1),
      ]);
      expect(rows[2]?.tickets.map((row) => row.state)).toEqual([
        expected.states.new,
        expected.states.new,
        expected.states.new,
      ]);
    },
  );

  test("gives the current ticket's row the focus when the inbox appears", async () => {
    renderGameScreen("en", "switch-backup");
    await userEvent.click(screen.getByRole("button", { name: "Back to the inbox" }));
    const current = screen.getByRole("button", {
      name: "Backup before the switch update In progress",
    });
    expect(current.getAttribute("aria-current")).toBe("true");
    expect(current).toBe(document.activeElement);
    expect(screen.queryByRole("article")).toBeNull();
  });

  test.each(MANDATORY_LANGUAGES)(
    "offers the next ticket after solving, with the chapter it opened, in %s",
    async (language) => {
      renderGameScreen(language);
      const expected = INBOX[language];
      await userEvent.keyboard("cd welcome{Enter}");
      const section = nextTicketSection();
      expect(section.querySelector(".next-ticket__text")?.textContent).toBe(expected.chapterOpen);
      const row = within(section).getByRole("button");
      expect(row.textContent).toBe(`${expected.printer} ${expected.states.new}`);
      expect(row.hasAttribute("aria-current")).toBe(false);

      await userEvent.click(row);
      expect(screen.getByRole("heading", { level: 2, name: expected.printer })).toBeDefined();
      expect(guideWords().textContent).toBe(`${expected.chapters[1]}${expected.printer}`);
      // The new ticket has a terminal of its own, which has the focus.
      expect(screen.getByRole("textbox", { name: EXPECTED[language].input })).toBe(
        document.activeElement,
      );
      expect(screen.getByRole("log").textContent).not.toContain("cd welcome");
      expect(document.querySelector(".next-ticket")).toBeNull();
    },
  );

  test("offers no chapter when the next ticket was open before", async () => {
    renderGameScreen("en", "project-folders");
    await solve("project-folders");
    const section = nextTicketSection();
    expect(section.querySelector(".next-ticket__text")).toBeNull();
    expect(within(section).getByRole("button").textContent).toBe(
      "Backup before the switch update New",
    );
  });

  test("goes on in a ticket the player left, where they left it", async () => {
    renderGameScreen("en", "switch-backup");
    await userEvent.keyboard("cp ~/network/switch-floor2.conf ~/backup/{Enter}{F1}cd net");
    await userEvent.click(screen.getByRole("button", { name: "Back to the inbox" }));
    await userEvent.click(screen.getByRole("button", { name: "Disk full! New" }));
    expect(screen.getByRole("heading", { level: 2, name: "Disk full!" })).toBeDefined();
    await userEvent.keyboard("ls{Enter}");

    await userEvent.click(screen.getByRole("button", { name: "Back to the inbox" }));
    expect(inboxRows()[2]?.tickets.map((row) => row.state)).toEqual([
      "New",
      "In progress",
      "In progress",
    ]);
    await userEvent.click(
      screen.getByRole("button", { name: "Backup before the switch update In progress" }),
    );
    expect(commandLine()).toBe(document.activeElement);
    const log = screen.getByRole("log");
    expect(log.textContent).toContain("max@it-pc03:~$ cp ~/network/switch-floor2.conf ~/backup/");
    expect(log.textContent).not.toContain("$ ls");
    expect(screen.getByRole("status").textContent).toBe("Step 2 of 2");
    expect(hintLabels()).toEqual(["Hint 1 of 3"]);
    // The input line is where the player left it.
    await userEvent.keyboard("work/firmware{Enter}");
    expect(log.textContent).toContain("max@it-pc03:~$ cd network/firmware");
  });

  test("opens the current ticket again from the inbox without starting it again", async () => {
    renderGameScreen();
    await userEvent.keyboard("ls{Enter}");
    await userEvent.click(screen.getByRole("button", { name: "Back to the inbox" }));
    await userEvent.click(screen.getByRole("button", { name: "First steps In progress" }));
    expect(screen.getByRole("log").textContent).toContain("max@it-pc03:~$ ls");
    expect(commandLine()).toBe(document.activeElement);
  });

  test("marks solved tickets and counts them in the inbox", async () => {
    renderGameScreen("en", "project-folders");
    await solve("project-folders");
    await userEvent.click(screen.getByRole("button", { name: "Back to the inbox" }));
    const tidyingUp = inboxRows()[2];
    expect(tidyingUp?.progress).toBe("1 of 3 solved");
    expect(tidyingUp?.tickets[0]).toEqual({
      title: "New project folders",
      state: "Solved",
      current: true,
    });
  });

  test("brings the ticket back from the inbox with F1", async () => {
    renderGameScreen();
    await userEvent.click(screen.getByRole("button", { name: "Back to the inbox" }));
    await userEvent.keyboard("{F1}");
    expect(screen.getByRole("article")).toBeDefined();
    expect(hintLabels()).toEqual(["Hint 1 of 3"]);
  });

  test.each(MANDATORY_LANGUAGES)(
    "plays every ticket of the story one after another in %s",
    async (language) => {
      renderGameScreen(language);
      const order = content.chapters.flatMap((chapter) => chapter.levels);
      for (const [index, levelId] of order.entries()) {
        await solve(levelId);
        expect(screen.getByRole("status").textContent).toBe(TICKETS[language].solved);
        if (index < order.length - 1) {
          await userEvent.click(within(nextTicketSection()).getByRole("button"));
        }
      }
      expect(nextTicketSection().textContent).toBe(
        `${TICKETS[language].next}${INBOX[language].allSolved}`,
      );
      await userEvent.click(screen.getByRole("button", { name: INBOX[language].back }));
      expect(inboxRows().flatMap((row) => row.tickets.map((ticket) => ticket.state))).toEqual(
        order.map(() => INBOX[language].states.solved),
      );
    },
    // The test types every reference solution of the story key by key; that takes some seconds.
    30_000,
  );

  test("throws for a current ticket in a closed chapter", () => {
    // React reports the error of the render; the test only needs it thrown.
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(() => renderGameScreen("en", "disk-full", "story")).toThrow(
      'The current ticket "disk-full" of the save is not open.',
    );
  });
});

/** The game the game screen reported last, and whether it asked for an autosave. */
function lastReport(onProgress: ReturnType<typeof renderGameScreen>["onProgress"]) {
  const call = onProgress.mock.calls.at(-1);
  if (call === undefined) {
    throw new Error("The game screen reported nothing.");
  }
  return { progress: call[0], autosave: call[1] };
}

/** The last report that asked for an autosave. */
function lastAutosave(onProgress: ReturnType<typeof renderGameScreen>["onProgress"]) {
  const call = onProgress.mock.calls.findLast(([, autosave]) => autosave);
  if (call === undefined) {
    throw new Error("The game screen asked for no autosave.");
  }
  return call[0];
}

const ticketRecord = (level: string, fields: Partial<TicketRecord> = {}): TicketRecord => ({
  ...newTicketRecord(level),
  ...fields,
});

/** The panel of the Mail tab. */
function mailPanel() {
  return screen.getByRole("tabpanel", { name: /^Mail/u });
}

/** The area of the toasts (ADR 0116). */
function notifications() {
  return screen.getByRole("region", { name: "Notifications" });
}

/** `save` with the welcome mail delivered, as a resumed game has it. */
function withWelcome(save: SaveGame): SaveGame {
  return { ...save, mails: [WELCOME] };
}

/**
 * The content with the printer's ticket moved into the first chapter, after the first steps, for
 * the mail of a Story game (ADR 0121): there a new game can start with the printer's ticket, and
 * solving it alone completes no chapter, so no promotion card covers the game.
 */
const PRINTER_FIRST: Content = {
  ...content,
  chapters: content.chapters
    .filter((chapter) => chapter.id !== "left-behind")
    .map((chapter) =>
      chapter.id === "first-day"
        ? { ...chapter, levels: [...chapter.levels, "printer-floor2"] }
        : chapter,
    ),
};

/** The game screen of a new Story game of `PRINTER_FIRST` with the printer's ticket open. */
function renderPrinterFirst(save: SaveGame = newGame("printer-floor2")) {
  return renderGameScreen("en", "printer-floor2", "story", save, false, PRINTER_FIRST);
}

/** The welcome mail of the first ticket, as it arrives when a new game starts. */
const WELCOME: MailRecord = {
  level: "first-steps",
  mail: "welcome",
  // 08:30, when the first working day starts (ADR 0184).
  received: workdayTime(content.chapters, "first-steps", new Set()),
  read: false,
};

describe("GameScreen: rank and XP (ADR 0118)", () => {
  const CAREER: Readonly<
    Record<
      MandatoryLanguage,
      {
        label: string;
        before: string;
        after: string;
        tidyingUp: string;
      }
    >
  > = {
    en: {
      label: "Rank and XP",
      before: "Rank: InternIntern0 of 1 tickets of this chapter solved0 XP",
      after: "Rank: TraineeTrainee1 of 1 tickets of this chapter solved100 XP",
      tidyingUp: "Rank: InternIntern0 of 3 tickets of this chapter solved20 XP",
    },
    de: {
      label: "Rang und XP",
      before: "Rang: PraktikantPraktikant0 von 1 Tickets dieses Kapitels gelöst0 XP",
      after: "Rang: AzubiAzubi1 von 1 Tickets dieses Kapitels gelöst100 XP",
      tidyingUp: "Rang: PraktikantPraktikant0 von 3 Tickets dieses Kapitels gelöst20 XP",
    },
  };

  function career(language: MandatoryLanguage) {
    return within(screen.getByRole("banner")).getByRole("group", {
      name: CAREER[language].label,
    });
  }

  /** The windows of the building strip, each "lit" or "dark". */
  function windows(language: MandatoryLanguage) {
    return [...career(language).querySelectorAll("[data-window]")].map((window) =>
      window.getAttribute("data-window"),
    );
  }

  test.each(MANDATORY_LANGUAGES)(
    "shows the first rank, a dark window per ticket of the chapter and no XP in a new game in %s",
    (language) => {
      renderGameScreen(language);
      expect(career(language).textContent).toBe(CAREER[language].before);
      expect(windows(language)).toEqual(["dark"]);
    },
  );

  test.each(MANDATORY_LANGUAGES)(
    "promotes the player and adds the ticket's XP when the chapter's last ticket is solved in %s",
    async (language) => {
      renderGameScreen(language);
      await userEvent.keyboard("cd welcome{Enter}");
      expect(career(language).textContent).toBe(CAREER[language].after);
      expect(windows(language)).toEqual(["lit"]);
    },
  );

  test.each(MANDATORY_LANGUAGES)(
    "adds the bonus XP of an extra goal before the ticket is solved in %s",
    async (language) => {
      renderGameScreen(language, "project-folders");
      await userEvent.keyboard("mkdir ~/projects/relaunch{Enter}");
      await userEvent.keyboard("touch ~/projects/relaunch/README.txt{Enter}");
      expect(career(language).textContent).toBe(CAREER[language].tidyingUp);
      expect(windows(language)).toEqual(["dark", "dark", "dark"]);
    },
  );

  test("shows the rank and XP of a resumed game and the chapter of the open ticket", () => {
    const save: SaveGame = {
      ...newGame("first-steps"),
      currentTicket: "printer-floor2",
      tickets: [
        { level: "first-steps", solved: true, hintsShown: 0, reachedExtraGoals: [] },
        { level: "printer-floor2", solved: false, hintsShown: 0, reachedExtraGoals: [] },
      ],
    };
    renderGameScreen("en", "first-steps", "story", save);
    expect(career("en").textContent).toBe(
      "Rank: TraineeTrainee0 of 1 tickets of this chapter solved100 XP",
    );
  });
});

describe("GameScreen: achievements and the dossier (ADR 0119)", () => {
  function dossierPanel(name = "Dossier") {
    return screen.getByRole("tabpanel", { name });
  }

  function toastNames() {
    return within(notifications())
      .queryAllByRole("button")
      .filter((button) => button.classList.contains("toast__open"))
      .map((button) => button.textContent);
  }

  test("unlocks the achievements of solving the first ticket with toasts and no extra sound", async () => {
    const { onProgress, play } = renderGameScreen();
    // The welcome mail of the new game played the notification.
    play.mockClear();
    await userEvent.keyboard("cd welcome{Enter}");
    expect(toastNames()).toEqual([
      "Achievement Settled in Complete every ticket of a chapter.",
      "Achievement First ticket closed Solve your first ticket.",
      "New mail Head of IT Welcome to the team!",
    ]);
    expect(play.mock.calls).toEqual([["solved"]]);
    const { achievements } = lastAutosave(onProgress);
    const solvedAt = workdayTime(content.chapters, "first-steps", new Set(["first-steps"]));
    expect(achievements).toEqual([
      { id: "first-ticket", unlocked: solvedAt },
      { id: "settled-in", unlocked: solvedAt },
    ]);
  });

  test("unlocks an achievement for a command with the rising figure", async () => {
    const { onProgress, play } = renderGameScreen();
    play.mockClear();
    await userEvent.keyboard("cat ~/welcome/checklist.txt{Enter}");
    expect(toastNames()[0]).toBe("Achievement Not a pet Read a file with cat.");
    expect(play.mock.calls).toEqual([["goal"]]);
    expect(lastAutosave(onProgress)).toMatchObject({
      commandsUsed: ["cat"],
      achievements: [{ id: "not-a-pet" }],
    });
    expect(document.activeElement).toBe(commandLine());
  });

  test("collects the commands of every ticket the player opens", async () => {
    const { onProgress } = renderGameScreen("en", "first-steps", "sandbox");
    await userEvent.keyboard("pwd{Enter}");
    await userEvent.click(screen.getByRole("button", { name: "Back to the inbox" }));
    await userEvent.click(screen.getByRole("button", { name: /^New project folders/u }));
    await userEvent.keyboard("ls{Enter}pwd{Enter}");
    expect(lastAutosave(onProgress).commandsUsed).toEqual(["pwd", "ls"]);
  });

  test("opens the dossier from an achievement's toast with the focus on its achievements", async () => {
    renderGameScreen();
    await userEvent.keyboard("cat ~/welcome/checklist.txt{Enter}");
    await userEvent.click(within(notifications()).getByRole("button", { name: /Not a pet/u }));
    expect(screen.getByRole("tab", { name: "Dossier", selected: true })).toBeDefined();
    expect(screen.getByRole("heading", { name: "Achievements" })).toBe(document.activeElement);
    expect(toastNames()).toEqual(["New mail Head of IT Welcome to the team!"]);
  });

  test.each([
    [
      "en",
      "Dossier",
      "RankInternXP0 XPTickets solved0Achievements1 of 12 unlocked",
      "Not yet",
      "Unlocked",
    ],
    [
      "de",
      "Akte",
      "RangPraktikantXP0 XPGelöste Tickets0Erfolge1 von 12 freigeschaltet",
      "Noch nicht",
      "Freigeschaltet",
    ],
  ] as const)(
    "lists every achievement in the dossier with its state in words in %s",
    async (language, tabName, head, locked, unlocked) => {
      renderGameScreen(language);
      await userEvent.keyboard("cat ~/welcome/checklist.txt{Enter}");
      await userEvent.click(screen.getByRole("tab", { name: tabName }));
      const panel = dossierPanel(tabName);
      const list = within(panel).getByRole("list");
      expect(panel.textContent.startsWith(head)).toBe(true);
      const states = within(list)
        .getAllByRole("listitem")
        .map((item) => item.querySelector(".achievement__state")?.textContent);
      expect(states).toHaveLength(12);
      // "Not a pet" is the fourth achievement.
      expect(states[3]?.startsWith(`${unlocked} `)).toBe(true);
      expect(states.filter((state) => state === locked)).toHaveLength(11);
    },
  );

  test("shows the achievements of a resumed game without toasts", async () => {
    const save: SaveGame = {
      ...withWelcome(newGame()),
      commandsUsed: ["cat"],
      achievements: [{ id: "not-a-pet", unlocked: GAME_START_TIME }],
    };
    const { play } = renderGameScreen("en", "first-steps", "story", save);
    expect(toastNames()).toEqual([]);
    expect(play).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("tab", { name: "Dossier" }));
    expect(dossierPanel().querySelectorAll(".achievement--unlocked")).toHaveLength(1);
  });
});

describe("GameScreen: promotions (ADR 0120)", () => {
  const PROMOTION = {
    en: {
      name: "Promotion Trainee",
      text: "Herbert Zwerg stops by your desk: “Three days, and our IT is tidier than it has been in years. Even Jana is impressed, and that means something! From today on, you are our trainee. Welcome to the team, properly this time!”",
      button: "Back to work",
      rank: "Trainee",
      badge: "New",
    },
    de: {
      name: "Beförderung Azubi",
      text: "Herbert Zwerg kommt an deinem Platz vorbei: „Drei Tage, und unsere IT ist so aufgeräumt wie seit Jahren nicht mehr. Sogar Jana ist beeindruckt, und das will etwas heißen! Ab heute bist du bei uns in der Ausbildung. Willkommen im Team, diesmal richtig!“",
      button: "Zurück an die Arbeit",
      rank: "Azubi",
      badge: "Neu",
    },
  } as const;

  function promotionCard(name: string) {
    return screen.queryByRole("dialog", { name });
  }

  test.each(MANDATORY_LANGUAGES)(
    "shows the promotion's card when the player completes a chapter in Story mode in %s",
    async (language) => {
      renderGameScreen(language);
      await userEvent.keyboard("cd welcome{Enter}");
      const expected = PROMOTION[language];
      const card = promotionCard(expected.name);
      expect(card?.getAttribute("aria-modal")).toBe("true");
      expect(card?.querySelector(".promotion__text")?.textContent).toBe(expected.text);
      // Herbert Zwerg promotes the player (ADR 0144).
      const presenter = card?.querySelector(".promotion__presenter");
      expect(presenter?.querySelector(".portrait")?.getAttribute("data-character")).toBe("herbert");
      expect(presenter?.querySelector(".character-card__name")?.textContent).toBe("Herbert Zwerg");
      // The printer prints the player's new badge with the penguin, the name and the new rank
      // (ADR 0146); it repeats the heading, so screen readers skip it.
      const printer = card?.querySelector(".promotion__printer");
      expect(printer?.getAttribute("aria-hidden")).toBe("true");
      const badge = printer?.querySelector(".employee-badge");
      expect(badge?.querySelector(".portrait")?.getAttribute("data-character")).toBe("penguin");
      expect(badge?.querySelector(".promotion__badge-name")?.textContent).toBe("max");
      expect(badge?.querySelector(".career__rank")?.textContent).toBe(expected.rank);
      expect(badge?.querySelector(".employee-badge__label")?.textContent).toBe(expected.badge);
      expect(screen.getByRole("button", { name: expected.button })).toBe(document.activeElement);
      expect(frame().hasAttribute("inert")).toBe(true);
    },
  );

  test("returns to the terminal with the button or Esc, and the game goes on", async () => {
    renderGameScreen();
    await userEvent.keyboard("cd welcome{Enter}");
    await userEvent.click(screen.getByRole("button", { name: "Back to work" }));
    expect(promotionCard(PROMOTION.en.name)).toBeNull();
    expect(frame().hasAttribute("inert")).toBe(false);
    expect(commandLine()).toBe(document.activeElement);

    cleanup();
    renderGameScreen();
    await userEvent.keyboard("cd welcome{Enter}");
    await userEvent.keyboard("{Escape}");
    expect(promotionCard(PROMOTION.en.name)).toBeNull();
    expect(pauseMenu()).toBeNull();
    expect(commandLine()).toBe(document.activeElement);
  });

  test("takes F1 and Esc away from the game while the card is open", async () => {
    renderGameScreen();
    await userEvent.keyboard("cd welcome{Enter}{F1}");
    expect(hintLabels()).toEqual([]);
    expect(pauseMenu()).toBeNull();
  });

  test("shows no card for the rank of a resumed game, nor for a ticket that promotes to none", () => {
    const save: SaveGame = {
      ...withWelcome(newGame()),
      tickets: [ticketRecord("first-steps", { solved: true })],
      achievements: [
        { id: "first-ticket", unlocked: GAME_START_TIME },
        { id: "settled-in", unlocked: GAME_START_TIME },
      ],
    };
    renderGameScreen("en", "first-steps", "story", save);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test("shows a toast instead of the card in Sandbox mode, which opens the dossier", async () => {
    renderGameScreen("en", "first-steps", "sandbox");
    await userEvent.keyboard("cd welcome{Enter}");
    expect(screen.queryByRole("dialog")).toBeNull();
    const toast = within(notifications()).getByRole("button", {
      name: "Promotion You are now Trainee.",
    });
    await userEvent.click(toast);
    expect(screen.getByRole("tab", { name: "Dossier", selected: true })).toBeDefined();
    expect(screen.getByRole("heading", { name: "Achievements" })).toBe(document.activeElement);
  });
});

describe("GameScreen: saves (ADR 0106)", () => {
  test("asks to save a new game as soon as it appears", () => {
    const { onProgress } = renderGameScreen();
    expect(lastReport(onProgress)).toEqual({
      progress: {
        gameTime: GAME_START_TIME,
        currentTicket: "first-steps",
        tickets: [ticketRecord("first-steps")],
        mails: [WELCOME],
        commandsUsed: [],
        achievements: [],
      },
      autosave: true,
    });
  });

  test("reports the game time of an input without asking for an autosave", async () => {
    const { onProgress } = renderGameScreen();
    // The first pwd adds a command the player has used, which is saved (ADR 0119); the second
    // changes nothing but the game time.
    await userEvent.keyboard("pwd{Enter}");
    expect(lastAutosave(onProgress).commandsUsed).toEqual(["pwd"]);
    await userEvent.keyboard("pwd{Enter}");
    const { progress, autosave } = lastReport(onProgress);
    expect(autosave).toBe(false);
    expect(progress.gameTime).toBeGreaterThan(GAME_START_TIME);
    expect(progress.tickets).toEqual([ticketRecord("first-steps")]);
  });

  test("asks for an autosave when the ticket is solved", async () => {
    const { onProgress } = renderGameScreen();
    await userEvent.keyboard("cd welcome{Enter}");
    expect(lastReport(onProgress).autosave).toBe(true);
    expect(lastAutosave(onProgress).tickets).toEqual([
      ticketRecord("first-steps", { solved: true }),
    ]);
  });

  test("keeps a completed step as the checkpoint", async () => {
    const { onProgress } = renderGameScreen("en", "project-folders");
    await userEvent.keyboard("mkdir -p ~/projects/relaunch/docs ~/projects/relaunch/drafts{Enter}");
    expect(lastAutosave(onProgress).tickets).toEqual([
      ticketRecord("project-folders", { checkpoint: "folders" }),
    ]);
  });

  test("asks for an autosave when the player asks for a hint", async () => {
    const { onProgress } = renderGameScreen();
    await userEvent.keyboard("{F1}");
    expect(lastAutosave(onProgress).tickets).toEqual([
      ticketRecord("first-steps", { hintsShown: 1 }),
    ]);
  });

  test("asks for an autosave when the player opens another ticket", async () => {
    const { onProgress } = renderGameScreen("en", "first-steps", "sandbox");
    await userEvent.click(screen.getByRole("button", { name: "Back to the inbox" }));
    await userEvent.click(screen.getByRole("button", { name: /^New project folders/u }));
    expect(lastAutosave(onProgress)).toEqual({
      gameTime: GAME_START_TIME,
      currentTicket: "project-folders",
      tickets: [ticketRecord("first-steps"), ticketRecord("project-folders")],
      mails: [],
      commandsUsed: [],
      achievements: [],
    });
  });

  test("resumes a ticket at its checkpoint with its hints and messages", async () => {
    const save: SaveGame = {
      ...newGame("project-folders", "sandbox"),
      tickets: [
        ticketRecord("project-folders", {
          checkpoint: "folders",
          hintsShown: 1,
          reachedExtraGoals: ["readme"],
        }),
      ],
    };
    const { onProgress } = renderGameScreen("en", "project-folders", "sandbox", save);
    expect(guideWords().textContent).toContain("Step 2 of 2");
    expect(hintLabels()).toEqual(["Hint 1 of 3"]);
    expect(ticket().textContent).toContain("The folders are there.");
    // The terminal starts empty in the world of the checkpoint.
    await userEvent.keyboard("ls ~/projects/relaunch{Enter}");
    const terminal = screen.getByRole("log", { name: "Terminal output" });
    expect(terminal.textContent).toContain("docs");
    expect(terminal.textContent).toContain("drafts");
    // The replay of the checkpoint moved the game time on.
    expect(lastReport(onProgress).progress.gameTime).toBeGreaterThan(GAME_START_TIME);
  });

  test("resumes a solved ticket as solved and offers the next one", () => {
    const save: SaveGame = {
      ...newGame(),
      tickets: [ticketRecord("first-steps", { solved: true })],
    };
    renderGameScreen("en", "first-steps", "story", save);
    expect(guideWords().textContent).toContain("Solved");
    expect(nextTicketSection().textContent).toContain("The printer on the second floor");
  });

  test("resumes at the game time of the save and keeps it running across tickets", async () => {
    const later = GAME_START_TIME + 86_400_000;
    const save: SaveGame = { ...newGame("first-steps", "sandbox"), gameTime: later };
    const { onProgress } = renderGameScreen("en", "first-steps", "sandbox", save);
    expect(lastReport(onProgress).progress.gameTime).toBe(later);
    await userEvent.keyboard("pwd{Enter}");
    await userEvent.click(screen.getByRole("button", { name: "Back to the inbox" }));
    await userEvent.click(screen.getByRole("button", { name: /^New project folders/u }));
    await userEvent.keyboard("pwd{Enter}");
    await userEvent.click(screen.getByRole("button", { name: "Back to the inbox" }));
    await userEvent.click(screen.getByRole("button", { name: /^First steps/u }));
    await userEvent.keyboard("pwd{Enter}");
    const times = onProgress.mock.calls.map(([progress]) => progress.gameTime);
    expect(times.toSorted((a, b) => a - b)).toEqual(times);
    expect(times.at(-1)).toBeGreaterThan(later);
  });

  test("resumes a ticket of the save that the player opens from the inbox", async () => {
    const save: SaveGame = {
      ...newGame("first-steps", "sandbox"),
      tickets: [
        ticketRecord("first-steps"),
        ticketRecord("project-folders", { checkpoint: "folders" }),
      ],
    };
    renderGameScreen("en", "first-steps", "sandbox", save);
    await userEvent.click(screen.getByRole("button", { name: "Back to the inbox" }));
    await userEvent.click(screen.getByRole("button", { name: /^New project folders/u }));
    expect(guideWords().textContent).toContain("Step 2 of 2");
  });

  test.each([
    ["en", "Not saved: the game could not write its save file."],
    ["de", "Nicht gespeichert: Das Spiel konnte seinen Spielstand nicht schreiben."],
  ] as const)("says in %s that the game is not saved after a failed save", (language, text) => {
    renderGameScreen(language, "first-steps", "story", newGame(), true);
    expect(screen.getByRole("alert").textContent).toBe(text);
  });

  test("keeps the alert empty while saving works", () => {
    renderGameScreen();
    expect(screen.getByRole("alert").textContent).toBe("");
  });
});

describe("GameScreen: sounds (ADR 0113)", () => {
  test("is silent when a game resumes and while inputs change nothing", async () => {
    const { play } = renderGameScreen("en", "first-steps", "story", withWelcome(newGame()));
    await userEvent.keyboard("pwd{Enter}ls{Enter}");
    expect(play).not.toHaveBeenCalled();
  });

  test("plays the fanfare once when the ticket is solved", async () => {
    const { play } = renderGameScreen("en", "first-steps", "story", withWelcome(newGame()));
    await solve("first-steps");
    expect(play).toHaveBeenCalledExactlyOnceWith("solved");
    await userEvent.keyboard("pwd{Enter}");
    expect(play).toHaveBeenCalledOnce();
  });

  test("plays the notification for a completed step and for a tip", async () => {
    const { play } = renderGameScreen("en", "project-folders");
    await userEvent.keyboard("mkdir ~/docs{Enter}");
    expect(play.mock.calls).toEqual([["notification"]]);
    await userEvent.keyboard("mkdir -p ~/projects/relaunch/docs ~/projects/relaunch/drafts{Enter}");
    expect(play.mock.calls).toEqual([["notification"], ["notification"]]);
  });

  test("plays the goal sound for an extra goal, and the fanfare when it comes with solving", async () => {
    const { play } = renderGameScreen("en", "project-folders");
    await userEvent.keyboard("mkdir -p ~/projects/relaunch/docs ~/projects/relaunch/drafts{Enter}");
    await userEvent.keyboard("touch ~/projects/relaunch/README.txt{Enter}");
    expect(play.mock.calls).toEqual([["notification"], ["goal"]]);
    await userEvent.keyboard("touch ~/projects/relaunch/docs/notes.txt{Enter}");
    expect(play.mock.calls.at(-1)).toEqual(["solved"]);
  });

  test("plays the notification for every new hint of F1 or the game command hint", async () => {
    const { play } = renderGameScreen("en", "first-steps", "story", withWelcome(newGame()));
    await userEvent.keyboard("{F1}");
    await userEvent.keyboard("hint{Enter}");
    await userEvent.keyboard("{F1}");
    expect(play.mock.calls).toEqual([["notification"], ["notification"], ["notification"]]);
    // Every hint is shown: one more F1 adds nothing.
    await userEvent.keyboard("{F1}");
    expect(play).toHaveBeenCalledTimes(3);
  });

  test("is silent when the player opens another ticket or resumes a solved one", async () => {
    const save: SaveGame = {
      ...newGame("first-steps", "sandbox"),
      tickets: [
        ticketRecord("first-steps", { solved: true, hintsShown: 2 }),
        ticketRecord("project-folders", { checkpoint: "folders" }),
      ],
      mails: [WELCOME],
      achievements: [
        { id: "first-ticket", unlocked: GAME_START_TIME },
        { id: "settled-in", unlocked: GAME_START_TIME },
      ],
    };
    const { play } = renderGameScreen("en", "first-steps", "sandbox", save);
    await userEvent.click(screen.getByRole("button", { name: "Back to the inbox" }));
    await userEvent.click(screen.getByRole("button", { name: /^New project folders/u }));
    expect(guideWords().textContent).toContain("Step 2 of 2");
    expect(play).not.toHaveBeenCalled();
  });
});

describe("GameScreen: mail (ADR 0115)", () => {
  test.each([
    ["en", "Mail 1 unread mail"],
    ["de", "Mails 1 ungelesene Mail"],
  ] as const)(
    "delivers the mail of the ticket the game starts with and counts it in %s",
    (language, tabName) => {
      renderGameScreen(language);
      expect(screen.getByRole("tab", { name: tabName })).toBeDefined();
    },
  );

  test("shows the mail in the Mail tab and marks it read when the player opens it", async () => {
    const { onProgress } = renderGameScreen();
    await userEvent.click(screen.getByRole("tab", { name: /^Mail/u }));
    await userEvent.click(
      within(mailPanel()).getByRole("button", { name: /Welcome to the team!/u }),
    );
    expect(screen.getByRole("heading", { name: "Welcome to the team!" })).toBe(
      document.activeElement,
    );
    expect(screen.getByRole("tab", { name: "Mail" })).toBeDefined();
    expect(lastAutosave(onProgress).mails).toEqual([{ ...WELCOME, read: true }]);
    // The mail stays open while the player looks at another tab.
    await userEvent.click(screen.getByRole("tab", { name: "Tickets" }));
    await userEvent.click(screen.getByRole("tab", { name: "Mail" }));
    expect(screen.getByRole("heading", { name: "Welcome to the team!" })).toBeDefined();
    await userEvent.click(screen.getByRole("button", { name: "Back to the mail" }));
    const row = within(mailPanel()).getByRole("button", { name: /Welcome to the team!/u });
    expect(row.textContent).not.toContain("Unread");
  });

  test("delivers the mail of a solved ticket at the time of the working day", async () => {
    const { onProgress } = renderPrinterFirst();
    expect(lastAutosave(onProgress).mails).toEqual([]);
    await userEvent.keyboard("cat ~/tickets/printer-floor2.txt{Enter}");
    const { mails } = lastAutosave(onProgress);
    expect(mails).toEqual([
      {
        level: "printer-floor2",
        mail: "printer-thanks",
        // One of the chapter's two tickets is solved, so it is 13:00 (ADR 0184).
        received: Date.UTC(2026, 0, 5, 13, 0),
        read: false,
      },
    ]);
    expect(screen.getByRole("tab", { name: "Mail 1 unread mail" })).toBeDefined();
  });

  test("delivers the mail of a ticket the player opens from the inbox", async () => {
    const { onProgress } = renderPrinterFirst();
    await userEvent.click(screen.getByRole("button", { name: "Back to the inbox" }));
    await userEvent.click(screen.getByRole("button", { name: /^First steps/u }));
    expect(lastAutosave(onProgress).mails).toEqual([WELCOME]);
  });

  test.each([
    ["en", "No mail arrives in Sandbox mode. Mail is part of Career mode."],
    ["de", "Im Sandbox-Modus kommen keine Mails. Mails gehören zum Karriere-Modus."],
  ] as const)(
    "delivers no mail in Sandbox mode and says so in the Mail tab in %s",
    async (language, text) => {
      const { onProgress, play } = renderGameScreen(language, "first-steps", "sandbox");
      // The welcome mail of the first ticket does not arrive.
      expect(lastAutosave(onProgress).mails).toEqual([]);
      const toasts = screen.getByRole("region", {
        name: language === "en" ? "Notifications" : "Benachrichtigungen",
      });
      expect(within(toasts).queryAllByRole("button")).toEqual([]);
      expect(play).not.toHaveBeenCalled();
      await userEvent.click(
        screen.getByRole("tab", { name: language === "en" ? "Mail" : "Mails" }),
      );
      expect(within(mailPanel()).getByText(text)).toBeDefined();
    },
  );

  test("delivers no mail when the player solves a ticket in Sandbox mode", async () => {
    const { onProgress } = renderGameScreen("en", "printer-floor2", "sandbox");
    await userEvent.keyboard("cat ~/tickets/printer-floor2.txt{Enter}");
    expect(guideWords().textContent).toContain("Solved");
    expect(lastAutosave(onProgress).mails).toEqual([]);
    expect(screen.getByRole("tab", { name: "Mail" })).toBeDefined();
  });

  test("resumes the mails of the save, read ones without a number on the tab", () => {
    const save: SaveGame = { ...newGame(), mails: [{ ...WELCOME, read: true }] };
    const { onProgress } = renderGameScreen("en", "first-steps", "story", save);
    expect(screen.getByRole("tab", { name: "Mail" })).toBeDefined();
    expect(lastAutosave(onProgress).mails).toEqual([{ ...WELCOME, read: true }]);
  });
});

describe("GameScreen: toasts for new mail (ADR 0116)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  test.each([
    ["en", "Notifications", "New mail Head of IT Welcome to the team!"],
    ["de", "Benachrichtigungen", "Neue Mail IT-Leitung Willkommen im Team!"],
  ] as const)(
    "shows a toast for the mail of a new game in %s and keeps the focus in the terminal",
    (language, region, toast) => {
      const { play } = renderGameScreen(language);
      const area = screen.getByRole("region", { name: region });
      expect(area.getAttribute("aria-live")).toBe("polite");
      expect(within(area).getByRole("button", { name: toast })).toBeDefined();
      expect(document.activeElement).toBe(screen.getByRole("textbox", { name: /./u }));
      expect(play.mock.calls).toEqual([["notification"]]);
    },
  );

  test("shows no toast for the mails of a resumed game", () => {
    const { play } = renderGameScreen("en", "first-steps", "story", withWelcome(newGame()));
    expect(within(notifications()).queryAllByRole("button")).toEqual([]);
    expect(play).not.toHaveBeenCalled();
  });

  test("keeps the player typing while a mail arrives", async () => {
    // The achievements that solving the ticket unlocks are unlocked already, so the mail's toast
    // is the only one.
    const save: SaveGame = {
      ...newGame("printer-floor2"),
      commandsUsed: ["cat"],
      achievements: ["first-ticket", "not-a-pet", "settled-in"].map((id) => ({
        id,
        unlocked: GAME_START_TIME,
      })),
    };
    const { play } = renderPrinterFirst(save);
    await userEvent.keyboard("cat ~/tickets/printer-floor2.txt{Enter}pwd{Enter}");
    expect(
      within(notifications()).getByRole("button", { name: /Re: The printer does not print/u }),
    ).toBeDefined();
    expect(document.activeElement).toBe(commandLine());
    // The fanfare of solving the ticket that sent the mail is the only sound.
    expect(play.mock.calls).toEqual([["solved"]]);
  });

  test("opens the mail of a toast in the Mail tab and gives its heading the focus", async () => {
    const { onProgress } = renderGameScreen();
    await userEvent.click(
      within(notifications()).getByRole("button", { name: /Welcome to the team!/u }),
    );
    expect(screen.getByRole("tab", { name: "Mail", selected: true })).toBeDefined();
    expect(screen.getByRole("heading", { name: "Welcome to the team!" })).toBe(
      document.activeElement,
    );
    expect(within(notifications()).queryAllByRole("button")).toEqual([]);
    expect(lastAutosave(onProgress).mails).toEqual([{ ...WELCOME, read: true }]);
  });

  test("removes the toast of a mail the player opens in the Mail tab", async () => {
    renderGameScreen();
    await userEvent.click(screen.getByRole("tab", { name: /^Mail/u }));
    await userEvent.click(
      within(mailPanel()).getByRole("button", { name: /Welcome to the team!/u }),
    );
    expect(within(notifications()).queryAllByRole("button")).toEqual([]);
  });

  test("dismisses a toast with its button and gives the focus back to the terminal", async () => {
    renderGameScreen();
    const dismiss = within(notifications()).getByRole("button", { name: "Dismiss" });
    expect(dismiss.getAttribute("aria-describedby")).not.toBeNull();
    await userEvent.click(dismiss);
    expect(within(notifications()).queryAllByRole("button")).toEqual([]);
    expect(document.activeElement).toBe(commandLine());
    // The mail stays unread in the Mail tab.
    expect(screen.getByRole("tab", { name: "Mail 1 unread mail" })).toBeDefined();
  });

  test("lets a toast go after its time, but not while the game is paused", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    renderGameScreen();
    fireEvent.keyDown(document.activeElement ?? document, { key: "Escape" });
    expect(pauseMenu()).not.toBeNull();
    act(() => {
      vi.advanceTimersByTime(TOAST_DURATION_MS * 2);
    });
    fireEvent.keyDown(document.activeElement ?? document, { key: "Escape" });
    expect(pauseMenu()).toBeNull();
    expect(
      within(notifications()).getByRole("button", { name: /Welcome to the team!/u }),
    ).toBeDefined();
    act(() => {
      vi.advanceTimersByTime(TOAST_DURATION_MS - 1);
    });
    expect(within(notifications()).queryAllByRole("button")).not.toEqual([]);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(within(notifications()).queryAllByRole("button")).toEqual([]);
  });
});

/** The Handbook tab's panel (ADR 0117). */
function handbookPanel() {
  return screen.getByRole("tabpanel", { name: /^Handbook|^Handbuch/u });
}

/** The commands the handbook lists, by their code. */
function handbookCommands() {
  return [...handbookPanel().querySelectorAll(".handbook-row__command")].map(
    (command) => command.textContent,
  );
}

describe("GameScreen: the handbook (ADR 0117)", () => {
  test.each(MANDATORY_LANGUAGES)(
    "lists the commands of the opened tickets in the Handbook tab in %s",
    async (language) => {
      renderGameScreen(language);
      const name = language === "en" ? "Handbook" : "Handbuch";
      await userEvent.click(screen.getByRole("tab", { name }));
      expect(handbookCommands()).toEqual(["pwd", "ls", "cd"]);
    },
  );

  test("adds the commands of a newly opened ticket", async () => {
    renderGameScreen();
    await userEvent.keyboard("cd welcome{Enter}");
    await userEvent.click(within(nextTicketSection()).getByRole("button"));
    await userEvent.click(screen.getByRole("tab", { name: "Handbook" }));
    expect(handbookCommands()).toEqual(["pwd", "ls", "cd", "cat"]);
  });

  test("learns the commands of every ticket of a resumed game, also solved ones", async () => {
    renderGameScreen("en", "switch-backup", "sandbox", {
      ...newGame("switch-backup", "sandbox"),
      tickets: [ticketRecord("disk-full", { solved: true }), ticketRecord("switch-backup")],
    });
    await userEvent.click(screen.getByRole("tab", { name: "Handbook" }));
    expect(handbookCommands()).toEqual(["cp", "mv", "rm"]);
  });

  test("brings the Handbook tab to the front with F2 and focuses its search", async () => {
    renderGameScreen();
    await userEvent.keyboard("{F2}");
    expect(screen.getByRole("tab", { name: "Handbook", selected: true })).toBeDefined();
    expect(document.activeElement).toBe(
      screen.getByRole("searchbox", { name: "Search the handbook" }),
    );
    // Typing goes into the search, not into the terminal.
    await userEvent.keyboard("ca");
    expect(handbookCommands()).toEqual([]);
    expect(within(handbookPanel()).getByText("0 commands")).toBeDefined();
  });

  test("opens the handbook with the F2 key hint", async () => {
    renderGameScreen();
    const hint = screen.getByRole("button", { name: "F2 Handbook" });
    await userEvent.click(hint);
    expect(document.activeElement).toBe(
      screen.getByRole("searchbox", { name: "Search the handbook" }),
    );
  });

  test("does not open the handbook with F2 while the pause menu is open", async () => {
    renderGameScreen();
    await userEvent.keyboard("{Escape}{F2}");
    expect(pauseMenu()).not.toBeNull();
    expect(
      screen.getByRole("tab", { name: "Tickets", selected: true, hidden: true }),
    ).toBeDefined();
  });

  test("opens the handbook from the pause menu with the focus on its search", async () => {
    renderGameScreen();
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("button", { name: "Handbook" }));
    expect(pauseMenu()).toBeNull();
    expect(frame().hasAttribute("inert")).toBe(false);
    expect(screen.getByRole("tab", { name: "Handbook", selected: true })).toBeDefined();
    expect(document.activeElement).toBe(
      screen.getByRole("searchbox", { name: "Search the handbook" }),
    );
  });

  test("keeps the search and the open entry while the player looks at another tab", async () => {
    renderGameScreen();
    await userEvent.keyboard("{F2}");
    await userEvent.keyboard("directory");
    await userEvent.click(within(handbookPanel()).getByRole("button", { name: /^cd /u }));
    expect(within(handbookPanel()).getByRole("article", { name: "cd" })).toBeDefined();
    await userEvent.click(screen.getByRole("tab", { name: "Tickets" }));
    await userEvent.click(screen.getByRole("tab", { name: "Handbook" }));
    expect(within(handbookPanel()).getByRole("article", { name: "cd" })).toBeDefined();
    const search = screen.getByRole("searchbox", { name: "Search the handbook" });
    expect((search as HTMLInputElement).value).toBe("directory");
    // Searching again closes the entry.
    await userEvent.type(search, "{Backspace}");
    expect(within(handbookPanel()).queryByRole("article")).toBeNull();
    expect(handbookCommands()).toEqual(["pwd", "ls", "cd"]);
  });
});

describe("GameScreen: hints announced once (ADR 0123)", () => {
  /** The ticket panel's region that announces a hint asked for with F1. */
  function hintAnnouncement() {
    const region = ticket().querySelector(".ticket__hint-announcement");
    if (region === null) {
      throw new Error("The ticket has no hint announcement.");
    }
    return region;
  }

  test("announces a hint of F1 in the ticket panel", async () => {
    renderGameScreen();
    await userEvent.keyboard("{F1}");
    expect(hintAnnouncement().getAttribute("aria-live")).toBe("polite");
    expect(hintAnnouncement().textContent).toContain("Hint 1 of 3");
  });

  test.each(MANDATORY_LANGUAGES)(
    "leaves a hint of the game command hint to the terminal's log in %s",
    async (language) => {
      renderGameScreen(language);
      const { hint } = TICKETS[language];
      await userEvent.keyboard("hint{Enter}");
      expect(hintLabels()).toEqual([hint(1)]);
      expect(hintAnnouncement().textContent).toBe("");
      // The terminal's log, a polite live region, says the hint where the player typed.
      const log = screen.getByRole("log");
      expect(log.textContent).toContain(hint(1));
      // F1 asks in the panel again, which announces the next hint; `hint` quiets it again.
      await userEvent.keyboard("{F1}");
      expect(hintAnnouncement().textContent).toContain(hint(2));
      await userEvent.keyboard("hint{Enter}");
      expect(hintLabels()).toEqual([hint(1), hint(2), hint(3)]);
      expect(hintAnnouncement().textContent).toBe("");
    },
  );

  test("announces the hint of the F1 key hint like F1", async () => {
    renderGameScreen();
    await userEvent.keyboard("hint{Enter}");
    await userEvent.click(screen.getByRole("button", { name: "F1 Hint" }));
    expect(hintAnnouncement().textContent).toContain("Hint 2 of 3");
  });
});

/** The widths that the compact layout tests give the game screen's frame and its probe. */
const layout = { frame: 0, probe: 0 };

/** A ResizeObserver that reports a resize when a test changes `layout`. */
class FakeResizeObserver {
  static readonly observers = new Set<FakeResizeObserver>();
  readonly #callback: ResizeObserverCallback;

  constructor(callback: ResizeObserverCallback) {
    this.#callback = callback;
  }

  observe(): void {
    FakeResizeObserver.observers.add(this);
  }

  unobserve(): void {
    // The game screen never stops observing a single element.
  }

  disconnect(): void {
    FakeResizeObserver.observers.delete(this);
  }

  resize(): void {
    this.#callback([], this);
  }
}

/** Gives the frame and the probe the widths `frame` and `probe`, and reports the resize. */
function resizeLayout(frame: number, probe: number): void {
  layout.frame = frame;
  layout.probe = probe;
  act(() => {
    for (const observer of FakeResizeObserver.observers) {
      observer.resize();
    }
  });
}

/** The side panel's area, which is the main content while it covers the terminal. */
function sidePanelArea() {
  const area = document.querySelector(".game-screen__side-panel");
  if (!(area instanceof HTMLElement)) {
    throw new Error("The game screen has no side panel.");
  }
  return area;
}

function terminalArea() {
  const area = document.querySelector(".game-screen__terminal");
  if (!(area instanceof HTMLElement)) {
    throw new Error("The game screen has no terminal.");
  }
  return area;
}

/** The F3 key hint, which only the compact layout shows. */
function sidePanelHint() {
  return screen.queryByRole("button", { name: "F3 Side panel" });
}

describe("GameScreen: the compact layout (ADR 0124)", () => {
  beforeEach(() => {
    layout.frame = 0;
    layout.probe = 0;
    vi.stubGlobal("ResizeObserver", FakeResizeObserver);
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement,
    ) {
      let width = 0;
      if (this.classList.contains("game-screen__frame")) {
        width = layout.frame;
      } else if (this.classList.contains("game-screen__layout-probe")) {
        width = layout.probe;
      }
      return DOMRect.fromRect({ width, height: 0 });
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    FakeResizeObserver.observers.clear();
  });

  /** A game screen whose frame is narrower than the compact layout's limit. */
  function renderCompact(language: MandatoryLanguage = "en") {
    const result = renderGameScreen(language);
    resizeLayout(800, 900);
    return result;
  }

  test("keeps the wide layout while the frame is at least as wide as the limit", async () => {
    renderGameScreen();
    resizeLayout(900, 900);
    expect(frame().getAttribute("data-layout")).toBe("wide");
    expect(sidePanelHint()).toBeNull();
    expect(screen.getByRole("complementary", { name: "Side panel" })).toBe(sidePanelArea());
    expect(sidePanelArea().hasAttribute("inert")).toBe(false);
    expect(terminalArea().hasAttribute("inert")).toBe(false);
    // F3 does nothing in the wide layout.
    await userEvent.keyboard("{F3}");
    expect(document.activeElement).toBe(commandLine());
  });

  test("keeps the wide layout before the frame is measured", () => {
    renderGameScreen();
    resizeLayout(0, 900);
    expect(frame().getAttribute("data-layout")).toBe("wide");
  });

  test.each([
    [
      "en",
      "F3 Side panel",
      ["F1 Hint", "F2 Handbook", "F3 Side panel", "Tab Complete", "Esc Menu"],
    ],
    [
      "de",
      "F3 Seitenleiste",
      ["F1 Hinweis", "F2 Handbuch", "F3 Seitenleiste", "Tab Vervollständigen", "Esc Menü"],
    ],
  ] as const)(
    "shows the terminal alone with a key hint for the side panel in %s",
    (language, name, hints) => {
      renderCompact(language);
      expect(frame().getAttribute("data-layout")).toBe("compact");
      const footer = screen.getByRole("contentinfo");
      expect([...footer.querySelectorAll(".key-hint")].map((hint) => hint.textContent)).toEqual(
        hints,
      );
      const hint = screen.getByRole("button", { name });
      expect(hint.getAttribute("aria-keyshortcuts")).toBe("F3");
      expect(hint.getAttribute("aria-expanded")).toBe("false");
      expect(hint.getAttribute("aria-controls")).toBe(sidePanelArea().id);
      expect(sidePanelArea().hasAttribute("inert")).toBe(true);
      expect(terminalArea().hasAttribute("inert")).toBe(false);
      expect(document.activeElement).toBe(screen.getByRole("textbox", { name: /./u }));
    },
  );

  test("shows the side panel in the terminal's place with F3 and the terminal again", async () => {
    renderCompact();
    await userEvent.keyboard("{F3}");
    expect(sidePanelArea().hasAttribute("inert")).toBe(false);
    expect(terminalArea().hasAttribute("inert")).toBe(true);
    // The side panel is the screen's main content now; the terminal is inert.
    expect(screen.getByRole("main", { name: "Side panel" })).toBe(sidePanelArea());
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("tab", { name: "Tickets" }));
    expect(sidePanelHint()?.getAttribute("aria-expanded")).toBe("true");
    await userEvent.keyboard("{F3}");
    expect(sidePanelArea().hasAttribute("inert")).toBe(true);
    expect(terminalArea().hasAttribute("inert")).toBe(false);
    expect(screen.getByRole("main", { name: "Terminal" })).toBe(terminalArea());
    expect(document.activeElement).toBe(commandLine());
    expect(sidePanelHint()?.getAttribute("aria-expanded")).toBe("false");
  });

  test("switches between the terminal and the side panel with the key hint", async () => {
    renderCompact();
    const hint = sidePanelHint();
    if (hint === null) {
      throw new Error("The compact layout shows no F3 key hint.");
    }
    await userEvent.click(hint);
    expect(document.activeElement).toBe(screen.getByRole("tab", { name: "Tickets" }));
    await userEvent.click(hint);
    expect(document.activeElement).toBe(commandLine());
  });

  test("shows the side panel with the hint and focuses the Tickets tab on F1", async () => {
    renderCompact();
    await userEvent.keyboard("{F1}");
    expect(hintLabels()).toEqual(["Hint 1 of 3"]);
    expect(sidePanelArea().hasAttribute("inert")).toBe(false);
    const tickets = screen.getByRole("tab", { name: "Tickets", selected: true });
    expect(document.activeElement).toBe(tickets);
    // With the side panel shown, F1 leaves the focus where it is.
    await userEvent.keyboard("{Tab}{F1}");
    expect(hintLabels()).toEqual(["Hint 1 of 3", "Hint 2 of 3"]);
    expect(document.activeElement).toBe(screen.getByRole("tabpanel", { name: "Tickets" }));
  });

  test("keeps the terminal for a hint of the game command hint", async () => {
    renderCompact();
    await userEvent.keyboard("hint{Enter}");
    expect(hintLabels()).toEqual(["Hint 1 of 3"]);
    expect(sidePanelArea().hasAttribute("inert")).toBe(true);
    expect(document.activeElement).toBe(commandLine());
  });

  test("shows the handbook with the focus on its search on F2", async () => {
    renderCompact();
    await userEvent.keyboard("{F2}");
    expect(sidePanelArea().hasAttribute("inert")).toBe(false);
    expect(document.activeElement).toBe(
      screen.getByRole("searchbox", { name: "Search the handbook" }),
    );
  });

  test("shows the handbook from the pause menu's Handbook entry", async () => {
    renderCompact();
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("button", { name: "Handbook" }));
    expect(sidePanelArea().hasAttribute("inert")).toBe(false);
    expect(document.activeElement).toBe(
      screen.getByRole("searchbox", { name: "Search the handbook" }),
    );
  });

  test("goes back to the terminal when the player opens a ticket", async () => {
    renderCompact();
    await userEvent.keyboard("{F3}");
    await userEvent.click(screen.getByRole("button", { name: "Back to the inbox" }));
    await userEvent.click(screen.getByRole("button", { name: "First steps In progress" }));
    expect(sidePanelArea().hasAttribute("inert")).toBe(true);
    expect(document.activeElement).toBe(commandLine());
  });

  test("shows the side panel for a toast's mail", async () => {
    renderCompact();
    await userEvent.click(
      within(notifications()).getByRole("button", { name: /Welcome to the team!/u }),
    );
    expect(sidePanelArea().hasAttribute("inert")).toBe(false);
    expect(document.activeElement).toBe(
      within(mailPanel()).getByRole("heading", { name: "Welcome to the team!" }),
    );
  });

  test("gives the side panel the focus of a dismissed toast while it covers the terminal", async () => {
    renderCompact();
    await userEvent.keyboard("{F3}");
    await userEvent.click(within(notifications()).getByRole("button", { name: "Dismiss" }));
    expect(document.activeElement).toBe(screen.getByRole("tab", { name: "Tickets" }));
  });

  test("shows the part that has the focus when the window becomes compact", async () => {
    renderGameScreen();
    resizeLayout(900, 900);
    await userEvent.click(screen.getByRole("tab", { name: "Handbook" }));
    resizeLayout(800, 900);
    expect(sidePanelArea().hasAttribute("inert")).toBe(false);
    expect(terminalArea().hasAttribute("inert")).toBe(true);
    expect(document.activeElement).toBe(screen.getByRole("tab", { name: "Handbook" }));
    // Wide again, both are shown; compact again with the focus in the terminal, the terminal.
    resizeLayout(900, 900);
    expect(sidePanelArea().hasAttribute("inert")).toBe(false);
    expect(terminalArea().hasAttribute("inert")).toBe(false);
    expect(screen.getByRole("complementary", { name: "Side panel" })).toBe(sidePanelArea());
    expect(sidePanelHint()).toBeNull();
    await userEvent.click(commandLine());
    resizeLayout(800, 900);
    expect(sidePanelArea().hasAttribute("inert")).toBe(true);
    expect(terminalArea().hasAttribute("inert")).toBe(false);
  });

  test("follows a larger font size, which widens the probe", () => {
    renderGameScreen();
    resizeLayout(1000, 900);
    expect(frame().getAttribute("data-layout")).toBe("wide");
    resizeLayout(1000, 1800);
    expect(frame().getAttribute("data-layout")).toBe("compact");
  });

  test("takes no F3 while the pause menu is open", async () => {
    renderCompact();
    await userEvent.keyboard("{Escape}{F3}");
    expect(pauseMenu()).not.toBeNull();
    expect(sidePanelArea().hasAttribute("inert")).toBe(true);
  });
});

describe("GameScreen: the workstation's clock (ADR 0150)", () => {
  function clock() {
    return screen.getByRole("banner").querySelector(".desk-clock");
  }

  test.each([
    ["en", "Clock of your workstation: Mon 08:30 · it-pc03"],
    ["de", "Uhr deines Arbeitsplatzes: Mon 08:30 · it-pc03"],
  ] as const)("shows the morning of chapter 0's working day in %s", (language, text) => {
    renderGameScreen(language);
    expect(clock()?.textContent).toBe(text);
    expect(clock()?.querySelector("time")?.getAttribute("dateTime")).toBe("08:30");
    expect(frame().getAttribute("data-daylight")).toBe("0");
  });

  test("moves to the evening when the chapter's last ticket is solved", async () => {
    renderGameScreen();
    await userEvent.keyboard("cd welcome{Enter}");
    expect(clock()?.querySelector("time")?.textContent).toBe("Mon 17:30");
    expect(frame().getAttribute("data-daylight")).toBe("4");
  });

  test("shows the day of the open ticket's chapter", () => {
    // tidying-up is the third chapter: a Wednesday, with none of its three tickets solved.
    renderGameScreen("en", "project-folders");
    expect(clock()?.querySelector("time")?.textContent).toBe("Wed 08:30");
  });
});

describe("GameScreen: the penguin as a companion (ADR 0153)", () => {
  function companion() {
    return document.querySelector(".penguin-companion");
  }

  test.each([
    ["en", "Hint 1 of 3"],
    ["de", "Hinweis 1 von 3"],
  ] as const)(
    "comes by with a new hint from F1 in %s, hidden from screen readers",
    async (language, text) => {
      renderGameScreen(language);
      expect(companion()).toBeNull();
      await userEvent.keyboard("{F1}");
      expect(companion()?.getAttribute("aria-hidden")).toBe("true");
      expect(companion()?.querySelector(".penguin-companion__bubble")?.textContent).toBe(text);
      expect(companion()?.querySelector(".portrait")?.getAttribute("data-character")).toBe(
        "penguin",
      );
    },
  );

  test("comes by with the game command hint and names the next hint", async () => {
    renderGameScreen();
    await userEvent.keyboard("{F1}");
    await userEvent.keyboard("hint{Enter}");
    expect(companion()?.textContent).toBe("Hint 2 of 3");
  });

  test("goes again after a few seconds", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      renderGameScreen();
      await userEvent.keyboard("{F1}");
      expect(companion()).not.toBeNull();
      act(() => {
        vi.advanceTimersByTime(COMPANION_DURATION_MS);
      });
      expect(companion()).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  test("does not come when every hint is shown already", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      renderGameScreen();
      await userEvent.keyboard("{F1}{F1}{F1}");
      act(() => {
        vi.advanceTimersByTime(COMPANION_DURATION_MS);
      });
      await userEvent.keyboard("{F1}");
      expect(companion()).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("GameScreen: the playground (ADR 0166)", () => {
  const PLAYGROUND: Readonly<
    Record<MandatoryLanguage, { row: string; title: string; intro: string; chapter: string }>
  > = {
    en: {
      row: "Playground Free practice",
      title: "Playground",
      intro: "Kai has set up a playground for you",
      chapter: "First day",
    },
    de: {
      row: "Spielwiese Freies Üben",
      title: "Spielwiese",
      intro: "Kai hat dir eine Spielwiese eingerichtet",
      chapter: "Der erste Tag",
    },
  };

  /** Goes to the inbox and opens the playground from its row. */
  async function openPlayground(language: MandatoryLanguage = "en") {
    await userEvent.click(screen.getByRole("button", { name: INBOX[language].back }));
    await userEvent.click(screen.getByRole("button", { name: PLAYGROUND[language].row }));
  }

  test.each(MANDATORY_LANGUAGES)(
    "opens the playground from the inbox of a sandbox game in %s",
    async (language) => {
      renderGameScreen(language, "first-steps", "sandbox");
      await userEvent.keyboard("ls{Enter}");
      await openPlayground(language);
      const expected = PLAYGROUND[language];
      const panel = screen.getByRole("article", { name: expected.title });
      expect(panel.textContent).toContain(expected.intro);
      expect(panel.querySelector(".stamp, .ticket__state")).toBeNull();
      expect(guideWords().textContent).toBe(`${expected.chapter}${expected.title}`);
      expect(screen.queryByRole("button", { name: EXPECTED[language].hintHint })).toBeNull();
      // A fresh terminal of its own, which has the focus.
      const input = screen.getByRole("textbox", { name: EXPECTED[language].input });
      expect(input).toBe(document.activeElement);
      expect(screen.getByRole("log").textContent).not.toContain("$ ls");
      await userEvent.keyboard("cat practice/reports/report-q1.txt{Enter}");
      expect(screen.getByRole("log").textContent).toContain("Quarter 1: 12 400 gnomes sold");
    },
  );

  test("is missing from the inbox of a story game until the first chapter is solved", async () => {
    renderGameScreen();
    await userEvent.click(screen.getByRole("button", { name: "Back to the inbox" }));
    expect(screen.queryByRole("button", { name: PLAYGROUND.en.row })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "First steps In progress" }));
    await solve("first-steps");
    await userEvent.click(screen.getByRole("button", { name: "Back to the inbox" }));
    expect(screen.getByRole("button", { name: PLAYGROUND.en.row })).toBeDefined();
  });

  test.each([
    ["trainee", "max is not in the sudoers file."],
    ["junior-linux-admin", "root"],
  ])("lets a player use sudo only from the promotion on: %s (ADR 0188)", async (rank, answer) => {
    const [first, ...others] = content.chapters;
    if (first === undefined) {
      throw new Error("the test content has no chapter");
    }
    const chapters = [{ ...first, promotion: rank }, ...others];
    const start = newGame("first-steps", "sandbox");
    const tickets = first.levels.map((level) => ({ ...newTicketRecord(level), solved: true }));
    const save = { ...start, tickets };
    renderGameScreen("en", "first-steps", "sandbox", save, false, { ...content, chapters });
    await openPlayground();
    await userEvent.click(commandLine());
    await userEvent.keyboard("sudo whoami{Enter}");
    expect(screen.getByRole("log").textContent).toContain(`$ sudo whoami${answer}`);
  });

  test("marks the playground's row as current in the inbox during a visit", async () => {
    renderGameScreen("en", "first-steps", "sandbox");
    await openPlayground();
    await userEvent.click(screen.getByRole("button", { name: "Back to the inbox" }));
    const row = screen.getByRole("button", { name: PLAYGROUND.en.row });
    expect(row.getAttribute("aria-current")).toBe("true");
    expect(row).toBe(document.activeElement);
    expect(inboxRows()[0]?.tickets[0]?.current).toBe(false);
    // The terminal stays the playground's while the inbox is shown.
    await userEvent.click(commandLine());
    await userEvent.keyboard("cat practice/reports/report-q2.txt{Enter}");
    expect(screen.getByRole("log").textContent).toContain("Quarter 2: 18 900 gnomes sold");
  });

  test("changes nothing the game keeps: no XP, no commands used, no game time", async () => {
    const { onProgress } = renderGameScreen("en", "first-steps", "sandbox");
    const before = onProgress.mock.calls.length;
    const saved = lastAutosave(onProgress);
    await openPlayground();
    await userEvent.keyboard("mkdir tmp; cd tmp; pwd; hint{Enter}{F1}");
    expect(onProgress.mock.calls.length).toBe(before);
    expect(lastAutosave(onProgress)).toEqual(saved);
    expect(hintLabels()).toEqual([]);
    expect(screen.getByRole("log").textContent).toContain(
      "There is no ticket here, so there are no hints either.",
    );
    expect(within(screen.getByRole("banner")).getByText("0 XP")).toBeDefined();
  });

  test("goes back to the ticket where the player left it, and starts fresh on every visit", async () => {
    renderGameScreen("en", "first-steps", "sandbox");
    await userEvent.keyboard("pwd{Enter}");
    await openPlayground();
    await userEvent.keyboard("mkdir experiment{Enter}");
    await userEvent.click(screen.getByRole("button", { name: "Back to the inbox" }));
    await userEvent.click(screen.getByRole("button", { name: "First steps In progress" }));
    expect(screen.getByRole("article", { name: "First steps" })).toBeDefined();
    expect(commandLine()).toBe(document.activeElement);
    const log = screen.getByRole("log");
    expect(log.textContent).toContain("max@it-pc03:~$ pwd");
    expect(log.textContent).not.toContain("experiment");
    expect(screen.getByRole("button", { name: "F1 Hint" })).toBeDefined();

    await openPlayground();
    await userEvent.keyboard("cd experiment{Enter}");
    expect(screen.getByRole("log").textContent).toContain(
      "bash: cd: experiment: No such file or directory",
    );
  });
});

describe("GameScreen: the chapter map (ADR 0167)", () => {
  /** Goes to the inbox and opens the chapter map with its button. */
  async function openMap() {
    await userEvent.click(screen.getByRole("button", { name: "Back to the inbox" }));
    await userEvent.click(screen.getByRole("button", { name: "Chapter map" }));
    return screen.getByRole("dialog", { name: "The Gnomefield building" });
  }

  function plates(dialog: HTMLElement) {
    return [...dialog.querySelectorAll(".chapter-map__plate")].map((plate) => plate.textContent);
  }

  test("shows the floors of a new story game, all but the first locked, and pauses the game", async () => {
    renderGameScreen();
    const dialog = await openMap();
    expect(plates(dialog)).toEqual([
      "First day 0 of 1 solved You are here",
      "What others left behind Locked",
      "Tidying up Locked",
      "Search and find Locked",
      "Pipes and redirection Locked",
    ]);
    expect(frame().hasAttribute("inert")).toBe(true);
    // F1 shows no hint while the map is open.
    await userEvent.keyboard("{F1}");
    expect(hintLabels()).toEqual([]);
  });

  test("gives the focus back to its button when it closes with Esc or the button", async () => {
    renderGameScreen();
    await openMap();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: "Chapter map" })).toBe(document.activeElement);
    expect(pauseMenu()).toBeNull();

    await userEvent.keyboard("{Enter}");
    await userEvent.click(screen.getByRole("button", { name: "Back to work" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: "Chapter map" })).toBe(document.activeElement);
  });

  test("leads from an open floor to its next ticket in the inbox", async () => {
    renderGameScreen("en", "project-folders");
    await solve("project-folders");
    const dialog = await openMap();
    expect(plates(dialog)).toEqual([
      "First day 0 of 1 solved",
      "What others left behind 0 of 1 solved",
      "Tidying up 1 of 3 solved You are here",
      "Search and find 0 of 1 solved",
      "Pipes and redirection 0 of 1 solved",
    ]);
    await userEvent.click(within(dialog).getByRole("button", { name: /^Tidying up/u }));
    expect(screen.queryByRole("dialog")).toBeNull();
    const row = screen.getByRole("button", { name: "Backup before the switch update New" });
    expect(row).toBe(document.activeElement);
    expect(screen.getByRole("heading", { level: 2, name: "Inbox" })).toBeDefined();
  });

  test("leads to the first ticket of a solved chapter", async () => {
    // Sandbox mode, whose promotion is a toast instead of a card over the game.
    renderGameScreen("en", "first-steps", "sandbox");
    await solve("first-steps");
    const dialog = await openMap();
    await userEvent.click(within(dialog).getByRole("button", { name: /^First day/u }));
    expect(screen.getByRole("button", { name: "First steps Solved" })).toBe(document.activeElement);
  });

  test("shows the floor of the open ticket as the current one during a playground visit", async () => {
    renderGameScreen("en", "switch-backup");
    await userEvent.click(screen.getByRole("button", { name: "Back to the inbox" }));
    await userEvent.click(screen.getByRole("button", { name: "Playground Free practice" }));
    const dialog = await openMap();
    expect(within(dialog).getByRole("button", { name: /You are here$/u }).textContent).toBe(
      "Tidying up 0 of 3 solved You are here",
    );
  });
});

const RESTART: Readonly<
  Record<MandatoryLanguage, { button: string; title: string; cancel: string }>
> = {
  en: { button: "Start again", title: "Start this ticket again?", cancel: "Cancel" },
  de: { button: "Neu starten", title: "Ticket neu starten?", cancel: "Abbrechen" },
};

function terminalOutput() {
  return screen.getByRole("log", { name: "Terminal output" });
}

/** Starts the open ticket again and confirms the question. */
async function restart() {
  await userEvent.click(screen.getByRole("button", { name: "Start again" }));
  const dialog = screen.getByRole("alertdialog", { name: "Start this ticket again?" });
  await userEvent.click(within(dialog).getByRole("button", { name: "Start again" }));
}

describe("GameScreen: starting a ticket again (ADR 0182)", () => {
  test.each(MANDATORY_LANGUAGES)("asks first and pauses the game in %s", async (language) => {
    renderGameScreen(language);
    const expected = RESTART[language];
    const button = screen.getByRole("button", { name: expected.button });
    await userEvent.click(button);
    const dialog = screen.getByRole("alertdialog", { name: expected.title });
    expect(frame().hasAttribute("inert")).toBe(true);
    expect(within(dialog).getByRole("button", { name: expected.cancel })).toBe(
      document.activeElement,
    );
  });

  test.each(["{Escape}", "{Enter}"])("changes nothing after %s", async (key) => {
    renderGameScreen("en", "switch-backup");
    await userEvent.keyboard("rm ~/network/switch-floor2.conf{Enter}");
    const button = screen.getByRole("button", { name: "Start again" });
    await userEvent.click(button);
    await userEvent.keyboard(key);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(pauseMenu()).toBeNull();
    expect(button).toBe(document.activeElement);
    expect(terminalOutput().textContent).toContain("rm ~/network/switch-floor2.conf");
  });

  test("brings a deleted file back in an empty terminal with the focus", async () => {
    renderGameScreen("en", "switch-backup");
    await userEvent.keyboard("rm ~/network/switch-floor2.conf{Enter}");
    await restart();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(commandLine()).toBe(document.activeElement);
    expect(terminalOutput().textContent).not.toContain("rm ~/network");
    await userEvent.keyboard("ls ~/network{Enter}");
    expect(terminalOutput().textContent).toContain("switch-floor2.conf");
    // The ticket can be solved after all.
    await solve("switch-backup");
    expect(guideWords().textContent).toContain("Solved");
  });

  test("goes back to the last completed step and keeps the hints", async () => {
    const { onProgress } = renderGameScreen("en", "project-folders");
    await userEvent.keyboard("mkdir -p ~/projects/relaunch/docs ~/projects/relaunch/drafts{Enter}");
    await userEvent.keyboard("{F1}");
    await userEvent.keyboard("rm -r ~/projects/relaunch{Enter}");
    await restart();
    expect(guideWords().textContent).toContain("Step 2 of 2");
    expect(hintLabels()).toEqual(["Hint 1 of 3"]);
    await userEvent.keyboard("ls ~/projects/relaunch{Enter}");
    expect(terminalOutput().textContent).toContain("drafts");
    expect(lastAutosave(onProgress).tickets).toEqual([
      ticketRecord("project-folders", { checkpoint: "folders", hintsShown: 1 }),
    ]);
  });

  test("keeps a solved ticket solved, silently", async () => {
    const { onProgress, play } = renderGameScreen("en", "first-steps", "sandbox");
    await userEvent.keyboard("cd welcome{Enter}");
    play.mockClear();
    await restart();
    expect(guideWords().textContent).toContain("Solved");
    expect(play).not.toHaveBeenCalled();
    expect(lastAutosave(onProgress).tickets).toEqual([
      ticketRecord("first-steps", { solved: true }),
    ]);
  });

  test("starts again more than once, and the new terminal stays across tickets", async () => {
    renderGameScreen("en", "switch-backup");
    await restart();
    await userEvent.keyboard("rm ~/network/switch-floor2.conf{Enter}");
    await restart();
    await userEvent.keyboard("echo second{Enter}");
    await userEvent.click(screen.getByRole("button", { name: "Back to the inbox" }));
    await userEvent.click(screen.getByRole("button", { name: /^New project folders/u }));
    expect(commandLine()).toBe(document.activeElement);
    await userEvent.click(screen.getByRole("button", { name: "Back to the inbox" }));
    await userEvent.click(screen.getByRole("button", { name: /^Backup before/u }));
    expect(terminalOutput().textContent).toContain("echo second");
    expect(terminalOutput().textContent).not.toContain("rm ~/network");
  });

  test("the playground has no ticket to start again", async () => {
    renderGameScreen("en", "first-steps", "sandbox");
    await userEvent.click(screen.getByRole("button", { name: "Back to the inbox" }));
    const row = document.querySelector<HTMLElement>(".inbox-ticket--playground");
    if (row === null) {
      throw new Error("The inbox has no playground.");
    }
    await userEvent.click(row);
    expect(screen.queryByRole("button", { name: "Start again" })).toBeNull();
  });
});
