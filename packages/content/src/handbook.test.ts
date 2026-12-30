// Tests of the handbook files (ROADMAP M3.11c, ADR 0117): `content/handbook/commands.yaml` and
// its catalogs as the content loader reads and checks them, every command a level teaches having
// an entry, the texts of an entry in a language with English fallback, and the texts a further
// language lacks.
import { describe, expect, test } from "vitest";

import { type ContentFile, loadContent } from "./content-loader";
import { formatProblem } from "./content-problem";
import { handbookTexts } from "./handbook";
import { missingTexts } from "./language-fallback";

/** The progression file of the tests: the one rank `intern` (ADR 0118). */
const PROGRESSION = { file: "content/progression.yaml", text: "format: 1\nranks: [intern]\n" };

/** A valid playground file (ADR 0165). */
const PLAYGROUND = { file: "content/playground.yaml", text: "format: 1\n" };

function yaml(...lines: string[]): string {
  return `${lines.join("\n")}\n`;
}

const CHAPTERS: ContentFile = {
  file: "content/chapters.yaml",
  text: yaml("format: 1", "chapters:", "  - id: a", "    levels: [x]"),
};

/** A level that teaches `ls`, or the commands given. */
function level(teaches = "[ls]"): ContentFile {
  return {
    file: "content/levels/x/level.yaml",
    text: yaml(
      "format: 1",
      "id: x",
      "kind: main",
      `teaches: ${teaches}`,
      "goal:",
      "  output_contains: /home",
      "solutions:",
      "  - [pwd]",
    ),
  };
}

const LEVEL_CATALOG = yaml(
  "title: Title",
  "ticket: Ticket",
  "hints: [Tip, Concrete tip, Solution]",
  "explanation:",
  "  text: Explanation",
);

const UI_CATALOG = yaml(
  "chapters:",
  "  a: Chapter a",
  "ranks:",
  "  intern: Intern",
  "playground:",
  "  title: Playground",
  "  intro: Intro",
);

const OFFICE_WORLD: ContentFile = {
  file: "content/worlds/office.yaml",
  text: yaml(
    "format: 1",
    "id: office",
    "hosts:",
    "  - name: desk",
    "    groups: [{ name: root, gid: 0 }]",
    "    users: [{ name: root, uid: 0 }]",
  ),
};

/** `commands.yaml` with `ls` (options `-a` and `-l`, two examples) and `pwd`. */
const COMMANDS = yaml(
  "format: 1",
  "commands:",
  "  - command: ls",
  '    options: ["-a", "-l"]',
  "    examples: [ls, ls -l]",
  "  - command: pwd",
  "    examples: [pwd]",
);

/** A complete catalog for `COMMANDS`; `tag` marks its texts. */
function catalog(tag: string): string {
  return yaml(
    "ls:",
    `  summary: Lists (${tag})`,
    `  text: Explains ls (${tag})`,
    "  options:",
    `    "-a": All (${tag})`,
    `    "-l": Long (${tag})`,
    `  examples: [Here (${tag}), Long here (${tag})]`,
    "pwd:",
    `  summary: Where (${tag})`,
    `  text: Explains pwd (${tag})`,
    `  examples: [Prints (${tag})]`,
  );
}

interface Files {
  readonly teaches?: string;
  readonly commands?: string;
  readonly catalogs?: Readonly<Record<string, string>>;
}

function load({ teaches, commands = COMMANDS, catalogs }: Files = {}) {
  const handbookCatalogs = catalogs ?? { en: catalog("en"), de: catalog("de") };
  return loadContent({
    progression: PROGRESSION,
    playground: PLAYGROUND,
    chapters: CHAPTERS,
    levels: [level(teaches)],
    levelCatalogs: ["en", "de"].map((language) => ({
      file: `content/levels/x/${language}.yaml`,
      text: LEVEL_CATALOG,
    })),
    uiCatalogs: ["en", "de"].map((language) => ({
      file: `content/ui/${language}.yaml`,
      text: UI_CATALOG,
    })),
    worlds: [OFFICE_WORLD],
    handbook: { file: "content/handbook/commands.yaml", text: commands },
    handbookCatalogs: Object.entries(handbookCatalogs).map(([language, text]) => ({
      file: `content/handbook/${language}.yaml`,
      text,
    })),
  });
}

function problems(files: Files): string[] {
  const result = load(files);
  expect(result.ok).toBe(false);
  return result.ok ? [] : result.problems.map(formatProblem);
}

function handbook(files: Files = {}) {
  const result = load(files);
  if (!result.ok) {
    throw new Error(result.problems.map(formatProblem).join("\n"));
  }
  return result.value;
}

