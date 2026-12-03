// @vitest-environment jsdom
// Tests of the handbook panel (ROADMAP M3.11c, ADR 0117) in both languages: the empty state, the
// search field above the learned commands with their summaries and how many there are, the search
// that narrows the list or finds nothing, a row that opens its entry, the entry with its heading,
// summary, explanation, options and examples, the button back to the list, and where the focus
// goes.
import { MANDATORY_LANGUAGES, type MandatoryLanguage } from "@penguin-ops/content";
import { cleanup, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, test, vi } from "vitest";

import { loadBundledContent } from "../content/bundled-content";
import { TextsProvider } from "../texts/texts-context";
import { createTexts } from "../texts/ui-texts";
import { HandbookPanel } from "./handbook-panel";
import { handbookViews } from "./handbook-texts";

const content = loadBundledContent();

const LEARNED = ["pwd", "ls", "cd", "cat"];

const EXPECTED: Readonly<
  Record<
    MandatoryLanguage,
    {
      empty: string;
      search: string;
      title: string;
      count: string;
      one: string;
      rows: readonly [string, string, string, string];
      query: string;
      noMatch: string;
      back: string;
      summary: string;
      options: string;
      option: string;
      examples: string;
      example: string;
    }
  >
> = {
  en: {
    empty: "The commands you learn will appear here.",
    search: "Search the handbook",
    title: "Commands",
    count: "4 commands",
    one: "1 command",
    rows: [
      "pwd Shows the directory you are in.",
      "ls Lists the contents of a directory.",
      "cd Changes the directory you are in.",
      "cat Shows the contents of files.",
    ],
    query: "file",
    noMatch: "No command you have learned matches your search.",
    back: "Back to the commands",
    summary: "Shows the contents of files.",
    options: "Options",
    option: "-nNumbers every line of the output.",
    examples: "Examples",
    example: "cat -n notes.txtShows the file notes.txt with line numbers.",
  },
  de: {
    empty: "Hier erscheinen die Befehle, die du lernst.",
    search: "Handbuch durchsuchen",
    title: "Befehle",
    count: "4 Befehle",
    one: "1 Befehl",
    rows: [
      "pwd Zeigt das Verzeichnis, in dem du bist.",
      "ls Listet den Inhalt eines Verzeichnisses auf.",
      "cd Wechselt das Verzeichnis, in dem du bist.",
      "cat Zeigt den Inhalt von Dateien.",
    ],
    query: "datei",
    noMatch: "Kein Befehl, den du gelernt hast, passt zu deiner Suche.",
    back: "Zurück zu den Befehlen",
    summary: "Zeigt den Inhalt von Dateien.",
    options: "Optionen",
    option: "-nNummeriert jede Zeile der Ausgabe.",
    examples: "Beispiele",
    example: "cat -n notes.txtZeigt die Datei notes.txt mit Zeilennummern.",
  },
};

