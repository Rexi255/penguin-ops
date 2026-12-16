import { describe, expect, test } from "vitest";

import { type ContentFile, type ContentFiles, loadContent } from "./content-loader";
import { formatProblem } from "./content-problem";

/** Handbook files with an entry for each of `commands`, in English and German (ADR 0117). */
function handbookFiles(...commands: readonly string[]) {
  const entries = commands.map((command) => `  - { command: ${command}, examples: [${command}] }`);
  const texts = commands.map((command) => `${command}: { summary: S, text: T, examples: [E] }`);
  const catalog = `${texts.join("\n")}\n`;
  return {
    handbook: {
      file: "content/handbook/commands.yaml",
      text: `format: 1\ncommands:\n${entries.join("\n")}\n`,
    },
    handbookCatalogs: [
      { file: "content/handbook/en.yaml", text: catalog },
      { file: "content/handbook/de.yaml", text: catalog },
    ],
  };
}

const CHAPTERS = "content/chapters.yaml";

function yaml(...lines: string[]): string {
  return `${lines.join("\n")}\n`;
}

function levelPath(folder: string): string {
  return `content/levels/${folder}/level.yaml`;
}

/** A valid level file in `content/levels/<folder>/` with the given ID. */
function levelFile(folder: string, id: string = folder): ContentFile {
  return {
    file: levelPath(folder),
    text: yaml(
      "format: 1",
      `id: ${id}`,
      "kind: main",
      "teaches: [pwd]",
      "goal:",
      "  output_contains: /home",
      "solutions:",
      "  - [pwd]",
    ),
  };
}

/** A chapters file; each chapter is `[id, ...levelIds]`. */
function chaptersFile(...chapters: (readonly string[])[]): ContentFile {
  const lines = ["format: 1", "chapters:"];
  for (const [id = "", ...levels] of chapters) {
    lines.push(`  - id: ${id}`, `    levels: [${levels.join(", ")}]`);
  }
  return { file: CHAPTERS, text: yaml(...lines) };
}

/** A valid catalog of a mandatory language. */
const CATALOG_TEXT = yaml(
  "title: Title",
  "ticket: Ticket",
  "hints: [Tip, Concrete tip, Solution]",
  "explanation:",
  "  text: Explanation",
);

/** The progression file of the tests: the one rank `intern` (ADR 0118). */
const PROGRESSION: ContentFile = {
  file: "content/progression.yaml",
  text: yaml("format: 1", "ranks: [intern]"),
};

/** A valid playground file (ADR 0165). */
const PLAYGROUND = { file: "content/playground.yaml", text: "format: 1\n" };

/** The name of the rank `intern` in a UI catalog, at its end. */
const RANK_NAMES = [
  "ranks:",
  "  intern: Intern",
  "playground:",
  "  title: Playground",
  "  intro: Intro",
];

/** A valid UI catalog with a title for each chapter of `chapterIds` and the rank names. */
function uiText(chapterIds: readonly string[]): string {
  const titles = chapterIds.map((id) => `  ${id}: Chapter ${id}`);
  return yaml(
    "menu:",
    "  new-game: New game",
    ...(titles.length > 0 ? ["chapters:", ...titles] : []),
    ...RANK_NAMES,
  );
}

/** A valid UI catalog for content with the one chapter `a`. */
const UI_TEXT = uiText(["a"]);

/** Valid English and German UI catalogs with a title for every chapter of a chapters file. */
function uiCatalogsFor(chapters: ContentFile): ContentFile[] {
  const ids = [...chapters.text.matchAll(/- id: (\S+)/gu)].map((match) => match[1] ?? "");
  return [
    { file: "content/ui/en.yaml", text: uiText(ids) },
    { file: "content/ui/de.yaml", text: uiText(ids) },
  ];
}

/** Valid English and German catalogs for every level file in a level folder. */
function catalogsFor(levels: readonly ContentFile[]): ContentFile[] {
  const folders = new Set<string>();
  for (const { file } of levels) {
    if (/(?:^|\/)levels\/[^/]+\/level\.yaml$/u.test(file)) {
      folders.add(file.slice(0, -"level.yaml".length));
    }
  }
  return [...folders].flatMap((folder) => [
    { file: `${folder}en.yaml`, text: CATALOG_TEXT },
    { file: `${folder}de.yaml`, text: CATALOG_TEXT },
  ]);
}

const UI_CATALOGS: readonly ContentFile[] = [
  { file: "content/ui/en.yaml", text: UI_TEXT },
  { file: "content/ui/de.yaml", text: UI_TEXT },
];

/** The standard world that levels without `world` use. */
const OFFICE_WORLD: ContentFile = {
  file: "content/worlds/office.yaml",
  text: [
    "format: 1",
    "id: office",
    "hosts:",
    "  - name: desk",
    "    groups: [{ name: root, gid: 0 }]",
    "    users: [{ name: root, uid: 0 }]",
    "",
  ].join("\n"),
};

/** Content files; catalogs, worlds and the progression that are not given are valid ones. */
type Files = Pick<ContentFiles, "chapters" | "levels"> & Partial<ContentFiles>;

function load(files: Files) {
  return loadContent({
    ...handbookFiles("pwd", "cat"),
    levelCatalogs: catalogsFor(files.levels),
    uiCatalogs: uiCatalogsFor(files.chapters),
    worlds: [OFFICE_WORLD],
    progression: PROGRESSION,
    playground: PLAYGROUND,
    ...files,
  });
}

function problemsOf(files: Files): string[] {
  const result = load(files);
  expect(result.ok).toBe(false);
  return result.ok ? [] : result.problems.map(formatProblem);
}