const t = (language: string, source: string) => ({ language, source });

describe("loadContent: the handbook", () => {
  test("reads the entries in their order with their options and examples", () => {
    const content = handbook();
    expect([...content.handbook.entries.values()]).toEqual([
      { command: "ls", options: ["-a", "-l"], examples: ["ls", "ls -l"] },
      { command: "pwd", options: [], examples: ["pwd"] },
    ]);
    expect(content.handbook.catalogs.de.get("pwd")).toEqual({
      summary: "Where (de)",
      text: "Explains pwd (de)",
      options: new Map(),
      examples: ["Prints (de)"],
    });
  });

  test("reports a command that a level teaches and the handbook lacks", () => {
    expect(problems({ teaches: "[ls, cat]" })).toEqual([
      'content/levels/x/level.yaml:4:15: teaches[1]: the handbook has no entry for the command "cat" (add it to content/handbook/commands.yaml)',
    ]);
  });

  test("reports problems of commands.yaml", () => {
    expect(
      problems({
        commands: yaml(
          "format: 2",
          "commands:",
          "  - command: ls",
          '    options: ["-a", "a", "-a"]',
          "    examples: []",
          "  - command: ls",
          '    examples: [" "]',
          "  - command: Ls",
          "    examples: [ls]",
        ),
      }),
    ).toEqual([
      "content/handbook/commands.yaml:1:1: format: the handbook format version must be 1",
      "content/handbook/commands.yaml:4:21: commands[0].options[1]: an option is -x, -word or --long-name, for example -a, -name or --all",
      'content/handbook/commands.yaml:4:26: commands[0].options[2]: the option "-a" is repeated',
      "content/handbook/commands.yaml:5:5: commands[0].examples: an entry has at least one example",
      'content/handbook/commands.yaml:6:5: commands[1].command: the command "ls" is repeated',
      "content/handbook/commands.yaml:7:16: commands[1].examples[0]: an example must not be empty",
      "content/handbook/commands.yaml:8:5: commands[2].command: not a valid command name",
    ]);
  });

  test("reports a missing commands.yaml and missing mandatory catalogs", () => {
    expect(problems({ commands: "", catalogs: {} })).toEqual([
      "content/handbook/commands.yaml:1:1: the file is empty",
      "content/handbook/de.yaml:1:1: the German handbook catalog is missing: the handbook needs en.yaml and de.yaml",
      "content/handbook/en.yaml:1:1: the English handbook catalog is missing: the handbook needs en.yaml and de.yaml",
    ]);
  });

  test("reports texts that English or German lack and texts of commands and options it lacks", () => {
    expect(
      problems({
        catalogs: {
          en: yaml(
            "ls:",
            "  summary: Lists",
            "  text: Explains",
            "  options:",
            '    "-a": All',
            '    "-r": Reverse',
            "  examples: [Here]",
            "cat:",
            "  summary: Shows",
            "  text: Explains",
            "  examples: [Shows]",
          ),
          de: catalog("de"),
        },
      }),
    ).toEqual([
      'content/handbook/en.yaml:1:1: the en handbook catalog has no texts of the command "pwd"',
      'content/handbook/en.yaml:1:1: ls: the command "ls" has no text of its option "-l"',
      'content/handbook/en.yaml:6:5: ls.options["-r"]: the command "ls" has no option "-r" in commands.yaml',
      'content/handbook/en.yaml:7:3: ls.examples: the command "ls" has 2 examples in commands.yaml, so it needs 2 example texts, not 1',
      'content/handbook/en.yaml:8:1: cat: the handbook has no command "cat" (it is not in commands.yaml)',
    ]);
  });

  test("reports schema and text problems of a catalog", () => {
    expect(
      problems({
        catalogs: {
          en: catalog("en"),
          de: yaml(
            "ls:",
            "  summary: Lists {count}",
            "  text: Explains",
            "  options:",
            '    "-a": All',
            '    "-l": Long',
            "  examples: [Here, Long here]",
            "  extra: x",
            "pwd: Where",
          ),
        },
      }),
    ).toEqual([
      'content/handbook/de.yaml:8:3: ls.extra: unknown field "extra"',
      "content/handbook/de.yaml:9:1: pwd: a command has the texts summary, text, options and examples",
    ]);
    expect(
      problems({
        catalogs: {
          en: catalog("en").replace("Lists (en)", "Lists {count}"),
          de: catalog("de"),
        },
      }),
    ).toEqual([
      "content/handbook/en.yaml:2:18: ls.summary: level texts have no placeholders, because the game passes no values to them: {count}",
    ]);
  });

  test("lets a further language lack texts, but not have texts of unknown commands", () => {
    expect(
      handbook({
        catalogs: { en: catalog("en"), de: catalog("de"), fr: yaml("ls: { summary: Liste }") },
      }).handbook.catalogs.extra.get("fr"),
    ).toEqual(new Map([["ls", { summary: "Liste", options: new Map() }]]));
    expect(
      problems({
        catalogs: {
          en: catalog("en"),
          de: catalog("de"),
          fr: yaml("ls: { examples: [Ici] }", "cat: { summary: Montre }"),
        },
      }),
    ).toEqual([
      'content/handbook/fr.yaml:1:7: ls.examples: the command "ls" has 2 examples in commands.yaml, so it needs 2 example texts, not 1',
      'content/handbook/fr.yaml:2:1: cat: the handbook has no command "cat" (it is not in commands.yaml)',
    ]);
  });
});

