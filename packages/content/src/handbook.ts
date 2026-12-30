// The in-game handbook (ROADMAP M3.11c, ADR 0117), described in docs/LEVEL-AUTHORING.md: one
// entry per command that a level teaches, with a short summary, an explanation, the useful
// options and examples.
//
// The handbook has two kinds of files in `content/handbook/`:
//
// - `commands.yaml` holds what is the same in every language: the commands in the order the
//   handbook lists them, each with its options and its example command lines. Commands, options
//   and examples belong to the simulated Linux world, so they are literal English (ADR 0012).
// - `<language>.yaml` holds the translated texts of every command: a one-line `summary`, an
//   explanation `text`, a description of every option and a description of every example, in
//   the order of `commands.yaml`.
//
// English and German are complete; further languages may lack texts, which fall back to English
// text by text (ADR 0074). The content loader reads the files and checks them against each other
// and against the levels: every command that a level teaches has an entry.

import { z } from "zod";

import type { Catalogs } from "./catalog-schema";
import type { CheckedCatalog, CheckedCatalogs } from "./catalog-completeness";
import { type ContentProblem, formatDataPath } from "./content-problem";
import { reportDuplicates } from "./level-schema";
import { checkText } from "./markup";
import type { CatalogText } from "./message";
import { sourceProblem, type YamlSource } from "./yaml-source";

/** The format version of `content/handbook/commands.yaml` that this module reads. */
export const HANDBOOK_FORMAT_VERSION = 1;

/** A command as level.yaml's `teaches` names it. */
export const COMMAND_PATTERN = /^[a-z][a-z0-9._+-]*$/u;

/**
 * An option as the player types it: `-a`, `-R` or `--all`, or a word behind one dash such as `-name`
 * of `find` (ADR 0193).
 */
const OPTION_PATTERN = /^(?:-[A-Za-z0-9]|--?[a-z0-9][a-z0-9-]*)$/u;

/** A command of the handbook with what is the same in every language. */
export interface HandbookEntry {
  /** The command's name, for example `ls`. */
  readonly command: string;
  /** The options the entry explains, in order; possibly none. */
  readonly options: readonly string[];
  /** Command lines that show the command at work, in order; at least one. */
  readonly examples: readonly string[];
}

/** The checked `commands.yaml`. */
export interface HandbookCommands {
  readonly format: typeof HANDBOOK_FORMAT_VERSION;
  /** The entries in the order the handbook lists them. */
  readonly commands: readonly HandbookEntry[];
}

/** The texts of one command in a complete catalog. */
export interface HandbookCatalogEntry {
  /** What the command does, in one line. */
  readonly summary: string;
  /** The explanation. */
  readonly text: string;
  /** What each option does, by the option. */
  readonly options: ReadonlyMap<string, string>;
  /** What each example does, in the order of `commands.yaml`. */
  readonly examples: readonly string[];
}

/** The texts of one command in a catalog of a further language, which may lack texts. */
export interface PartialHandbookCatalogEntry {
  readonly summary?: string;
  readonly text?: string;
  readonly options: ReadonlyMap<string, string>;
  readonly examples?: readonly string[];
}

/** A complete handbook catalog: the texts of every command by its name. */
export type HandbookCatalog = ReadonlyMap<string, HandbookCatalogEntry>;

/** A handbook catalog of a further language. */
export type PartialHandbookCatalog = ReadonlyMap<string, PartialHandbookCatalogEntry>;

/** The handbook catalogs, one per language. */
export type HandbookCatalogs = Catalogs<HandbookCatalog, PartialHandbookCatalog>;

/** The checked handbook. */
export interface Handbook {
  /** Every entry by its command, in the order the handbook lists them. */
  readonly entries: ReadonlyMap<string, HandbookEntry>;
  readonly catalogs: HandbookCatalogs;
}

const entrySchema = z.strictObject({
  command: z
    .string({ error: "a command is a name, for example ls" })
    .regex(COMMAND_PATTERN, { error: "not a valid command name" }),
  options: z
    .array(
      z.string({ error: "an option is a text, for example -a or --all" }).regex(OPTION_PATTERN, {
        error: "an option is -x, -word or --long-name, for example -a, -name or --all",
      }),
    )
    .superRefine((options, context) => {
      reportDuplicates(options, "the option", context);
    })
    .default([]),
  examples: z
    .array(
      z
        .string({ error: "an example is a command line" })
        .refine((line) => line.trim() !== "", { error: "an example must not be empty" }),
    )
    .min(1, { error: "an entry has at least one example" })
    .superRefine((examples, context) => {
      reportDuplicates(examples, "the example", context);
    }),
});