describe("loadContent: valid content", () => {
  test("returns the chapters and the levels in the order of the chapters", () => {
    const result = load({
      chapters: chaptersFile(["first-day", "b-level", "a-level"], ["left-behind", "c-level"]),
      levels: [levelFile("c-level"), levelFile("a-level"), levelFile("b-level")],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.value.chapters).toEqual([
      { id: "first-day", levels: ["b-level", "a-level"] },
      { id: "left-behind", levels: ["c-level"] },
    ]);
    expect([...result.value.levels.keys()]).toEqual(["b-level", "a-level", "c-level"]);
    expect(result.value.levels.get("a-level")).toMatchObject({ id: "a-level", kind: "main" });
  });

  test("accepts level paths relative to any folder that holds the levels folder", () => {
    const result = load({
      chapters: { file: "chapters.yaml", text: chaptersFile(["a", "x", "y"]).text },
      levels: [
        { file: "levels/x/level.yaml", text: levelFile("x").text },
        { file: "resources/content/levels/y/level.yaml", text: levelFile("y").text },
      ],
    });
    expect(result.ok).toBe(true);
  });
});

describe("loadContent: problems of single files", () => {
  test("reports the problems of every file together, sorted by file", () => {
    expect(
      problemsOf({
        chapters: { file: CHAPTERS, text: yaml("format: 2", "chapters: [{ id: a, levels: [x] }]") },
        levels: [
          { file: levelPath("y"), text: yaml("format: 1", "id: y", "kind: boss") },
          { file: levelPath("x"), text: "id: [x\n" },
        ],
      }),
    ).toEqual([
      `${CHAPTERS}:1:1: format: the chapters format version must be 1`,
      expect.stringMatching(/^content\/levels\/x\/level\.yaml:\d+:\d+: /u),
      `${levelPath("y")}:1:1: solutions: the required field "solutions" is missing`,
      `${levelPath("y")}:1:1: teaches: the required field "teaches" is missing`,
      expect.stringContaining(`${levelPath("y")}:3:1: kind: Invalid option`),
    ]);
  });

  test("checks no chapters against the levels while the chapters file is broken", () => {
    expect(
      problemsOf({
        chapters: { file: CHAPTERS, text: "chapters: [\n" },
        levels: [levelFile("x")],
      }),
    ).toEqual([expect.stringMatching(/^content\/chapters\.yaml:\d+:\d+: /u)]);
  });
});

describe("loadContent: level files and folders", () => {
  test("a level ID that is not the folder name is reported at the ID", () => {
    expect(
      problemsOf({ chapters: chaptersFile(["a", "x"]), levels: [levelFile("x", "other")] }),
    ).toEqual([
      `${levelPath("x")}:2:1: id: the level ID "other" must be the name of its folder "x"`,
    ]);
  });

  test("a level file with another name or outside a levels folder", () => {
    const message =
      "a level file must be named level.yaml and lie in its own folder in the levels folder, " +
      "for example content/levels/first-steps/level.yaml";
    const { text } = levelFile("x");
    expect(
      problemsOf({
        chapters: chaptersFile(["a", "x"]),
        levels: [
          levelFile("x"),
          { file: "content/levels/x/levle.yaml", text },
          { file: "content/levels/level.yaml", text },
          { file: "content/worlds/x/level.yaml", text },
          { file: "content\\levels\\x\\level.yaml", text },
        ],
      }),
    ).toEqual([
      `content/levels/level.yaml:1:1: ${message}`,
      `content/levels/x/levle.yaml:1:1: ${message}`,
      `content/worlds/x/level.yaml:1:1: ${message}`,
      `content\\levels\\x\\level.yaml:1:1: ${message}`,
    ]);
  });

  test("a level folder given twice", () => {
    expect(
      problemsOf({ chapters: chaptersFile(["a", "x"]), levels: [levelFile("x"), levelFile("x")] }),
    ).toEqual([`${levelPath("x")}:1:1: the level folder "x" is given twice`]);
  });
});

describe("loadContent: chapters against levels", () => {
  test("a chapter lists a level that does not exist", () => {
    expect(
      problemsOf({ chapters: chaptersFile(["a", "x", "missing"]), levels: [levelFile("x")] }),
    ).toEqual([
      `${CHAPTERS}:4:17: chapters[0].levels[1]: there is no level "missing" (no file levels/missing/level.yaml)`,
    ]);
  });

  test("a level in no chapter is reported at its ID", () => {
    expect(
      problemsOf({ chapters: chaptersFile(["a", "x"]), levels: [levelFile("x"), levelFile("y")] }),
    ).toEqual([`${levelPath("y")}:2:1: id: the level is in no chapter of ${CHAPTERS}`]);
  });

  test("a level in two chapters or twice in one is reported at each repetition", () => {
    expect(
      problemsOf({
        chapters: chaptersFile(["a", "x", "y"], ["b", "y", "x", "x"]),
        levels: [levelFile("x"), levelFile("y")],
      }),
    ).toEqual([
      `${CHAPTERS}:6:14: chapters[1].levels[0]: the level "y" is already in chapter "a"`,
      `${CHAPTERS}:6:17: chapters[1].levels[1]: the level "x" is already in chapter "a"`,
      `${CHAPTERS}:6:20: chapters[1].levels[2]: the level "x" is already in chapter "a"`,
    ]);
  });

  test("a broken level still counts as existing; one in no chapter is reported at its start", () => {
    expect(
      problemsOf({
        chapters: chaptersFile(["a", "x"]),
        levels: [
          { file: levelPath("x"), text: "id: [x\n" },
          { file: levelPath("y"), text: "id: [y\n" },
        ],
      }),
    ).toEqual([
      expect.stringMatching(/^content\/levels\/x\/level\.yaml:\d+:\d+: /u),
      `${levelPath("y")}:1:1: the level is in no chapter of ${CHAPTERS}`,
      expect.stringMatching(/^content\/levels\/y\/level\.yaml:\d+:\d+: /u),
    ]);
  });

  test("a level that fails its schema in no chapter is reported at its ID", () => {
    const text = yaml("format: 1", "id: y", "kind: main");
    expect(
      problemsOf({
        chapters: chaptersFile(["a", "x"]),
        levels: [levelFile("x"), { file: levelPath("y"), text }],
      }),
    ).toContain(`${levelPath("y")}:2:1: id: the level is in no chapter of ${CHAPTERS}`);
  });
});

function catalogPath(folder: string, language: string): string {
  return `content/levels/${folder}/${language}.yaml`;
}

/** The English and German catalogs of a level, with the title set to `<language> <folder>`. */
function catalogFiles(folder: string, ...languages: string[]): ContentFile[] {
  return languages.map((language) => ({
    file: catalogPath(folder, language),
    text: CATALOG_TEXT.replace("title: Title", `title: ${language} ${folder}`),
  }));
}

describe("loadContent: catalogs", () => {
  test("returns the catalogs of every level in chapter order and the UI catalogs", () => {
    const result = load({
      chapters: chaptersFile(["a", "y", "x"]),
      levels: [levelFile("x"), levelFile("y")],
      levelCatalogs: [
        ...catalogFiles("x", "en", "de"),
        ...catalogFiles("y", "de", "en"),
        { file: catalogPath("y", "fr"), text: yaml("title: fr y") },
      ],
      uiCatalogs: [
        ...UI_CATALOGS,
        { file: "content/ui/pt-br.yaml", text: yaml("menu: { new-game: Novo jogo }") },
      ],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    const { levelCatalogs, uiCatalogs } = result.value;
    expect([...levelCatalogs.keys()]).toEqual(["y", "x"]);
    expect(levelCatalogs.get("x")?.en.title).toBe("en x");
    expect(levelCatalogs.get("x")?.de.title).toBe("de x");
    expect(levelCatalogs.get("x")?.extra).toEqual(new Map());
    expect(levelCatalogs.get("y")?.extra).toEqual(
      new Map([
        ["fr", { title: "fr y", extraGoals: new Map(), mails: new Map(), texts: new Map() }],
      ]),
    );
    const english = new Map([
      ["menu.new-game", "New game"],
      ["chapters.a", "Chapter a"],
      ["ranks.intern", "Intern"],
      ["playground.title", "Playground"],
      ["playground.intro", "Intro"],
    ]);
    expect(uiCatalogs.en).toEqual(english);
    expect(uiCatalogs.de).toEqual(english);
    expect(uiCatalogs.extra).toEqual(
      new Map([["pt-br", new Map([["menu.new-game", "Novo jogo"]])]]),
    );
  });

  test("a missing English or German level catalog is reported where it belongs", () => {
    expect(
      problemsOf({
        chapters: chaptersFile(["a", "x", "y"]),
        levels: [levelFile("x"), levelFile("y")],
        levelCatalogs: [...catalogFiles("x", "en"), ...catalogFiles("y", "fr")],
      }),
    ).toEqual([
      `${catalogPath("x", "de")}:1:1: the German catalog is missing: every level needs en.yaml and de.yaml`,
      `${catalogPath("y", "de")}:1:1: the German catalog is missing: every level needs en.yaml and de.yaml`,
      `${catalogPath("y", "en")}:1:1: the English catalog is missing: every level needs en.yaml and de.yaml`,
    ]);
  });

  test("a broken level still needs its catalogs, and its catalogs belong to it", () => {
    expect(
      problemsOf({
        chapters: chaptersFile(["a", "x"]),
        levels: [{ file: levelPath("x"), text: "id: [x\n" }],
        levelCatalogs: catalogFiles("x", "en"),
      }),
    ).toEqual([
      `${catalogPath("x", "de")}:1:1: the German catalog is missing: every level needs en.yaml and de.yaml`,
      expect.stringMatching(/^content\/levels\/x\/level\.yaml:\d+:\d+: /u),
    ]);
  });

  test("the problems of catalogs are reported, without a missing catalog for a broken one", () => {
    expect(
      problemsOf({
        chapters: chaptersFile(["a", "x"]),
        levels: [levelFile("x")],
        levelCatalogs: [
          { file: catalogPath("x", "en"), text: yaml("title: T") },
          { file: catalogPath("x", "de"), text: "title: [\n" },
          { file: catalogPath("x", "fr"), text: yaml("hints: [a]") },
        ],
      }),
    ).toEqual([
      expect.stringMatching(/^content\/levels\/x\/de\.yaml:\d+:\d+: /u),
      `${catalogPath("x", "en")}:1:1: explanation: the required field "explanation" is missing`,
      `${catalogPath("x", "en")}:1:1: hints: the required field "hints" is missing`,
      `${catalogPath("x", "en")}:1:1: ticket: the required field "ticket" is missing`,
      `${catalogPath("x", "fr")}:1:1: hints: a level has exactly three hints: a tip, a concrete tip and the solution`,
    ]);
  });

  test("a catalog without a level, outside a level folder or not named after a language", () => {
    const text = CATALOG_TEXT;
    const naming =
      "is not named after a language: a catalog is named after its language code, " +
      "for example de.yaml, en.yaml or pt-br.yaml";
    expect(
      problemsOf({
        chapters: chaptersFile(["a", "x"]),
        levels: [levelFile("x")],
        levelCatalogs: [
          ...catalogFiles("x", "en", "de"),
          { file: catalogPath("y", "en"), text },
          { file: "content/levels/en.yaml", text },
          { file: catalogPath("x", "notes"), text },
          { file: catalogPath("x", "DE"), text },
        ],
      }),
    ).toEqual([
      "content/levels/en.yaml:1:1: a level catalog must lie in the folder of its level, for example content/levels/first-steps/de.yaml",
      `${catalogPath("x", "DE")}:1:1: "DE.yaml" ${naming}`,
      `${catalogPath("x", "notes")}:1:1: "notes.yaml" ${naming}`,
      `${catalogPath("y", "en")}:1:1: there is no level "y" for this catalog (no file levels/y/level.yaml)`,
    ]);
  });

  test("a level catalog given twice", () => {
    expect(
      problemsOf({
        chapters: chaptersFile(["a", "x"]),
        levels: [levelFile("x")],
        levelCatalogs: [...catalogFiles("x", "en", "de", "fr", "en"), ...catalogFiles("x", "fr")],
      }),
    ).toEqual([
      `${catalogPath("x", "en")}:1:1: the en catalog of the level "x" is given twice`,
      `${catalogPath("x", "fr")}:1:1: the fr catalog of the level "x" is given twice`,
    ]);
  });
});

describe("loadContent: UI catalogs", () => {
  test("a missing English or German UI catalog is reported next to the chapters file", () => {
    expect(
      problemsOf({ chapters: chaptersFile(["a", "x"]), levels: [levelFile("x")], uiCatalogs: [] }),
    ).toEqual([
      "content/ui/de.yaml:1:1: the German UI catalog is missing: the game needs ui/en.yaml and ui/de.yaml",
      "content/ui/en.yaml:1:1: the English UI catalog is missing: the game needs ui/en.yaml and ui/de.yaml",
    ]);
    expect(
      problemsOf({
        chapters: { file: "chapters.yaml", text: chaptersFile(["a", "x"]).text },
        levels: [levelFile("x")],
        uiCatalogs: UI_CATALOGS.slice(0, 1),
      }),
    ).toEqual([
      "ui/de.yaml:1:1: the German UI catalog is missing: the game needs ui/en.yaml and ui/de.yaml",
    ]);
  });

  test("UI catalogs outside the ui folder, not named after a language, twice or broken", () => {
    expect(
      problemsOf({
        chapters: chaptersFile(["a", "x"]),
        levels: [levelFile("x")],
        uiCatalogs: [
          ...UI_CATALOGS,
          { file: "content/ui/menu/en.yaml", text: UI_TEXT },
          { file: "content/ui/menu.yaml", text: UI_TEXT },
          { file: "content/ui/de.yaml", text: UI_TEXT },
          { file: "content/ui/fr.yaml", text: yaml("menu: {}") },
        ],
      }),
    ).toEqual([
      "content/ui/de.yaml:1:1: the de UI catalog is given twice",
      "content/ui/fr.yaml:1:1: menu: a group of UI texts must not be empty",
      'content/ui/menu.yaml:1:1: "menu.yaml" is not named after a language: a catalog is named after its language code, for example de.yaml, en.yaml or pt-br.yaml',
      "content/ui/menu/en.yaml:1:1: a UI catalog must lie in the ui folder, for example content/ui/de.yaml",
    ]);
  });

  test("a broken mandatory UI catalog is reported, not as missing", () => {
    expect(
      problemsOf({
        chapters: chaptersFile(["a", "x"]),
        levels: [levelFile("x")],
        uiCatalogs: [...UI_CATALOGS.slice(0, 1), { file: "content/ui/de.yaml", text: "- a\n" }],
      }),
    ).toEqual(["content/ui/de.yaml:1:1: UI texts are a map of keys and texts or groups of texts"]);
  });
});

describe("loadContent: chapter titles", () => {
  test("a chapter without a title in the English UI catalog is reported at its ID", () => {
    expect(
      problemsOf({
        chapters: chaptersFile(["a", "x"], ["b", "y"]),
        levels: [levelFile("x"), levelFile("y")],
        uiCatalogs: UI_CATALOGS,
      }),
    ).toEqual([
      `${CHAPTERS}:5:5: chapters[1].id: the chapter "b" has no title: the UI catalog ui/en.yaml needs "chapters.b"`,
    ]);
  });

  test("a title that only German lacks is reported as a missing German UI text", () => {
    expect(
      problemsOf({
        chapters: chaptersFile(["a", "x"], ["b", "y"]),
        levels: [levelFile("x"), levelFile("y")],
        uiCatalogs: [
          { file: "content/ui/en.yaml", text: uiText(["a", "b"]) },
          { file: "content/ui/de.yaml", text: uiText(["a"]) },
        ],
      }),
    ).toEqual(['content/ui/de.yaml:1:1: the UI text "chapters.b" is missing: English has it']);
  });

  test("a title of a chapter that does not exist is reported at the title", () => {
    expect(
      problemsOf({
        chapters: chaptersFile(["a", "x"]),
        levels: [levelFile("x")],
        uiCatalogs: [
          { file: "content/ui/en.yaml", text: uiText(["a", "gone"]) },
          { file: "content/ui/de.yaml", text: uiText(["a", "gone"]) },
        ],
      }),
    ).toEqual([`content/ui/en.yaml:5:3: chapters.gone: there is no chapter "gone" in ${CHAPTERS}`]);
  });

  test("a chapter title that is a group of texts is reported once", () => {
    const text = yaml(
      "menu:",
      "  new-game: New game",
      "chapters:",
      "  a:",
      "    title: Chapter a",
      "    intro: Intro",
      ...RANK_NAMES,
    );
    expect(
      problemsOf({
        chapters: chaptersFile(["a", "x"]),
        levels: [levelFile("x")],
        uiCatalogs: [
          { file: "content/ui/en.yaml", text },
          { file: "content/ui/de.yaml", text },
        ],
      }),
    ).toEqual([
      `${CHAPTERS}:3:5: chapters[0].id: the chapter "a" has no title: the UI catalog ui/en.yaml needs "chapters.a"`,
      "content/ui/en.yaml:4:3: chapters.a: a chapter title is a text, not a group of texts",
    ]);
  });

  test("texts outside the chapters group are no chapter titles", () => {
    const text = yaml(
      "menu:",
      "  chapters: Chapters",
      "chapters:",
      "  a: Chapter a",
      ...RANK_NAMES,
    );
    const result = load({
      chapters: chaptersFile(["a", "x"]),
      levels: [levelFile("x")],
      uiCatalogs: [
        { file: "content/ui/en.yaml", text },
        { file: "content/ui/de.yaml", text },
      ],
    });
    expect(result.ok).toBe(true);
  });
});

describe("loadContent: texts of the catalogs", () => {
  /** A level `x` with a prose file `handover` and a tip `tip-wrong`. */
  const LEVEL_WITH_TEXTS: ContentFile = {
    file: levelPath("x"),
    text: yaml(
      "format: 1",
      "id: x",
      "kind: main",
      "teaches: [cat]",
      "start:",
      "  files:",
      '    "~/handover.txt": { text: handover }',
      "goal:",
      "  output_contains: printer",
      "tips:",
      "  - when: { output_contains: ground }",
      "    say: tip-wrong",
      "solutions:",
      "  - [cat ~/handover.txt]",
    ),
  };

  function catalogProblems(language: string, text: string, level = LEVEL_WITH_TEXTS): string[] {
    const file = `content/levels/x/${language}.yaml`;
    const levelCatalogs = ["en", "de"]
      .map((other) => ({
        file: `content/levels/x/${other}.yaml`,
        text: yaml(CATALOG_TEXT, "handover: x", "tip-wrong: x"),
      }))
      .filter((catalog) => catalog.file !== file);
    return problemsOf({
      chapters: chaptersFile(["a", "x"]),
      levels: [level],
      levelCatalogs: [...levelCatalogs, { file, text }],
    });
  }

  test("valid messages, literal commands and a prose file with braces", () => {
    const result = load({
      chapters: chaptersFile(["a", "x"]),
      levels: [LEVEL_WITH_TEXTS],
      levelCatalogs: ["en", "de"].map((language) => ({
        file: `content/levels/x/${language}.yaml`,
        text: yaml(
          "title: It's the printer",
          "ticket: |",
          "  Run `awk '{print $1}' file`.",
          "  Then it's **done**.",
          "hints: [Tip, Concrete tip, '`cat {a,b}`']",
          "explanation:",
          "  text: Explanation",
          "  options:",
          '    - ["echo {a,b}", "Brace expansion: `{a,b}`"]',
          '  example: "find . -exec cat {} +"',
          "handover: |",
          "  Settings: { user: mehmet }",
          "tip-wrong: That's the wrong one.",
        ),
      })),
    });
    expect(result.ok).toBe(true);
  });

  test("ICU problems are reported at their place in a literal block", () => {
    expect(
      catalogProblems(
        "en",
        yaml(CATALOG_TEXT, "handover: x", "tip-wrong: |", "  Line one", "  Line {two"),
      ),
    ).toEqual([
      'content/levels/x/en.yaml:10:8: ["tip-wrong"]: a placeholder is not closed: "}" is missing',
    ]);
  });

  test("ICU problems in plain and quoted texts on one line", () => {
    expect(
      catalogProblems(
        "en",
        yaml(
          "title: The {title",
          "ticket: 'It''s {x'",
          'hints: [Tip, "a {", "\\u0041 {"]',
          "explanation:",
          "  text: Explanation",
          "  options:",
          '    - [ls, "List {"]',
          "extra_goals:",
          "  fast: Be {fast",
          "handover: x",
          "tip-wrong: x",
        ),
      ),
    ).toEqual([
      'content/levels/x/en.yaml:1:12: title: a placeholder is not closed: "}" is missing',
      // An escaped apostrophe: the text's start.
      'content/levels/x/en.yaml:2:9: ticket: a placeholder is not closed: "}" is missing',
      'content/levels/x/en.yaml:3:17: hints[1]: a placeholder is not closed: "}" is missing',
      // An escape sequence: the text's start.
      'content/levels/x/en.yaml:3:21: hints[2]: a placeholder is not closed: "}" is missing',
      'content/levels/x/en.yaml:7:18: explanation.options[0][1]: a placeholder is not closed: "}" is missing',
      'content/levels/x/en.yaml:9:12: extra_goals.fast: a placeholder is not closed: "}" is missing',
    ]);
  });

  test("ICU problems in the texts of a mail", () => {
    expect(
      catalogProblems(
        "en",
        yaml(
          CATALOG_TEXT,
          "handover: x",
          "tip-wrong: x",
          "mails:",
          "  welcome:",
          "    from: The {boss",
          "    subject: Hi",
          "    body: |",
          "      Welcome {",
        ),
      ),
    ).toEqual([
      'content/levels/x/en.yaml:11:15: mails.welcome.from: a placeholder is not closed: "}" is missing',
      'content/levels/x/en.yaml:14:15: mails.welcome.body: a placeholder is not closed: "}" is missing',
    ]);
  });

  test("a literal block with an indentation indicator is located at its start", () => {
    expect(
      catalogProblems("en", yaml(CATALOG_TEXT, "handover: x", "tip-wrong: |2", "   Line {two")),
    ).toEqual([
      'content/levels/x/en.yaml:8:12: ["tip-wrong"]: a placeholder is not closed: "}" is missing',
    ]);
  });

  test("a literal block keeps empty lines and deeper indentation", () => {
    expect(
      catalogProblems(
        "en",
        yaml(CATALOG_TEXT, "handover: x", "tip-wrong: |", "", "  Line one", "    - `ls"),
      ),
    ).toEqual([
      'content/levels/x/en.yaml:11:7: ["tip-wrong"]: a code span is not closed: the closing ` is missing on this line',
    ]);
  });

  test("a folded block is located at its start", () => {
    expect(
      catalogProblems(
        "en",
        yaml(CATALOG_TEXT, "handover: x", "tip-wrong: >", "  Line one", "  Line {two"),
      ),
    ).toEqual([
      'content/levels/x/en.yaml:8:12: ["tip-wrong"]: a placeholder is not closed: "}" is missing',
    ]);
  });

  test("markup problems are reported at their place; prose files are not markup", () => {
    expect(
      catalogProblems(
        "en",
        yaml(
          "title: Title",
          "ticket: |",
          "  Find the **IP address",
          "  Check:",
          "  - ",
          "hints: [Tip, Concrete tip, Solution]",
          "explanation:",
          "  text: Explanation",
          "handover: |",
          "  **unclosed and `unclosed",
          "  - ",
          "tip-wrong: x",
        ),
      ),
    ).toEqual([
      "content/levels/x/en.yaml:3:12: ticket: bold is not closed: the closing ** is missing on its line",
      "content/levels/x/en.yaml:5:3: ticket: a list item must not be empty",
    ]);
  });

  test("level texts have no placeholders", () => {
    expect(
      catalogProblems("de", yaml(CATALOG_TEXT, "handover: x", "tip-wrong: Hallo {name}")),
    ).toEqual([
      'content/levels/x/de.yaml:8:18: ["tip-wrong"]: level texts have no placeholders, because the game passes no values to them: {name}',
    ]);
  });

  test("free texts are not checked while the level is broken", () => {
    const broken: ContentFile = { file: levelPath("x"), text: yaml("format: 1", "id: x") };
    const problems = catalogProblems(
      "en",
      yaml(CATALOG_TEXT, "handover: '{'", "ticket2: '{'"),
      broken,
    );
    expect(problems.filter((problem) => problem.includes("en.yaml"))).toEqual([]);
  });

  test("further languages are checked with their own plural rules", () => {
    expect(
      catalogProblems(
        "fr",
        yaml("title: '`{x}` {n, plural, one {#} other {#}}'", "tip-wrong: '`ls` {'"),
      ),
    ).toEqual([
      "content/levels/x/fr.yaml:1:15: title: level texts have no placeholders, because the game passes no values to them: {n}",
      'content/levels/x/fr.yaml:2:18: ["tip-wrong"]: a placeholder is not closed: "}" is missing',
    ]);
  });

  test("a language code that Intl does not know", () => {
    expect(catalogProblems("xx", yaml("title: Title"))).toEqual([
      'content/levels/x/xx.yaml:1:1: "xx" is not a language that the game can format texts in (plurals and numbers): use an ISO 639 language code',
    ]);
  });

  test("UI texts may have placeholders and are located by their dotted key", () => {
    const uiText = (language: string, count: string): ContentFile => ({
      file: `content/ui/${language}.yaml`,
      text: yaml("status:", "  solved: |", `    {count, plural, ${count} other {# solved}}`),
    });
    expect(
      problemsOf({
        chapters: chaptersFile(["a", "x"]),
        levels: [levelFile("x")],
        uiCatalogs: [uiText("en", "one {# solved}"), uiText("de", "few {# gelöst}")],
      }),
    ).toEqual([
      'content/ui/de.yaml:3:21: status.solved: the plural option "few" does not exist in "de", which has one, other and exact numbers like =0',
    ]);
  });
});

describe("loadContent: ranks and promotions", () => {
  /** A progression file with the ranks `ranks`. */
  function progressionFile(...ranks: string[]): ContentFile {
    return { file: PROGRESSION.file, text: yaml("format: 1", `ranks: [${ranks.join(", ")}]`) };
  }

  /**
   * UI catalogs with the chapter titles of `chapterIds`, the names of `ranks` and the texts of
   * the promotions to `promoted`.
   */
  function ranksUi(
    chapterIds: readonly string[],
    ranks: readonly string[],
    promoted: readonly string[] = [],
  ): ContentFile[] {
    const text = yaml(
      "menu:",
      "  new-game: New game",
      "chapters:",
      ...chapterIds.map((id) => `  ${id}: Chapter ${id}`),
      "ranks:",
      ...ranks.map((rank) => `  ${rank}: Rank ${rank}`),
      ...(promoted.length > 0 ? ["promotions:"] : []),
      ...promoted.map((rank) => `  ${rank}: Promoted to ${rank}`),
      "playground:",
      "  title: Playground",
      "  intro: Intro",
    );
    return [
      { file: "content/ui/en.yaml", text },
      { file: "content/ui/de.yaml", text },
    ];
  }

  /** A chapters file whose chapters `[id, level, promotion?]` hold one level each. */
  function promotingChapters(...chapters: (readonly [string, string, string?])[]): ContentFile {
    const lines = ["format: 1", "chapters:"];
    for (const [id, level, promotion] of chapters) {
      lines.push(`  - id: ${id}`, `    levels: [${level}]`);
      if (promotion !== undefined) {
        lines.push(`    promotion: ${promotion}`);
      }
    }
    return { file: CHAPTERS, text: yaml(...lines) };
  }

  const RANKS = ["intern", "trainee", "admin"];

  test("returns the ranks in order and the chapters with their promotions", () => {
    const result = load({
      chapters: promotingChapters(["a", "x", "trainee"], ["b", "y"], ["c", "z", "admin"]),
      levels: [levelFile("x"), levelFile("y"), levelFile("z")],
      progression: progressionFile(...RANKS),
      uiCatalogs: ranksUi(["a", "b", "c"], RANKS, ["trainee", "admin"]),
    });
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.value.ranks).toEqual(RANKS);
    expect(result.value.chapters).toEqual([
      { id: "a", levels: ["x"], promotion: "trainee" },
      { id: "b", levels: ["y"] },
      { id: "c", levels: ["z"], promotion: "admin" },
    ]);
  });

  test("a broken progression file is reported, and the content not returned", () => {
    expect(
      problemsOf({
        chapters: chaptersFile(["a", "x"]),
        levels: [levelFile("x")],
        progression: { file: PROGRESSION.file, text: yaml("format: 2", "ranks: [a, a, Boss]") },
      }),
    ).toEqual([
      "content/progression.yaml:1:1: format: the progression format version must be 1",
      'content/progression.yaml:2:12: ranks[1]: the rank ID "a" is repeated',
      "content/progression.yaml:2:15: ranks[2]: a rank ID must be kebab-case: lowercase letters and digits, separated by single hyphens",
    ]);
    expect(
      problemsOf({
        chapters: chaptersFile(["a", "x"]),
        levels: [levelFile("x")],
        progression: { file: PROGRESSION.file, text: yaml("format: 1", "ranks: []") },
      }),
    ).toEqual(["content/progression.yaml:2:1: ranks: the game needs at least one rank"]);
  });

  test("a promotion to an unknown rank or to the first rank is reported at the promotion", () => {
    expect(
      problemsOf({
        chapters: promotingChapters(["a", "x", "boss"], ["b", "y", "intern"]),
        levels: [levelFile("x"), levelFile("y")],
        progression: progressionFile(...RANKS),
        uiCatalogs: ranksUi(["a", "b"], RANKS, ["boss", "intern"]),
      }),
    ).toEqual([
      `${CHAPTERS}:5:5: chapters[0].promotion: there is no rank "boss" in content/progression.yaml`,
      `${CHAPTERS}:8:5: chapters[1].promotion: a chapter cannot promote to the first rank "intern": every game starts there`,
    ]);
  });

  test("a promotion must be higher than the promotions of the chapters before it", () => {
    expect(
      problemsOf({
        chapters: promotingChapters(
          ["a", "w", "admin"],
          ["b", "x", "trainee"],
          ["c", "y", "admin"],
          ["d", "z"],
        ),
        levels: [levelFile("w"), levelFile("x"), levelFile("y"), levelFile("z")],
        progression: progressionFile(...RANKS),
        uiCatalogs: ranksUi(["a", "b", "c", "d"], RANKS, ["admin", "trainee"]),
      }),
    ).toEqual([
      `${CHAPTERS}:8:5: chapters[1].promotion: the rank "trainee" must be higher than the rank "admin" that the earlier chapter "a" promotes to`,
      `${CHAPTERS}:11:5: chapters[2].promotion: the rank "admin" must be higher than the rank "admin" that the earlier chapter "a" promotes to`,
    ]);
  });

  test("a promotion without its text, and a text of no promotion, are reported", () => {
    expect(
      problemsOf({
        chapters: promotingChapters(["a", "x", "trainee"], ["b", "y", "admin"]),
        levels: [levelFile("x"), levelFile("y")],
        progression: progressionFile(...RANKS),
        uiCatalogs: ranksUi(["a", "b"], RANKS, ["trainee", "intern"]),
      }),
    ).toEqual([
      `${CHAPTERS}:8:5: chapters[1].promotion: the promotion to the rank "admin" has no promotion text: the UI catalog ui/en.yaml needs "promotions.admin"`,
      `content/ui/en.yaml:12:3: promotions.intern: there is no promotion to the rank "intern" in ${CHAPTERS}`,
    ]);
  });

  test("a rank without a name in the English UI catalog is reported at the rank", () => {
    expect(
      problemsOf({
        chapters: chaptersFile(["a", "x"]),
        levels: [levelFile("x")],
        progression: progressionFile(...RANKS),
        uiCatalogs: ranksUi(["a"], ["intern", "admin"]),
      }),
    ).toEqual([
      'content/progression.yaml:2:17: ranks[1]: the rank "trainee" has no name: the UI catalog ui/en.yaml needs "ranks.trainee"',
    ]);
  });

  test("a name of a rank that does not exist, or a name that is a group, is reported", () => {
    const text = yaml(
      "chapters:",
      "  a: Chapter a",
      "ranks:",
      "  intern: Intern",
      "  boss: Boss",
      "  trainee:",
      "    name: Trainee",
      "playground:",
      "  title: Playground",
      "  intro: Intro",
    );
    expect(
      problemsOf({
        chapters: chaptersFile(["a", "x"]),
        levels: [levelFile("x")],
        progression: progressionFile("intern", "trainee"),
        uiCatalogs: [
          { file: "content/ui/en.yaml", text },
          { file: "content/ui/de.yaml", text },
        ],
      }),
    ).toEqual([
      'content/progression.yaml:2:17: ranks[1]: the rank "trainee" has no name: the UI catalog ui/en.yaml needs "ranks.trainee"',
      'content/ui/en.yaml:5:3: ranks.boss: there is no rank "boss" in content/progression.yaml',
      "content/ui/en.yaml:6:3: ranks.trainee: a rank name is a text, not a group of texts",
    ]);
  });
});

describe("loadContent: achievements", () => {
  /** A progression file with the rank `intern` and the achievement lines `lines`. */
  function progressionWith(...lines: string[]): ContentFile {
    return {
      file: PROGRESSION.file,
      text: yaml("format: 1", "ranks: [intern]", "achievements:", ...lines),
    };
  }

  /** UI catalogs for the chapter `a` with the achievement text lines `lines`. */
  function achievementsUi(...lines: string[]): ContentFile[] {
    const text = yaml(
      "chapters:",
      "  a: Chapter a",
      ...RANK_NAMES,
      ...(lines.length > 0 ? ["achievements:", ...lines] : []),
    );
    return [
      { file: "content/ui/en.yaml", text },
      { file: "content/ui/de.yaml", text },
    ];
  }

  const TEXTS = (id: string) => [
    `  ${id}:`,
    `    title: ${id} title`,
    `    description: ${id} text`,
  ];

  test("returns the achievements with their conditions in order", () => {
    const result = load({
      chapters: chaptersFile(["a", "x"]),
      levels: [levelFile("x")],
      progression: progressionWith(
        "  - { id: one, when: { tickets_solved: 1 } }",
        "  - { id: two, when: { extra_goals_reached: 2 } }",
        "  - { id: three, when: { chapters_completed: 3 } }",
        "  - { id: four, when: { xp: 400 } }",
        "  - { id: five, when: { command_used: cat } }",
      ),
      uiCatalogs: achievementsUi(
        ...["one", "two", "three", "four", "five"].flatMap((id) => TEXTS(id)),
      ),
    });
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.value.achievements).toEqual([
      { id: "one", when: { kind: "tickets_solved", count: 1 } },
      { id: "two", when: { kind: "extra_goals_reached", count: 2 } },
      { id: "three", when: { kind: "chapters_completed", count: 3 } },
      { id: "four", when: { kind: "xp", xp: 400 } },
      { id: "five", when: { kind: "command_used", command: "cat" } },
    ]);
  });

  test("a progression file without achievements has none", () => {
    const result = load({ chapters: chaptersFile(["a", "x"]), levels: [levelFile("x")] });
    expect(result.ok && result.value.achievements).toEqual([]);
  });

  test("reports conditions that are missing, doubled, unknown or not a positive number", () => {
    expect(
      problemsOf({
        chapters: chaptersFile(["a", "x"]),
        levels: [levelFile("x")],
        progression: progressionWith(
          "  - { id: none, when: {} }",
          "  - { id: both, when: { xp: 1, tickets_solved: 1 } }",
          "  - { id: odd, when: { ran: ls } }",
          "  - { id: zero, when: { xp: 0 } }",
          "  - { id: half, when: { tickets_solved: 1.5 } }",
          "  - { id: path, when: { command_used: /bin/ls } }",
        ),
      }),
    ).toEqual([
      "content/progression.yaml:4:17: achievements[0].when: an achievement needs one condition: tickets_solved, extra_goals_reached, chapters_completed, xp, command_used",
      "content/progression.yaml:5:17: achievements[1].when: an achievement has exactly one condition, not tickets_solved and xp",
      'content/progression.yaml:6:24: achievements[2].when.ran: unknown condition "ran"; the conditions are tickets_solved, extra_goals_reached, chapters_completed, xp, command_used',
      "content/progression.yaml:7:25: achievements[3].when.xp: the number must be at least 1",
      "content/progression.yaml:8:25: achievements[4].when.tickets_solved: the number must be a whole number",
      "content/progression.yaml:9:25: achievements[5].when.command_used: not a valid command name",
    ]);
    expect(
      problemsOf({
        chapters: chaptersFile(["a", "x"]),
        levels: [levelFile("x")],
        progression: progressionWith(
          "  - { id: twice, when: { xp: 1 } }",
          "  - { id: twice, when: { xp: 2 } }",
        ),
      }),
    ).toEqual([
      'content/progression.yaml:5:7: achievements[1].id: the achievement ID "twice" is repeated',
    ]);
  });

  test("a command_used condition needs a handbook entry of its command", () => {
    expect(
      problemsOf({
        chapters: chaptersFile(["a", "x"]),
        levels: [levelFile("x")],
        progression: progressionWith("  - { id: hunt, when: { command_used: grep } }"),
        uiCatalogs: achievementsUi(...TEXTS("hunt")),
      }),
    ).toEqual([
      'content/progression.yaml:4:25: achievements[0].when.command_used: the handbook has no entry for the command "grep" (add it to content/handbook/commands.yaml)',
    ]);
  });

  test("an achievement without a title or a description is reported at its ID", () => {
    expect(
      problemsOf({
        chapters: chaptersFile(["a", "x"]),
        levels: [levelFile("x")],
        progression: progressionWith(
          "  - { id: one, when: { xp: 1 } }",
          "  - { id: two, when: { xp: 2 } }",
        ),
        uiCatalogs: achievementsUi("  one:", "    title: One"),
      }),
    ).toEqual([
      'content/progression.yaml:4:7: achievements[0].id: the achievement "one" has no description: the UI catalog ui/en.yaml needs "achievements.one.description"',
      'content/progression.yaml:5:7: achievements[1].id: the achievement "two" has no description: the UI catalog ui/en.yaml needs "achievements.two.description"',
      'content/progression.yaml:5:7: achievements[1].id: the achievement "two" has no title: the UI catalog ui/en.yaml needs "achievements.two.title"',
    ]);
  });

  test("texts of unknown achievements, a single text, unknown texts and groups are reported once", () => {
    expect(
      problemsOf({
        chapters: chaptersFile(["a", "x"]),
        levels: [levelFile("x")],
        progression: progressionWith(
          "  - { id: one, when: { xp: 1 } }",
          "  - { id: two, when: { xp: 2 } }",
          "  - { id: three, when: { xp: 3 } }",
        ),
        uiCatalogs: achievementsUi(
          ...TEXTS("one"),
          "    hint: Hint",
          "    note: Note",
          "  two: Two",
          ...TEXTS("three").slice(0, 2),
          "    description:",
          "      short: S",
          "      long: L",
          ...TEXTS("gone"),
        ),
      }),
    ).toEqual([
      'content/progression.yaml:5:7: achievements[1].id: the achievement "two" has no description: the UI catalog ui/en.yaml needs "achievements.two.description"',
      'content/progression.yaml:5:7: achievements[1].id: the achievement "two" has no title: the UI catalog ui/en.yaml needs "achievements.two.title"',
      'content/progression.yaml:6:7: achievements[2].id: the achievement "three" has no description: the UI catalog ui/en.yaml needs "achievements.three.description"',
      "content/ui/en.yaml:12:5: achievements.one.hint: an achievement's texts are only title and description",
      "content/ui/en.yaml:13:5: achievements.one.note: an achievement's texts are only title and description",
      "content/ui/en.yaml:14:3: achievements.two: an achievement's texts are a group of the texts title and description, not one text",
      "content/ui/en.yaml:17:5: achievements.three.description: the description of the achievement is a text, not a group of texts",
      'content/ui/en.yaml:20:3: achievements.gone: there is no achievement "gone" in content/progression.yaml',
    ]);
  });
});

describe("loadContent: worlds", () => {
  /** A world file at `file` with the ID `id` and one host per name. */
  function worldFile(file: string, id: string, ...hosts: string[]): ContentFile {
    const lines = ["format: 1", `id: ${id}`, "hosts:"];
    for (const host of hosts) {
      lines.push(
        `  - name: ${host}`,
        "    groups: [{ name: root, gid: 0 }, { name: staff, gid: 50 }]",
        "    users: [{ name: root, uid: 0 }]",
      );
    }
    return { file, text: yaml(...lines) };
  }

  /** A level `x` with these extra lines in its level.yaml. */
  function levelWith(...lines: string[]): ContentFile {
    return {
      file: levelPath("x"),
      text: yaml(
        "format: 1",
        "id: x",
        "kind: main",
        "teaches: [pwd]",
        ...lines,
        "goal: { output_contains: /home }",
        "solutions: [[pwd]]",
      ),
    };
  }

  const CHAPTER_X = chaptersFile(["a", "x"]);

  test("returns the worlds by their IDs", () => {
    const result = load({
      chapters: CHAPTER_X,
      levels: [levelWith("world: lab")],
      worlds: [OFFICE_WORLD, worldFile("content/worlds/lab.yaml", "lab", "bench", "rack")],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect([...result.value.worlds.keys()]).toEqual(["office", "lab"]);
    expect(result.value.worlds.get("lab")?.hosts.map((host) => host.name)).toEqual([
      "bench",
      "rack",
    ]);
  });

  test("a world file lies in the worlds folder, is named after its ID and is given once", () => {
    expect(
      problemsOf({
        chapters: CHAPTER_X,
        levels: [levelWith()],
        worlds: [
          OFFICE_WORLD,
          worldFile("content/office.yaml", "office", "desk"),
          worldFile("content/worlds/office.yaml", "office", "desk"),
          worldFile("content/worlds/lab.yaml", "labs", "desk"),
        ],
      }),
    ).toEqual([
      "content/office.yaml:1:1: a world file must lie in the worlds folder, for example content/worlds/office.yaml",
      'content/worlds/lab.yaml:2:1: id: the world ID "labs" must be the name of its file "lab.yaml"',
      'content/worlds/office.yaml:1:1: the world file "office.yaml" is given twice',
    ]);
  });

  test("the standard world office must exist for a level without a world", () => {
    expect(problemsOf({ chapters: CHAPTER_X, levels: [levelWith()], worlds: [] })).toEqual([
      `${levelPath("x")}:2:1: id: the level uses the standard world "office", which does not exist (no file content/worlds/office.yaml)`,
      'content/playground.yaml:1:1: format: the playground uses the standard world "office", which does not exist (no file content/worlds/office.yaml)',
    ]);
  });

  test("the world that a level names must exist", () => {
    expect(problemsOf({ chapters: CHAPTER_X, levels: [levelWith("world: lab")] })).toEqual([
      `${levelPath("x")}:5:1: world: there is no world "lab" (no file content/worlds/lab.yaml)`,
    ]);
  });

  test("the start host must be a host of the world", () => {
    expect(
      problemsOf({
        chapters: CHAPTER_X,
        levels: [levelWith("start:", "  host: server")],
      }),
    ).toEqual([`${levelPath("x")}:6:3: start.host: the world "office" has no host "server"`]);
  });

  test("owners and groups of start files must exist on the start host", () => {
    expect(
      problemsOf({
        chapters: CHAPTER_X,
        levels: [
          levelWith(
            "world: lab",
            "start:",
            "  host: rack",
            "  files:",
            '    /srv/a: { content: "", owner: anna, group: staff }',
            "    /srv/b/: { group: wheel }",
          ),
        ],
        worlds: [OFFICE_WORLD, worldFile("content/worlds/lab.yaml", "lab", "bench", "rack")],
      }),
    ).toEqual([
      `${levelPath("x")}:9:5: start.files["/srv/a"]: the owner "anna" is no user of the host "rack"`,
      `${levelPath("x")}:10:5: start.files["/srv/b/"]: the group "wheel" is no group of the host "rack"`,
    ]);
  });

  test("a level whose world has problems is not reported as well", () => {
    expect(
      problemsOf({
        chapters: CHAPTER_X,
        levels: [levelWith("start:", "  host: server")],
        worlds: [{ file: "content/worlds/office.yaml", text: yaml("format: 1", "id: office") }],
      }),
    ).toEqual(['content/worlds/office.yaml:1:1: hosts: the required field "hosts" is missing']);
  });
});

describe("loadContent: playground", () => {
  const CHAPTER_X = chaptersFile(["a", "x"]);

  function playground(...lines: string[]): ContentFile {
    return { file: "content/playground.yaml", text: yaml("format: 1", ...lines) };
  }

  /** The UI catalogs of chapter `a` with `playground` as the lines of the playground's texts. */
  function uiWithPlayground(...playgroundLines: string[]): ContentFile[] {
    const text = yaml(
      "menu:",
      "  new-game: New game",
      "chapters:",
      "  a: Chapter a",
      "ranks:",
      "  intern: Intern",
      ...playgroundLines,
    );
    return [
      { file: "content/ui/en.yaml", text },
      { file: "content/ui/de.yaml", text },
    ];
  }

  const LAB_WORLD: ContentFile = {
    file: "content/worlds/lab.yaml",
    text: yaml(
      "format: 1",
      "id: lab",
      "hosts:",
      "  - name: bench",
      "    groups: [{ name: root, gid: 0 }]",
      "    users: [{ name: root, uid: 0 }]",
      "  - name: rack",
      "    groups: [{ name: root, gid: 0 }, { name: staff, gid: 50 }]",
      "    users: [{ name: root, uid: 0 }]",
    ),
  };

  test("returns the playground with its world, start and literal files", () => {
    const result = load({
      chapters: CHAPTER_X,
      levels: [levelFile("x")],
      worlds: [OFFICE_WORLD, LAB_WORLD],
      playground: playground(
        "world: lab",
        "start:",
        "  host: rack",
        "  cwd: ~/practice",
        "  files:",
        '    ~/practice/notes.txt: "a\\n"',
        "    /srv/share/: { group: staff, mode: rwxrwx--- }",
      ),
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.playground).toEqual({
        format: 1,
        world: "lab",
        start: {
          host: "rack",
          cwd: "~/practice",
          files: [
            {
              kind: "file",
              path: "~/practice/notes.txt",
              source: { kind: "content", content: "a\n" },
            },
            { kind: "directory", path: "/srv/share", group: "staff", mode: 0o770 },
          ],
        },
      });
    }
  });

  test("a playground of only its format starts in the home of the standard world", () => {
    const result = load({ chapters: CHAPTER_X, levels: [levelFile("x")] });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.playground).toEqual({ format: 1, start: { cwd: "~", files: [] } });
    }
  });

  test("a broken playground file is reported with its problems", () => {
    expect(
      problemsOf({
        chapters: CHAPTER_X,
        levels: [levelFile("x")],
        playground: {
          file: "content/playground.yaml",
          text: yaml(
            "format: 2",
            "goal: { output_contains: x }",
            "start:",
            "  files:",
            "    notes.txt: a",
          ),
        },
      }),
    ).toEqual([
      "content/playground.yaml:1:1: format: the playground format version must be 1",
      'content/playground.yaml:2:1: goal: unknown field "goal"',
      `content/playground.yaml:5:5: start.files["notes.txt"]: a start file path must be absolute or start with "~/" (the player's home)`,
    ]);
  });

  test("the playground's start files are literal: a prose file has no catalog to come from", () => {
    expect(
      problemsOf({
        chapters: CHAPTER_X,
        levels: [levelFile("x")],
        playground: playground("start:", "  files:", "    ~/notes.txt: { text: notes }"),
      }),
    ).toEqual([
      'content/playground.yaml:4:5: start.files["~/notes.txt"]: a file needs content; end the path with "/" for a directory',
      'content/playground.yaml:4:20: start.files["~/notes.txt"].text: unknown field "text"',
    ]);
  });

  test("the playground's world, start host and the owners and groups of its files must exist", () => {
    expect(
      problemsOf({
        chapters: CHAPTER_X,
        levels: [levelFile("x")],
        playground: playground("world: moon"),
      }),
    ).toEqual([
      'content/playground.yaml:2:1: world: there is no world "moon" (no file content/worlds/moon.yaml)',
    ]);
    expect(
      problemsOf({
        chapters: CHAPTER_X,
        levels: [levelFile("x")],
        worlds: [OFFICE_WORLD, LAB_WORLD],
        playground: playground("world: lab", "start: { host: desk }"),
      }),
    ).toEqual(['content/playground.yaml:3:10: start.host: the world "lab" has no host "desk"']);
    expect(
      problemsOf({
        chapters: CHAPTER_X,
        levels: [levelFile("x")],
        worlds: [OFFICE_WORLD, LAB_WORLD],
        playground: playground(
          "world: lab",
          "start:",
          "  host: rack",
          "  files:",
          '    /srv/a: { content: "", owner: anna, group: wheel }',
        ),
      }),
    ).toEqual([
      'content/playground.yaml:6:5: start.files["/srv/a"]: the group "wheel" is no group of the host "rack"',
      'content/playground.yaml:6:5: start.files["/srv/a"]: the owner "anna" is no user of the host "rack"',
    ]);
  });

  test("the playground needs a title and an intro in the English UI catalog, and nothing else", () => {
    expect(
      problemsOf({
        chapters: CHAPTER_X,
        levels: [levelFile("x")],
        uiCatalogs: uiWithPlayground("playground:", "  title: Playground"),
      }),
    ).toEqual([
      'content/playground.yaml:1:1: the playground has no intro: the UI catalog ui/en.yaml needs "playground.intro"',
    ]);
    expect(
      problemsOf({
        chapters: CHAPTER_X,
        levels: [levelFile("x")],
        uiCatalogs: uiWithPlayground(
          "playground:",
          "  title: Playground",
          "  intro:",
          "    first: Intro",
          "    second: More",
          "  outro: Bye",
          "  hints:",
          "    one: Hint",
        ),
      }),
    ).toEqual([
      'content/playground.yaml:1:1: the playground has no intro: the UI catalog ui/en.yaml needs "playground.intro"',
      "content/ui/en.yaml:9:3: playground.intro: the playground's intro is a text, not a group of texts",
      "content/ui/en.yaml:12:3: playground.outro: the playground's texts are only title and intro",
      "content/ui/en.yaml:13:3: playground.hints: the playground's texts are only title and intro",
    ]);
  });
});