describe("handbookTexts", () => {
  test("gives the texts of every entry in the handbook's order", () => {
    const texts = handbookTexts(handbook().handbook, "de");
    expect([...texts.keys()]).toEqual(["ls", "pwd"]);
    expect(texts.get("ls")).toEqual({
      command: "ls",
      summary: t("de", "Lists (de)"),
      text: t("de", "Explains ls (de)"),
      options: [
        { option: "-a", description: t("de", "All (de)") },
        { option: "-l", description: t("de", "Long (de)") },
      ],
      examples: [
        { line: "ls", description: t("de", "Here (de)") },
        { line: "ls -l", description: t("de", "Long here (de)") },
      ],
    });
  });

  test("falls back to English text by text, and for unknown languages", () => {
    const content = handbook({
      catalogs: {
        en: catalog("en"),
        de: catalog("de"),
        fr: yaml("ls:", "  summary: Liste", "  options:", '    "-l": Long (fr)'),
      },
    });
    expect(handbookTexts(content.handbook, "fr").get("ls")).toEqual({
      command: "ls",
      summary: t("fr", "Liste"),
      text: t("en", "Explains ls (en)"),
      options: [
        { option: "-a", description: t("en", "All (en)") },
        { option: "-l", description: t("fr", "Long (fr)") },
      ],
      examples: [
        { line: "ls", description: t("en", "Here (en)") },
        { line: "ls -l", description: t("en", "Long here (en)") },
      ],
    });
    expect(handbookTexts(content.handbook, "fr").get("pwd")?.summary).toEqual(
      t("en", "Where (en)"),
    );
    expect(handbookTexts(content.handbook, "it").get("pwd")?.summary).toEqual(
      t("en", "Where (en)"),
    );
    expect(handbookTexts(content.handbook, "en").get("pwd")?.summary).toEqual(
      t("en", "Where (en)"),
    );
  });

  test("throws for an entry without English texts", () => {
    const { handbook: book } = handbook();
    const broken = { ...book, catalogs: { ...book.catalogs, en: new Map() } };
    expect(() => handbookTexts(broken, "de")).toThrow('The handbook has no English texts of "ls".');
  });
});

describe("missingTexts: the handbook", () => {
  test("lists the handbook texts that a further language lacks", () => {
    const content = handbook({
      catalogs: {
        en: catalog("en"),
        de: catalog("de"),
        fr: yaml("ls:", "  summary: Liste", "  options:", '    "-l": Long'),
      },
    });
    expect(missingTexts(content).filter((entry) => entry.handbook === true)).toEqual([
      {
        language: "fr",
        handbook: true,
        catalogMissing: false,
        keys: [
          "ls.text",
          "ls.options.-a",
          "ls.examples",
          "pwd.summary",
          "pwd.text",
          "pwd.examples",
        ],
      },
    ]);
  });

  test("says when a further language has no handbook catalog, and lists nothing when it is complete", () => {
    const fr = { language: "fr", source: "x" };
    const content = handbook({
      catalogs: { en: catalog("en"), de: catalog("de"), fr: catalog("fr") },
    });
    expect(missingTexts(content).filter((entry) => entry.handbook === true)).toEqual([]);
    const withoutFr = {
      ...content,
      handbook: {
        ...content.handbook,
        catalogs: { ...content.handbook.catalogs, extra: new Map() },
      },
      uiCatalogs: { ...content.uiCatalogs, extra: new Map([[fr.language, new Map()]]) },
    };
    const [entry] = missingTexts(withoutFr).filter((missing) => missing.handbook === true);
    expect(entry?.catalogMissing).toBe(true);
    expect(entry?.keys).toContain("pwd.summary");
  });
});
