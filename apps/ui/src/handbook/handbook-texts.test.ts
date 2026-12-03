// Tests of the handbook's texts and search (ROADMAP M3.11c, ADR 0117) in both languages: every
// entry's summary as one line, its explanation, options and examples, and a search over the
// command names and summaries that ignores case and needs every word.
import { MANDATORY_LANGUAGES } from "@penguin-ops/content";
import { describe, expect, test } from "vitest";

import { loadBundledContent } from "../content/bundled-content";
import { type HandbookView, handbookViews, plainText, searchHandbook } from "./handbook-texts";

const content = loadBundledContent();

describe("handbookViews", () => {
  test.each(MANDATORY_LANGUAGES)(
    "gives every entry of the handbook in its order in %s",
    (language) => {
      const views = handbookViews(content, language);
      expect([...views.keys()]).toEqual([...content.handbook.entries.keys()]);
      for (const [command, view] of views) {
        const entry = content.handbook.entries.get(command);
        expect(view.options.map(({ option }) => option)).toEqual(entry?.options);
        expect(view.examples.map(({ line }) => line)).toEqual(entry?.examples);
        expect(plainText(view.summary)).not.toBe("");
      }
    },
  );

  test("gives the texts of ls in English and German", () => {
    const en = handbookViews(content, "en").get("ls");
    const de = handbookViews(content, "de").get("ls");
    expect(en === undefined ? "" : plainText(en.summary)).toBe(
      "Lists the contents of a directory.",
    );
    expect(de === undefined ? "" : plainText(de.summary)).toBe(
      "Listet den Inhalt eines Verzeichnisses auf.",
    );
    expect(en?.options.map(({ option }) => option)).toEqual(["-a", "-l"]);
    expect(en?.examples[1]?.line).toBe("ls -l ~/tickets");
  });

  test("throws if a summary is more than one paragraph", () => {
    const { en } = content.handbook.catalogs;
    const pwd = en.get("pwd");
    if (pwd === undefined) {
      throw new Error("The bundled handbook lacks pwd.");
    }
    const catalogs = {
      ...content.handbook.catalogs,
      en: new Map(en).set("pwd", { ...pwd, summary: "One.\n\nTwo." }),
    };
    expect(() =>
      handbookViews({ ...content, handbook: { ...content.handbook, catalogs } }, "en"),
    ).toThrow('The handbook summary of "pwd" must be one paragraph.');
  });
});

describe("plainText", () => {
  test("drops the markup of code, bold and line breaks", () => {
    expect(
      plainText([
        { type: "text", text: "Run " },
        { type: "code", text: "ls" },
        { type: "break" },
        { type: "bold", children: [{ type: "text", text: "now" }] },
      ]),
    ).toBe("Run ls now");
  });
});

describe("searchHandbook", () => {
  const commands = ["pwd", "ls", "cd", "cat"];
  const views: Record<string, ReadonlyMap<string, HandbookView>> = {
    en: handbookViews(content, "en"),
    de: handbookViews(content, "de"),
  };
  const search = (query: string, language = "en") =>
    searchHandbook(commands, views[language] ?? new Map(), query, language);

  test("matches everything with an empty or blank query", () => {
    expect(search("")).toEqual(commands);
    expect(search("   ")).toEqual(commands);
  });

  test("matches command names and summaries, ignoring case", () => {
    expect(search("CAT")).toEqual(["cat"]);
    expect(search("directory")).toEqual(["pwd", "ls", "cd"]);
    expect(search("verzeichnis", "de")).toEqual(["pwd", "ls", "cd"]);
    expect(search("datei", "de")).toEqual(["cat"]);
  });

  test("needs every word of the query", () => {
    expect(search("directory changes")).toEqual(["cd"]);
    expect(search("directory files")).toEqual([]);
  });

  test("finds nothing for a word in no name or summary, and skips commands without texts", () => {
    expect(search("printer")).toEqual([]);
    expect(searchHandbook(["frobnicate"], views["en"] ?? new Map(), "frob", "en")).toEqual([
      "frobnicate",
    ]);
  });
});