/** Schema of `content/handbook/commands.yaml`. */
export const handbookCommandsSchema: z.ZodType<HandbookCommands> = z
  .strictObject({
    format: z.literal(HANDBOOK_FORMAT_VERSION, {
      error: `the handbook format version must be ${String(HANDBOOK_FORMAT_VERSION)}`,
    }),
    commands: z
      .array(entrySchema)
      .min(1, { error: "the handbook has at least one command" })
      .superRefine((commands, context) => {
        reportDuplicates(
          commands.map((entry) => entry.command),
          "the command",
          context,
          (index) => [index, "command"],
        );
      }),
  })
  .transform((file): HandbookCommands => ({
    format: file.format,
    commands: file.commands.map((entry) => ({
      command: entry.command,
      options: entry.options,
      examples: entry.examples,
    })),
  }));

const textSchema = z
  .string({ error: "a text must be a string" })
  .refine((text) => text.trim() !== "", { error: "a text must not be empty" });

const optionTextsSchema = z
  .record(z.string(), textSchema, {
    error: "options is a map of options and what they do",
  })
  .transform((options): ReadonlyMap<string, string> => new Map(Object.entries(options)));

const examplesSchema = z.array(textSchema, {
  error: "examples is a list of what each example does, in the order of commands.yaml",
});

const completeEntrySchema = z
  .strictObject(
    {
      summary: textSchema,
      text: textSchema,
      options: optionTextsSchema.prefault({}),
      examples: examplesSchema,
    },
    { error: "a command has the texts summary, text, options and examples" },
  )
  .transform((entry): HandbookCatalogEntry => ({
    summary: entry.summary,
    text: entry.text,
    options: entry.options,
    examples: entry.examples,
  }));

const partialEntrySchema = z
  .strictObject(
    {
      summary: textSchema.optional(),
      text: textSchema.optional(),
      options: optionTextsSchema.prefault({}),
      examples: examplesSchema.optional(),
    },
    { error: "a command has the texts summary, text, options and examples" },
  )
  .transform((entry): PartialHandbookCatalogEntry => ({
    ...(entry.summary === undefined ? {} : { summary: entry.summary }),
    ...(entry.text === undefined ? {} : { text: entry.text }),
    options: entry.options,
    ...(entry.examples === undefined ? {} : { examples: entry.examples }),
  }));

/** A catalog schema: a map of commands and the texts of each, as `entry` checks them. */
function catalogSchema<T>(entry: z.ZodType<T>): z.ZodType<ReadonlyMap<string, T>> {
  return z
    .record(z.string(), entry, {
      error: "a handbook catalog is a map of commands and their texts",
    })
    .transform((catalog): ReadonlyMap<string, T> => new Map(Object.entries(catalog)));
}

/** Schema of a handbook catalog of English or German. */
export const handbookCatalogSchema: z.ZodType<HandbookCatalog> = catalogSchema(completeEntrySchema);

/** Schema of a handbook catalog of a further language: every text optional. */
export const partialHandbookCatalogSchema: z.ZodType<PartialHandbookCatalog> =
  catalogSchema(partialEntrySchema);

/** The game passes no values to handbook texts. */
const HANDBOOK_TEXT_RULES = { placeholders: false } as const;

/** Problems of the texts of a handbook catalog: ICU MessageFormat and markup (ADR 0072). */
export function handbookCatalogTextProblems(
  source: YamlSource,
  catalog: HandbookCatalog | PartialHandbookCatalog,
  language: string,
): ContentProblem[] {
  const entries: { readonly path: readonly PropertyKey[]; readonly text: string }[] = [];
  const add = (path: readonly PropertyKey[], text: string | undefined): void => {
    if (text !== undefined) {
      entries.push({ path, text });
    }
  };
  for (const [command, entry] of catalog) {
    add([command, "summary"], entry.summary);
    add([command, "text"], entry.text);
    for (const [option, text] of entry.options) {
      add([command, "options", option], text);
    }
    entry.examples?.forEach((text, index) => {
      add([command, "examples", index], text);
    });
  }
  return entries.flatMap(({ path, text }) =>
    checkText(text, language, HANDBOOK_TEXT_RULES).map((problem) => ({
      file: source.file,
      ...source.locateInText(path, problem.offset),
      path: formatDataPath(path),
      message: problem.message,
    })),
  );
}

/**
 * Problems of the handbook catalogs against `commands.yaml`: English and German have the texts
 * of every command, of each of its options and of each of its examples; no catalog has texts of
 * a command or option that `commands.yaml` lacks, and a list of example texts has one text per
 * example.
 */
