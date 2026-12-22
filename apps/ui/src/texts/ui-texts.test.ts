import {
  achievementTextKey,
  chapterTitleKey,
  CONTENT_TEXT_GROUPS,
  MANDATORY_LANGUAGES,
  messagePlaceholders,
  promotionTextKey,
  rankNameKey,
  type UiCatalogs,
} from "@penguin-ops/content";
import { COMMAND_NAMES } from "@penguin-ops/gameplay";
import { describe, expect, test } from "vitest";

import { loadTestContent } from "../content/test-content";
import { createTexts, helpTopicKey, UI_TEXT_PLACEHOLDERS, type UiTextKey } from "./ui-texts";

const { chapters, ranks, uiCatalogs } = loadTestContent();

/** The chapter titles and rank names are content, not texts of the UI's code (ADR 0099, 0118). */
const isContentText = (key: string) =>
  CONTENT_TEXT_GROUPS.some((group) => key.startsWith(`${group}.`));

const isChapterTitle = (key: string) => key.startsWith("chapters.");

/** Catalogs with the same English and German texts. */
function catalogs(texts: Readonly<Record<string, string>>): UiCatalogs {
  const catalog = new Map(Object.entries(texts));
  return { en: catalog, de: catalog, extra: new Map() };
}

describe("the UI catalogs", () => {
  test.each(MANDATORY_LANGUAGES)("%s holds exactly the texts the UI uses", (language) => {
    expect([...uiCatalogs[language].keys()].filter((key) => !isContentText(key)).sort()).toEqual(
      Object.keys(UI_TEXT_PLACEHOLDERS).sort(),
    );
  });

  test.each(MANDATORY_LANGUAGES)("%s uses exactly the values the UI passes", (language) => {
    const used = Object.fromEntries(
      [...uiCatalogs[language]]
        .filter(([key]) => !isContentText(key))
        .map(([key, source]) => [
          key,
          [...(messagePlaceholders(source, language)?.keys() ?? [])].sort(),
        ]),
    );
    const passed = Object.fromEntries(
      Object.entries(UI_TEXT_PLACEHOLDERS).map(([key, names]) => [key, [...names].sort()]),
    );
    expect(used).toEqual(passed);
  });

  test.each(MANDATORY_LANGUAGES)(
    "%s holds a title without placeholders for every chapter and nothing else",
    (language) => {
      const titles = [...uiCatalogs[language].keys()].filter(isChapterTitle);
      expect(titles).toEqual(chapters.map((chapter) => chapterTitleKey(chapter.id)));
      for (const key of titles) {
        expect(messagePlaceholders(uiCatalogs[language].get(key) ?? "", language)?.size).toBe(0);
      }
    },
  );
});

describe("helpTopicKey", () => {
  test("names a description for every command the game simulates and for nothing else", () => {
    // `:`, `.` and `[` cannot be keys of a catalog.
    const special: Readonly<Record<string, string>> = {
      ":": "colon",
      ".": "dot",
      "[": "bracket",
    };
    const expected = COMMAND_NAMES.map((name) => `help-topics.${special[name] ?? name}`);
    expect(COMMAND_NAMES.map(helpTopicKey)).toEqual(expected);
    const topics = Object.keys(UI_TEXT_PLACEHOLDERS).filter((key) =>
      key.startsWith("help-topics."),
    );
    expect(topics.sort()).toEqual(expected.sort());
  });

  test("names none for a command the game does not simulate", () => {
    expect(helpTopicKey("nano")).toBeUndefined();
    expect(helpTopicKey("")).toBeUndefined();
  });
});