/** The handbook panel with the search and the open entry kept in state, as the game screen does. */
function StatefulHandbookPanel({
  language,
  commands = LEARNED,
  onOpen = () => undefined,
}: {
  readonly language: MandatoryLanguage;
  readonly commands?: readonly string[];
  readonly onOpen?: (command: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [opened, setOpened] = useState<string | undefined>(undefined);
  return (
    <HandbookPanel
      commands={commands}
      views={handbookViews(content, language)}
      query={query}
      onQuery={(next) => {
        setQuery(next);
        setOpened(undefined);
      }}
      opened={opened}
      onOpen={(command) => {
        onOpen(command);
        setOpened(command);
      }}
      onBack={() => {
        setOpened(undefined);
      }}
    />
  );
}

function renderPanel(
  language: MandatoryLanguage,
  props: { commands?: readonly string[]; onOpen?: (command: string) => void } = {},
) {
  return render(
    <TextsProvider texts={createTexts(content.uiCatalogs, language)}>
      <StatefulHandbookPanel language={language} {...props} />
    </TextsProvider>,
  );
}

function rows(): readonly HTMLElement[] {
  return within(screen.getByRole("list")).getAllByRole("button");
}

afterEach(() => {
  cleanup();
});

describe("HandbookPanel", () => {
  test.each(MANDATORY_LANGUAGES)(
    "shows the empty state before the player has learned a command in %s",
    (language) => {
      renderPanel(language, { commands: [] });
      expect(screen.getByText(EXPECTED[language].empty)).toBeDefined();
      expect(screen.queryByRole("searchbox")).toBeNull();
      expect(screen.queryByRole("list")).toBeNull();
    },
  );

  test.each(MANDATORY_LANGUAGES)(
    "lists the learned commands with their summaries below the search in %s",
    (language) => {
      renderPanel(language);
      const expected = EXPECTED[language];
      const search = screen.getByRole("searchbox", { name: expected.search });
      expect((search as HTMLInputElement).value).toBe("");
      expect(screen.getByRole("region", { name: expected.title })).toBeDefined();
      expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(expected.title);
      expect(screen.getByText(expected.count).getAttribute("aria-live")).toBe("polite");
      expect(rows().map((row) => row.textContent)).toEqual(expected.rows);
      expect(rows()[0]?.querySelector("code")?.textContent).toBe("pwd");
    },
  );

  test.each(MANDATORY_LANGUAGES)(
    "narrows the list to the matching commands and says when none match in %s",
    async (language) => {
      renderPanel(language);
      const expected = EXPECTED[language];
      const search = screen.getByRole("searchbox", { name: expected.search });
      await userEvent.type(search, expected.query);
      expect(rows().map((row) => row.textContent)).toEqual([expected.rows[3]]);
      expect(screen.getByText(expected.one)).toBeDefined();
      await userEvent.type(search, "xyz");
      expect(screen.queryByRole("list")).toBeNull();
      expect(screen.getByText(expected.noMatch)).toBeDefined();
      expect(screen.getByText(language === "en" ? "0 commands" : "0 Befehle")).toBeDefined();
      await userEvent.clear(search);
      expect(rows()).toHaveLength(4);
    },
  );

  test.each(MANDATORY_LANGUAGES)(
    "shows an opened entry with its summary, options and examples in %s",
    async (language) => {
      const onOpen = vi.fn<(command: string) => void>();
      renderPanel(language, { onOpen });
      const expected = EXPECTED[language];
      await userEvent.click(screen.getByRole("button", { name: expected.rows[3] }));
      expect(onOpen).toHaveBeenCalledExactlyOnceWith("cat");
      const entry = screen.getByRole("article", { name: "cat" });
      const heading = within(entry).getByRole("heading", { level: 2 });
      expect(heading.textContent).toBe("cat");
      expect(document.activeElement).toBe(heading);
      expect(entry.querySelector(".handbook-entry__summary")?.textContent).toBe(expected.summary);
      expect(entry.querySelector(".handbook-entry__text code")?.textContent).toBe("cat");
      const titles = within(entry).getAllByRole("heading", { level: 3 });
      expect(titles.map((title) => title.textContent)).toEqual([
        expected.options,
        expected.examples,
      ]);
      const [options, examples] = [...entry.querySelectorAll("dl")];
      expect(options?.getAttribute("aria-labelledby")).toBe(titles[0]?.id);
      expect([...(options?.children ?? [])].map((pair) => pair.textContent)).toEqual([
        expected.option,
      ]);
      expect([...(examples?.children ?? [])].map((pair) => pair.textContent)[1]).toBe(
        expected.example,
      );
      // The search stays above the entry.
      expect(screen.getByRole("searchbox", { name: expected.search })).toBeDefined();
      expect(screen.queryByRole("list")).toBeNull();
    },
  );

  test("leaves out the options of an entry that has none", async () => {
    renderPanel("en");
    await userEvent.click(screen.getByRole("button", { name: EXPECTED.en.rows[0] }));
    const entry = screen.getByRole("article", { name: "pwd" });
    expect(
      within(entry)
        .getAllByRole("heading", { level: 3 })
        .map((h) => h.textContent),
    ).toEqual(["Examples"]);
    expect(entry.querySelectorAll("dl")).toHaveLength(1);
  });

  test("goes back with the focus on the row of the entry", async () => {
    renderPanel("en");
    await userEvent.click(screen.getByRole("button", { name: EXPECTED.en.rows[1] }));
    await userEvent.click(screen.getByRole("button", { name: EXPECTED.en.back }));
    expect(screen.queryByRole("article")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: EXPECTED.en.rows[1] }));
  });

  test("typing in the search while an entry is open shows the list again", async () => {
    renderPanel("en");
    await userEvent.click(screen.getByRole("button", { name: EXPECTED.en.rows[2] }));
    const search = screen.getByRole("searchbox", { name: EXPECTED.en.search });
    await userEvent.type(search, "ca");
    expect(screen.queryByRole("article")).toBeNull();
    expect(rows().map((row) => row.querySelector("code")?.textContent)).toEqual(["cat"]);
    // The focus stays in the search field.
    expect(document.activeElement).toBe(search);
  });

  test("shows the list when the open entry is not among the learned commands", () => {
    render(
      <TextsProvider texts={createTexts(content.uiCatalogs, "en")}>
        <HandbookPanel
          commands={LEARNED}
          views={handbookViews(content, "en")}
          query=""
          onQuery={() => undefined}
          opened="rm"
          onOpen={() => undefined}
          onBack={() => undefined}
        />
      </TextsProvider>,
    );
    expect(screen.queryByRole("article")).toBeNull();
    expect(rows()).toHaveLength(4);
  });

  test("throws for a learned command without an entry", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(() =>
      render(
        <TextsProvider texts={createTexts(content.uiCatalogs, "en")}>
          <HandbookPanel
            commands={["frobnicate"]}
            views={handbookViews(content, "en")}
            query=""
            onQuery={() => undefined}
            opened={undefined}
            onOpen={() => undefined}
            onBack={() => undefined}
          />
        </TextsProvider>,
      ),
    ).toThrow('The handbook has no entry for "frobnicate".');
    vi.restoreAllMocks();
  });
});