export function handbookCompletenessProblems(
  commands: HandbookCommands,
  catalogs: CheckedCatalogs<HandbookCatalog, PartialHandbookCatalog>,
): ContentProblem[] {
  const entries = new Map(commands.commands.map((entry) => [entry.command, entry]));
  const problems: ContentProblem[] = [];
  const checkCatalog = (
    checked: CheckedCatalog<HandbookCatalog | PartialHandbookCatalog>,
    complete: boolean,
  ): void => {
    const { source, value: catalog, language } = checked;
    for (const entry of commands.commands) {
      const texts = catalog.get(entry.command);
      if (texts === undefined) {
        if (complete) {
          problems.push(
            sourceProblem(
              source,
              [],
              `the ${language} handbook catalog has no texts of the command "${entry.command}"`,
            ),
          );
        }
        continue;
      }
      if (complete) {
        for (const option of entry.options.filter((option) => !texts.options.has(option))) {
          problems.push(
            sourceProblem(
              source,
              [entry.command],
              `the command "${entry.command}" has no text of its option "${option}"`,
            ),
          );
        }
      }
      if (texts.examples !== undefined && texts.examples.length !== entry.examples.length) {
        problems.push(
          sourceProblem(
            source,
            [entry.command, "examples"],
            `the command "${entry.command}" has ${String(entry.examples.length)} examples in ` +
              `commands.yaml, so it needs ${String(entry.examples.length)} example texts, not ` +
              String(texts.examples.length),
          ),
        );
      }
    }
    for (const [command, texts] of catalog) {
      const entry = entries.get(command);
      if (entry === undefined) {
        problems.push(
          sourceProblem(
            source,
            [command],
            `the handbook has no command "${command}" (it is not in commands.yaml)`,
          ),
        );
        continue;
      }
      for (const option of texts.options.keys()) {
        if (!entry.options.includes(option)) {
          problems.push(
            sourceProblem(
              source,
              [command, "options", option],
              `the command "${command}" has no option "${option}" in commands.yaml`,
            ),
          );
        }
      }
    }
  };
  for (const checked of [catalogs.en, catalogs.de]) {
    if (checked !== undefined) {
      checkCatalog(checked, true);
    }
  }
  for (const checked of catalogs.extra) {
    checkCatalog(checked, false);
  }
  return problems;
}

/** An option of an entry and what it does, in one language. */
export interface HandbookOptionTexts {
  /** The option, literal. */
  readonly option: string;
  readonly description: CatalogText;
}

/** An example of an entry and what it does, in one language. */
export interface HandbookExampleTexts {
  /** The command line, literal. */
  readonly line: string;
  readonly description: CatalogText;
}

/** The texts of a handbook entry in one language, with English where the language lacks one. */
export interface HandbookTexts {
  readonly command: string;
  readonly summary: CatalogText;
  readonly text: CatalogText;
  readonly options: readonly HandbookOptionTexts[];
  readonly examples: readonly HandbookExampleTexts[];
}

/**
 * The texts of every handbook entry in `language`, by command in the order of the handbook;
 * unknown languages and missing texts give English.
 */
export function handbookTexts(
  handbook: Handbook,
  language: string,
): ReadonlyMap<string, HandbookTexts> {
  const { en, de, extra } = handbook.catalogs;
  const own = language === "de" ? de : language === "en" ? en : extra.get(language);
  const ownLanguage = own === undefined ? "en" : language;
  const result = new Map<string, HandbookTexts>();
  for (const entry of handbook.entries.values()) {
    const english = en.get(entry.command);
    if (english === undefined) {
      throw new Error(`The handbook has no English texts of "${entry.command}".`);
    }
    const texts = own?.get(entry.command);
    const text = (ownText: string | undefined, fallback: string): CatalogText =>
      ownText === undefined
        ? { language: "en", source: fallback }
        : { language: ownLanguage, source: ownText };
    const examples = texts?.examples;
    result.set(entry.command, {
      command: entry.command,
      summary: text(texts?.summary, english.summary),
      text: text(texts?.text, english.text),
      options: entry.options.map((option) => ({
        option,
        description: text(texts?.options.get(option), english.options.get(option) ?? ""),
      })),
      examples: entry.examples.map((line, index) => ({
        line,
        description:
          examples === undefined
            ? { language: "en", source: english.examples[index] ?? "" }
            : { language: ownLanguage, source: examples[index] ?? "" },
      })),
    });
  }
  return result;
}

/** The paths of the English handbook texts that a catalog of a further language lacks. */
export function missingHandbookKeys(
  handbook: Handbook,
  partial: PartialHandbookCatalog | undefined,
): string[] {
  const keys: string[] = [];
  for (const entry of handbook.entries.values()) {
    const texts = partial?.get(entry.command);
    const { command } = entry;
    if (texts?.summary === undefined) {
      keys.push(`${command}.summary`);
    }
    if (texts?.text === undefined) {
      keys.push(`${command}.text`);
    }
    for (const option of entry.options) {
      if (texts?.options.has(option) !== true) {
        keys.push(`${command}.options.${option}`);
      }
    }
    if (texts?.examples === undefined) {
      keys.push(`${command}.examples`);
    }
  }
  return keys;
}