describe("chapterTitle", () => {
  test.each(MANDATORY_LANGUAGES)(
    "gives every chapter's title as one paragraph in %s",
    (language) => {
      const texts = createTexts(uiCatalogs, language);
      for (const chapter of chapters) {
        expect(texts.chapterTitle(chapter.id).length).toBeGreaterThan(0);
      }
    },
  );

  test("formats the title in the chosen language", () => {
    expect(createTexts(uiCatalogs, "en").chapterTitle("tidying-up")).toEqual([
      { type: "text", text: "Tidying up" },
    ]);
    expect(createTexts(uiCatalogs, "de").chapterTitle("tidying-up")).toEqual([
      { type: "text", text: "Aufräumen" },
    ]);
  });

  test("throws for a chapter without a title", () => {
    expect(() => createTexts(uiCatalogs, "en").chapterTitle("missing")).toThrow(
      'The UI catalog "en" has no title of the chapter "missing".',
    );
  });

  test("throws for a title of more than one paragraph", () => {
    const texts = createTexts(catalogs({ "chapters.long": "One\n\nTwo" }), "en");
    expect(() => texts.chapterTitle("long")).toThrow(
      'The UI text "chapters.long" must be one paragraph.',
    );
  });
});

describe("rankName", () => {
  test.each(MANDATORY_LANGUAGES)(
    "holds a plain name for every rank and nothing else in %s",
    (language) => {
      const names = [...uiCatalogs[language].keys()].filter((key) => key.startsWith("ranks."));
      expect(names).toEqual(ranks.map((rank) => rankNameKey(rank)));
      const texts = createTexts(uiCatalogs, language);
      for (const rank of ranks) {
        expect(texts.rankName(rank).length).toBeGreaterThan(0);
        expect(
          messagePlaceholders(uiCatalogs[language].get(rankNameKey(rank)) ?? "", language)?.size,
        ).toBe(0);
      }
    },
  );

  test("gives the name in the chosen language as plain text", () => {
    expect(createTexts(uiCatalogs, "en").rankName("trainee")).toBe("Trainee");
    expect(createTexts(uiCatalogs, "de").rankName("trainee")).toBe("Azubi");
    expect(createTexts(catalogs({ "ranks.boss": "The **Boss**" }), "en").rankName("boss")).toBe(
      "The Boss",
    );
  });

  test("throws for a rank without a name or with a name of more than one paragraph", () => {
    expect(() => createTexts(uiCatalogs, "en").rankName("missing")).toThrow(
      'The UI catalog "en" has no name of the rank "missing".',
    );
    expect(() =>
      createTexts(catalogs({ "ranks.long": "One\n\nTwo" }), "en").rankName("long"),
    ).toThrow('The UI text "ranks.long" must be one paragraph.');
  });
});

describe("promotionText", () => {
  test.each(MANDATORY_LANGUAGES)(
    "holds a text for every promotion of a chapter and nothing else in %s",
    (language) => {
      const keys = [...uiCatalogs[language].keys()].filter((key) => key.startsWith("promotions."));
      const promoted = chapters.flatMap((chapter) =>
        chapter.promotion === undefined ? [] : [chapter.promotion],
      );
      expect(keys).toEqual(promoted.map((rank) => promotionTextKey(rank)));
      const texts = createTexts(uiCatalogs, language);
      for (const rank of promoted) {
        expect(texts.promotionText(rank).length).toBeGreaterThan(0);
      }
    },
  );

  test("throws for a rank without a promotion text", () => {
    expect(() => createTexts(uiCatalogs, "en").promotionText("intern")).toThrow(
      'The UI catalog "en" has no text of the promotion to "intern".',
    );
  });
});

