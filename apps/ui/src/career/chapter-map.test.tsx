// @vitest-environment jsdom
// Tests of the chapter map (ADR 0167) in both languages: a modal dialog with the building's floors
// in chapter order, their nameplates with progress or "Locked", "You are here" on the current
// floor, lit windows for solved tickets, the open floors as buttons, and the ways back to work.
import { MANDATORY_LANGUAGES, type MandatoryLanguage } from "@penguin-ops/content";
import type { MapFloor } from "@penguin-ops/gameplay";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vitest";

import { loadTestContent } from "../content/test-content";
import { TextsProvider } from "../texts/texts-context";
import { createTexts } from "../texts/ui-texts";
import { ChapterMap } from "./chapter-map";

const content = loadTestContent();

const FLOORS: readonly MapFloor[] = [
  { id: "first-day", open: true, progress: { solved: 1, count: 1 }, next: "first-steps" },
  { id: "left-behind", open: true, progress: { solved: 0, count: 1 }, next: "printer-floor2" },
  { id: "tidying-up", open: false, progress: { solved: 0, count: 3 }, next: "project-folders" },
];

const EXPECTED: Readonly<
  Record<MandatoryLanguage, { title: string; intro: string; plates: string[]; close: string }>
> = {
  en: {
    title: "The Gnomefield building",
    intro:
      "Every chapter is a floor of the building, and every solved ticket switches on a light. " +
      "Choose an open floor to see its tickets.",
    plates: [
      "First day 1 of 1 solved",
      "What others left behind 0 of 1 solved You are here",
      "Tidying up Locked",
    ],
    close: "Back to work",
  },
  de: {
    title: "Das Gnomefield-Gebäude",
    intro:
      "Jedes Kapitel ist ein Stockwerk des Gebäudes, und jedes gelöste Ticket schaltet ein Licht " +
      "an. Wähle ein offenes Stockwerk, um seine Tickets zu sehen.",
    plates: [
      "Der erste Tag 1 von 1 gelöst",
      "Was andere liegen ließen 0 von 1 gelöst Du bist hier",
      "Aufräumen Gesperrt",
    ],
    close: "Zurück an die Arbeit",
  },
};

function renderMap(language: MandatoryLanguage = "en") {
  const onChoose = vi.fn<(floor: MapFloor) => void>();
  const onClose = vi.fn<() => void>();
  render(
    <TextsProvider texts={createTexts(content.uiCatalogs, language)}>
      <ChapterMap floors={FLOORS} current="left-behind" onChoose={onChoose} onClose={onClose} />
    </TextsProvider>,
  );
  return { onChoose, onClose };
}

afterEach(() => {
  cleanup();
});

describe("ChapterMap", () => {
  test.each(MANDATORY_LANGUAGES)(
    "shows the floors in chapter order with their plates in %s",
    (language) => {
      renderMap(language);
      const expected = EXPECTED[language];
      const dialog = screen.getByRole("dialog", { name: expected.title });
      expect(dialog.getAttribute("aria-modal")).toBe("true");
      expect(screen.getByRole("dialog", { description: expected.intro })).toBe(dialog);
      const floors = within(within(dialog).getByRole("list")).getAllByRole("listitem");
      expect(
        floors.map((floor) => floor.querySelector(".chapter-map__plate")?.textContent),
      ).toEqual(expected.plates);
    },
  );

  test("makes the open floors buttons and marks the current one as the location", () => {
    renderMap();
    const plates = screen
      .getAllByRole("button")
      .filter((button) => button.matches(".chapter-map__plate"));
    expect(plates.map((plate) => plate.textContent)).toEqual(EXPECTED.en.plates.slice(0, 2));
    expect(plates.map((plate) => plate.getAttribute("aria-current"))).toEqual([null, "location"]);
    const locked = document.querySelector(".chapter-map__plate--locked");
    expect(locked?.tagName).toBe("DIV");
    expect(locked?.querySelector("svg.icon")).not.toBeNull();
  });

  test("lights one window per solved ticket and hides the windows from screen readers", () => {
    renderMap();
    const windows = [...document.querySelectorAll(".chapter-map__windows")];
    expect(windows.map((row) => row.getAttribute("aria-hidden"))).toEqual(["true", "true", "true"]);
    expect(
      windows.map((row) =>
        [...row.querySelectorAll(".chapter-map__window")].map((window) =>
          window.getAttribute("data-window"),
        ),
      ),
    ).toEqual([["lit"], ["dark"], ["dark", "dark", "dark"]]);
  });

  test("gives the button back to work the focus and closes with it", async () => {
    const { onClose } = renderMap("de");
    const close = screen.getByRole("button", { name: EXPECTED.de.close });
    expect(close).toBe(document.activeElement);
    await userEvent.keyboard("{Enter}");
    expect(onClose).toHaveBeenCalledOnce();
  });

  test("closes with Esc, once while it is held down", () => {
    const { onClose } = renderMap();
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.keyDown(document, { key: "Escape", repeat: true });
    expect(onClose).toHaveBeenCalledOnce();
  });

  test("leads to the floor the player chooses", async () => {
    const { onChoose, onClose } = renderMap();
    await userEvent.click(screen.getByRole("button", { name: "First day 1 of 1 solved" }));
    expect(onChoose).toHaveBeenCalledExactlyOnceWith(FLOORS[0]);
    expect(onClose).not.toHaveBeenCalled();
  });
});
