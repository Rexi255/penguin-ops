// @vitest-environment jsdom
// Tests of the start screen in both languages with Testing Library, which renders the screen into
// jsdom's document and finds elements the way a player or a screen reader does: by role and name.
import { MANDATORY_LANGUAGES, type MandatoryLanguage } from "@penguin-ops/content";
import { cleanup, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vitest";

import { loadBundledContent } from "../content/bundled-content";
import { readCssRules } from "../css-rules";
import stylesCss from "../styles.css?raw";
import { TextsProvider } from "../texts/texts-context";
import { createTexts } from "../texts/ui-texts";
import { StartScreen } from "./start-screen";

const { uiCatalogs } = loadBundledContent();

const MENU: Readonly<Record<MandatoryLanguage, { name: string; entries: string[] }>> = {
  en: { name: "Main menu", entries: ["Play", "Settings", "Quit"] },
  de: { name: "Hauptmenü", entries: ["Spielen", "Einstellungen", "Beenden"] },
};

function renderStartScreen(language: MandatoryLanguage, focusedEntry?: "settings") {
  const onPlay = vi.fn<() => void>();
  const onSettings = vi.fn<() => void>();
  const onQuit = vi.fn<() => void>();
  render(
    <TextsProvider texts={createTexts(uiCatalogs, language)}>
      <StartScreen
        version="1.2.3"
        onPlay={onPlay}
        onSettings={onSettings}
        onQuit={onQuit}
        focusedEntry={focusedEntry}
      />
    </TextsProvider>,
  );
  return { onPlay, onSettings, onQuit };
}

afterEach(() => {
  cleanup();
});

describe("StartScreen", () => {
  test.each(MANDATORY_LANGUAGES)("shows the logo as the level 1 heading in %s", (language) => {
    renderStartScreen(language);
    const heading = screen.getByRole("heading", { level: 1, name: "PenguinOps" });
    const logo = within(heading).getByRole("img", { name: "PenguinOps" });
    expect(logo.getAttribute("src")).toMatch(/logo-horizontal-dark\.svg/u);
  });

  test("lays the eyelid of the logo's penguin over the logo, hidden from screen readers", () => {
    renderStartScreen("en");
    const logo = screen.getByRole("img", { name: "PenguinOps" });
    const eyelid = logo.parentElement?.querySelector(".start-screen__logo-eyelid");
    expect(eyelid?.getAttribute("aria-hidden")).toBe("true");
    expect(eyelid?.textContent).toBe("");
  });

  test("rests the logo's eyelid open, where its blink starts and ends, on the idle duration", () => {
    // A stopped loop ("reduce motion" zeroes the idle duration) shows the eyelid's own style, so
    // the blink must start and end in it and never leave the eye shut.
    const rules = readCssRules(stylesCss);
    const rest = rules.find((rule) => rule.selector === ".start-screen__logo-eyelid")?.declarations;
    const frame = (name: string) =>
      rules.find(
        (rule) =>
          rule.conditions.at(-1) === "@keyframes scene-blink" &&
          rule.selector.split(/,\s*/u).includes(name),
      )?.declarations;
    expect(rest?.get("transform")).toBe("scaleY(0)");
    expect(frame("0%")?.get("transform")).toBe(rest?.get("transform"));
    expect(frame("100%")?.get("transform")).toBe(rest?.get("transform"));
    expect(rest?.get("animation")).toMatch(/var\(--motion-duration-idle\)/u);
  });

  test.each([
    ["en", "IT department, Gnomefield GmbH"],
    ["de", "IT-Abteilung, Gnomefield GmbH"],
  ] as const)("names the company under the logo in %s", (language, tagline) => {
    renderStartScreen(language);
    expect(screen.getByText(tagline).tagName).toBe("P");
  });

  test("draws the office scene behind the menu, hidden from screen readers", () => {
    const { container } = render(
      <TextsProvider texts={createTexts(uiCatalogs, "en")}>
        <StartScreen version="1.2.3" onPlay={vi.fn()} onSettings={vi.fn()} onQuit={vi.fn()} />
      </TextsProvider>,
    );
    const scene = container.querySelector(".start-screen__scene");
    expect(scene?.tagName.toLowerCase()).toBe("svg");
    expect(scene?.getAttribute("aria-hidden")).toBe("true");
    expect(scene?.compareDocumentPosition(screen.getByRole("navigation"))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  test.each(MANDATORY_LANGUAGES)("names the menu and its entries in %s", (language) => {
    renderStartScreen(language);
    const menu = screen.getByRole("navigation", { name: MENU[language].name });
    const entries = within(menu).getAllByRole("button");
    expect(entries.map((entry) => entry.textContent)).toEqual(MENU[language].entries);
  });

  test("gives Play, the first menu entry, the keyboard focus without a save", () => {
    renderStartScreen("en");
    expect(screen.getByRole("button", { name: "Play" })).toBe(document.activeElement);
  });

  test("plays when the player presses Enter on the focused entry", async () => {
    const { onPlay, onQuit } = renderStartScreen("de");
    await userEvent.keyboard("{Enter}");
    expect(onPlay).toHaveBeenCalledExactlyOnceWith();
    expect(onQuit).not.toHaveBeenCalled();
  });

  test("plays when the player chooses Play with the mouse", async () => {
    const { onPlay, onQuit } = renderStartScreen("en");
    await userEvent.click(screen.getByRole("button", { name: "Play" }));
    expect(onPlay).toHaveBeenCalledExactlyOnceWith();
    expect(onQuit).not.toHaveBeenCalled();
  });

  test("quits when the player chooses Quit with the mouse", async () => {
    const { onPlay, onQuit } = renderStartScreen("en");
    await userEvent.click(screen.getByRole("button", { name: "Quit" }));
    // Without arguments: the desktop API cannot take the click event.
    expect(onQuit).toHaveBeenCalledExactlyOnceWith();
    expect(onPlay).not.toHaveBeenCalled();
  });

  test("opens the settings when the player chooses Settings", async () => {
    const { onPlay, onSettings, onQuit } = renderStartScreen("en");
    await userEvent.click(screen.getByRole("button", { name: "Settings" }));
    expect(onSettings).toHaveBeenCalledExactlyOnceWith();
    expect(onPlay).not.toHaveBeenCalled();
    expect(onQuit).not.toHaveBeenCalled();
  });

  test("gives Settings the focus on the way back from them", () => {
    renderStartScreen("de", "settings");
    expect(screen.getByRole("button", { name: "Einstellungen" })).toBe(document.activeElement);
  });

  test("quits when the player moves to Quit with Tab and presses Enter", async () => {
    const { onPlay, onQuit } = renderStartScreen("de");
    await userEvent.tab();
    await userEvent.tab();
    expect(screen.getByRole("button", { name: "Beenden" })).toBe(document.activeElement);
    await userEvent.keyboard("{Enter}");
    expect(onQuit).toHaveBeenCalledTimes(1);
    expect(onPlay).not.toHaveBeenCalled();
  });

  test.each(MANDATORY_LANGUAGES)("shows the version as code in %s", (language) => {
    renderStartScreen(language);
    const footer = screen.getByRole("contentinfo");
    expect(footer.textContent).toBe("Version 1.2.3");
    expect(footer.querySelector("code")?.textContent).toBe("1.2.3");
  });

  test("needs a TextsProvider", () => {
    // React reports the error of a component on the console as well.
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(() =>
      render(
        <StartScreen
          version="1.2.3"
          onPlay={() => undefined}
          onSettings={() => undefined}
          onQuit={() => undefined}
        />,
      ),
    ).toThrow("useTexts needs a TextsProvider above the component.");
    consoleError.mockRestore();
  });

  test("has an entry for the developer mode before Quit only when it gets one (ADR 0127)", async () => {
    const onDeveloperMode = vi.fn<() => void>();
    render(
      <TextsProvider texts={createTexts(uiCatalogs, "de")}>
        <StartScreen
          version="1.2.3"
          onPlay={vi.fn()}
          onSettings={vi.fn()}
          onQuit={vi.fn()}
          onDeveloperMode={onDeveloperMode}
        />
      </TextsProvider>,
    );
    const menu = screen.getByRole("navigation", { name: MENU.de.name });
    const entries = within(menu).getAllByRole("button");
    expect(entries.map((entry) => entry.textContent)).toEqual([
      "Spielen",
      "Einstellungen",
      "Developer mode",
      "Beenden",
    ]);
    await userEvent.click(within(menu).getByRole("button", { name: "Developer mode" }));
    expect(onDeveloperMode).toHaveBeenCalledOnce();
  });

  describe("with a save to continue (ADR 0135)", () => {
    function renderWithContinue(language: MandatoryLanguage, focusedEntry?: "settings") {
      const onContinue = vi.fn<() => void>();
      const onPlay = vi.fn<() => void>();
      const onSettings = vi.fn<() => void>();
      const onQuit = vi.fn<() => void>();
      render(
        <TextsProvider texts={createTexts(uiCatalogs, language)}>
          <StartScreen
            version="1.2.3"
            onContinue={onContinue}
            onPlay={onPlay}
            onSettings={onSettings}
            onQuit={onQuit}
            focusedEntry={focusedEntry}
          />
        </TextsProvider>,
      );
      return { onContinue, onPlay, onSettings, onQuit };
    }

    test.each([
      ["en", "Continue"],
      ["de", "Weiterspielen"],
    ] as const)("puts Continue first as a paper button in %s", (language, label) => {
      renderWithContinue(language);
      const menu = screen.getByRole("navigation", { name: MENU[language].name });
      const entries = within(menu).getAllByRole("button");
      expect(entries.map((entry) => entry.textContent)).toEqual([label, ...MENU[language].entries]);
      expect(entries[0]?.classList.contains("button--paper")).toBe(true);
      expect(entries.slice(1).some((entry) => entry.classList.contains("button--paper"))).toBe(
        false,
      );
    });

    test("gives Continue the focus, so that Enter plays the last save", async () => {
      const { onContinue, onPlay } = renderWithContinue("en");
      expect(screen.getByRole("button", { name: "Continue" })).toBe(document.activeElement);
      await userEvent.keyboard("{Enter}");
      expect(onContinue).toHaveBeenCalledExactlyOnceWith();
      expect(onPlay).not.toHaveBeenCalled();
    });

    test("continues when the player chooses Continue with the mouse", async () => {
      const { onContinue, onPlay } = renderWithContinue("de");
      await userEvent.click(screen.getByRole("button", { name: "Weiterspielen" }));
      expect(onContinue).toHaveBeenCalledExactlyOnceWith();
      expect(onPlay).not.toHaveBeenCalled();
    });

    test("still opens the save slots with Play, one Tab after Continue", async () => {
      const { onContinue, onPlay } = renderWithContinue("en");
      await userEvent.tab();
      expect(screen.getByRole("button", { name: "Play" })).toBe(document.activeElement);
      await userEvent.keyboard("{Enter}");
      expect(onPlay).toHaveBeenCalledExactlyOnceWith();
      expect(onContinue).not.toHaveBeenCalled();
    });

    test("gives Settings the focus on the way back from them", () => {
      renderWithContinue("en", "settings");
      expect(screen.getByRole("button", { name: "Settings" })).toBe(document.activeElement);
    });
  });
});