describe("achievementText", () => {
  const { achievements } = loadTestContent();

  test.each(MANDATORY_LANGUAGES)(
    "holds a title and a description for every achievement and nothing else in %s",
    (language) => {
      const keys = [...uiCatalogs[language].keys()].filter((key) =>
        key.startsWith("achievements."),
      );
      expect(keys).toEqual(
        achievements.flatMap((achievement) => [
          achievementTextKey(achievement.id, "title"),
          achievementTextKey(achievement.id, "description"),
        ]),
      );
      const texts = createTexts(uiCatalogs, language);
      for (const achievement of achievements) {
        expect(texts.achievementText(achievement.id, "title").length).toBeGreaterThan(0);
        expect(texts.achievementText(achievement.id, "description").length).toBeGreaterThan(0);
      }
    },
  );

  test("gives the text in the chosen language with its markup", () => {
    expect(createTexts(uiCatalogs, "de").achievementText("not-a-pet", "title")).toEqual([
      { type: "text", text: "Kein Haustier" },
    ]);
    expect(createTexts(uiCatalogs, "en").achievementText("not-a-pet", "description")).toEqual([
      { type: "text", text: "Read a file with " },
      { type: "code", text: "cat" },
      { type: "text", text: "." },
    ]);
  });

  test("throws for an achievement without the text", () => {
    expect(() => createTexts(uiCatalogs, "en").achievementText("missing", "title")).toThrow(
      'The UI catalog "en" has no title of the achievement "missing".',
    );
  });
});

describe("createTexts", () => {
  test("formats texts in the chosen language", () => {
    const english = createTexts(uiCatalogs, "en");
    const german = createTexts(uiCatalogs, "de");
    expect(english.language).toBe("en");
    expect(english.plain("start.quit")).toBe("Quit");
    expect(german.language).toBe("de");
    expect(german.plain("start.quit")).toBe("Beenden");
  });

  test("keeps code values as code in rich texts and as text in plain texts", () => {
    const texts = createTexts(uiCatalogs, "en");
    expect(texts.rich("start.version", { version: { code: "1.2.3" } })).toEqual([
      {
        type: "paragraph",
        content: [
          { type: "text", text: "Version " },
          { type: "code", text: "1.2.3" },
        ],
      },
    ]);
    expect(texts.plain("start.version", { version: { code: "1.2.3" } })).toBe("Version 1.2.3");
  });

  test("gives bold and line breaks as plain text", () => {
    const texts = createTexts(catalogs({ "app.name": "**Penguin**`Ops`\nnow" }), "en");
    expect(texts.plain("app.name")).toBe("PenguinOps\nnow");
  });

  test("rejects a plain text of more than one paragraph", () => {
    const texts = createTexts(catalogs({ "app.name": "One\n\nTwo" }), "en");
    expect(() => texts.plain("app.name")).toThrow('The UI text "app.name" must be one paragraph.');
  });

  test("rejects a plain text that is a list", () => {
    const texts = createTexts(catalogs({ "app.name": "- one" }), "en");
    expect(() => texts.plain("app.name")).toThrow('The UI text "app.name" must be one paragraph.');
  });

  test("names a text that the catalog lacks", () => {
    const texts = createTexts(catalogs({}), "de");
    const key: UiTextKey = "start.menu";
    expect(() => texts.rich(key)).toThrow('The UI catalog "de" has no text "start.menu".');
  });
});

describe("playgroundText", () => {
  test("gives the playground's title and intro in the chosen language", () => {
    expect(createTexts(uiCatalogs, "en").playgroundText("title")).toEqual([
      { type: "paragraph", content: [{ type: "text", text: "Playground" }] },
    ]);
    expect(createTexts(uiCatalogs, "de").playgroundText("title")).toEqual([
      { type: "paragraph", content: [{ type: "text", text: "Spielwiese" }] },
    ]);
    const intro = createTexts(catalogs({ "playground.intro": "Try `ls`." }), "en").playgroundText(
      "intro",
    );
    expect(intro).toEqual([
      {
        type: "paragraph",
        content: [
          { type: "text", text: "Try " },
          { type: "code", text: "ls" },
          { type: "text", text: "." },
        ],
      },
    ]);
  });

  test("throws for a missing text", () => {
    expect(() => createTexts(catalogs({}), "de").playgroundText("intro")).toThrow(
      'The UI catalog "de" has no intro of the playground.',
    );
  });
});
