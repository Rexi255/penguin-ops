// Loads the game's content from the text of its files (ADR 0070, ADR 0071, ADR 0076):
// `content/chapters.yaml`, every `content/levels/<level-id>/level.yaml` with the level's text
// catalogs `<language>.yaml` next to it, the base worlds `content/worlds/<world-id>.yaml` and
// the UI catalogs `content/ui/<language>.yaml`. Each file is checked with its schema, then the
// files are checked against each other: a level's folder name is its ID, every level that a
// chapter lists exists, every level is in exactly one chapter, every catalog belongs to a level,
// the English and German catalogs exist, a world's file name is its ID, and a level's world,
// start host and the owners and groups of its start files exist. The handbook
// (`content/handbook/commands.yaml` and its catalogs, ADR 0117) is checked the same way, and every
// command that a level teaches must have an entry in it. `content/progression.yaml` names the
// ranks (ADR 0118): every chapter's promotion is one of them, the promotions rise in the order of
// the chapters, every rank has a name in the UI catalogs, and every promotion a text (ADR 0120). It also lists the achievements (ADR
// 0119): each has a title and a description in the UI catalogs, and a command it waits for has a
// handbook entry. `content/playground.yaml` (ADR 0165) names the playground's world and start like
// a level does, and its title and intro live in the UI catalogs. All problems of all files are
// reported together. Like the level loader, this module never reads files (ADR 0006).

import type { z } from "zod";

import {
  type Catalogs,
  isMandatoryLanguage,
  LANGUAGE_NAMES,
  LANGUAGE_PATTERN,
  type LevelCatalog,
  levelCatalogSchema,
  MANDATORY_LANGUAGES,
  type MandatoryLanguage,
  type PartialLevelCatalog,
  partialLevelCatalogSchema,
  type UiCatalog,
  uiCatalogSchema,
} from "./catalog-schema";
import {
  type CheckedCatalog,
  type CheckedCatalogs,
  levelCompletenessProblems,
  uiCompletenessProblems,
} from "./catalog-completeness";
import { levelCatalogTextProblems, uiCatalogTextProblems } from "./catalog-texts";
import { type Chapter, chaptersSchema } from "./chapters-schema";
import {
  type Handbook,
  handbookCatalogSchema,
  handbookCatalogTextProblems,
  type HandbookCatalog,
  type HandbookCommands,
  handbookCommandsSchema,
  handbookCompletenessProblems,
  type PartialHandbookCatalog,
  partialHandbookCatalogSchema,
} from "./handbook";
import { type ContentProblem, type LoadResult, sortProblems } from "./content-problem";
import { readYaml } from "./level-loader";
import { type Level, levelSchema, type LevelStart } from "./level-schema";
import { type Playground, playgroundSchema } from "./playground-schema";
import { type Achievement, progressionSchema } from "./progression-schema";
import { type BaseWorld, baseWorldSchema, DEFAULT_WORLD_ID } from "./world-schema";
import { textLocale } from "./message";
import { sourceProblem, type YamlSource } from "./yaml-source";

/** A content file: its name and its text. */
export interface ContentFile {
  /**
   * The path from the repository root (or the content folder's parent) with forward slashes,
   * for example `content/levels/first-steps/level.yaml`. Problems repeat it.
   */
  readonly file: string;
  readonly text: string;
}

/** The files that `loadContent` reads. */
export interface ContentFiles {
  /** `content/chapters.yaml`. */
  readonly chapters: ContentFile;
  /** `content/progression.yaml`: the ranks and the achievements (ADR 0118, ADR 0119). */
  readonly progression: ContentFile;
  /** Every `content/levels/<level-id>/level.yaml`, in any order. */
  readonly levels: readonly ContentFile[];
  /**
   * Every other `.yaml` file in a level folder, in any order: the level's text catalogs
   * `content/levels/<level-id>/<language>.yaml`. Pass all of them, so that a misnamed file
   * is reported instead of ignored.
   */
  readonly levelCatalogs: readonly ContentFile[];
  /** Every `.yaml` file in `content/ui/`: the UI catalogs `content/ui/<language>.yaml`. */
  readonly uiCatalogs: readonly ContentFile[];
  /** Every `.yaml` file in `content/worlds/`: the base worlds `<world-id>.yaml`. */
  readonly worlds: readonly ContentFile[];
  /** `content/handbook/commands.yaml`: the handbook's commands, options and examples. */
  readonly handbook: ContentFile;
  /** `content/playground.yaml`: the playground's world and start (ADR 0165). */
  readonly playground: ContentFile;
  /** Every other `.yaml` file in `content/handbook/`: the catalogs `<language>.yaml`. */
  readonly handbookCatalogs: readonly ContentFile[];
}

/** The text catalogs of a level. */
export type LevelCatalogs = Catalogs<LevelCatalog, PartialLevelCatalog>;

/** The UI catalogs. */
export type UiCatalogs = Catalogs<UiCatalog, UiCatalog>;

/** The game's checked content. */
export interface Content {
  /** Chapters in order, each with its level IDs in order. */
  readonly chapters: readonly Chapter[];
  /** The rank IDs from the lowest to the highest; a new game starts at the first (ADR 0118). */
  readonly ranks: readonly string[];
  /** The achievements in the order the Personnel file lists them (ADR 0119). */
  readonly achievements: readonly Achievement[];
  /** Every level by its ID, in the order of the chapters. */
  readonly levels: ReadonlyMap<string, Level>;
  /** The text catalogs of every level by the level's ID, in the order of the chapters. */
  readonly levelCatalogs: ReadonlyMap<string, LevelCatalogs>;
  /** The general UI texts. */
  readonly uiCatalogs: UiCatalogs;
  /** Every base world by its ID, in the order of the files given. */
  readonly worlds: ReadonlyMap<string, BaseWorld>;
  /** The handbook: an entry for every command the levels teach (ADR 0117). */
  readonly handbook: Handbook;
  /** The playground: a session without a ticket (ADR 0017, ADR 0165). */
  readonly playground: Playground;
}

/** A level file and what reading it gave. */
interface LevelEntry {
  readonly file: string;
  /** The folder name, which must be the level's ID. */
  readonly folder: string;
  readonly level?: Level;
  readonly source?: YamlSource;
}

/** Folder and file name of a level file: `.../levels/<folder>/level.yaml`. */
const LEVEL_FILE_PATTERN = /(?:^|\/)levels\/([^/]+)\/level\.yaml$/u;

/** Folder and name of a level catalog: `.../levels/<folder>/<name>.yaml`. */
const LEVEL_CATALOG_FILE_PATTERN = /(?:^|\/)levels\/([^/]+)\/([^/]+)\.yaml$/u;

/** Name of a UI catalog: `.../ui/<name>.yaml`. */
const UI_CATALOG_FILE_PATTERN = /(?:^|\/)ui\/([^/]+)\.yaml$/u;

/** Name of a handbook catalog: `.../handbook/<name>.yaml`. */
const HANDBOOK_CATALOG_FILE_PATTERN = /(?:^|\/)handbook\/([^/]+)\.yaml$/u;

/** Name of a world file: `.../worlds/<name>.yaml`. */
const WORLD_FILE_PATTERN = /(?:^|\/)worlds\/([^/]+)\.yaml$/u;

/**
 * Reads and checks the chapters file, all level files and all catalogs (format:
 * docs/LEVEL-AUTHORING.md).
 */
export function loadContent(files: ContentFiles): LoadResult<Content> {
  const problems: ContentProblem[] = [];

  const chapters = readYaml(chaptersSchema, files.chapters.file, files.chapters.text);
  if (!chapters.result.ok) {
    problems.push(...chapters.result.problems);
  }

  const progression = readYaml(progressionSchema, files.progression.file, files.progression.text);
  if (!progression.result.ok) {
    problems.push(...progression.result.problems);
  }

  const levels = new Map<string, LevelEntry>();
  for (const { file, text } of files.levels) {
    const folder = LEVEL_FILE_PATTERN.exec(file)?.[1];
    if (folder === undefined) {
      problems.push(
        fileProblem(
          file,
          "a level file must be named level.yaml and lie in its own folder in the levels " +
            "folder, for example content/levels/first-steps/level.yaml",
        ),
      );
      continue;
    }
    const earlier = levels.get(folder);
    if (earlier !== undefined) {
      problems.push(fileProblem(file, `the level folder "${folder}" is given twice`));
      continue;
    }
    const { result, source } = readYaml(levelSchema, file, text);
    if (!result.ok) {
      problems.push(...result.problems);
    } else if (result.value.id !== folder) {
      problems.push(
        located(
          file,
          source,
          ["id"],
          `the level ID "${result.value.id}" must be the name of its folder "${folder}"`,
        ),
      );
    }
    levels.set(folder, {
      file,
      folder,
      ...(result.ok ? { level: result.value } : {}),
      ...(source === undefined ? {} : { source }),
    });
  }

  const levelCatalogs = readLevelCatalogs(files.levelCatalogs, levels, problems);
  const ui = readUiCatalogs(files.uiCatalogs, files.chapters.file, problems);
  const uiCatalogs = ui.catalogs;
  const worlds = readWorlds(files.worlds, problems);
  problems.push(...levelWorldProblems(levels, worlds, files.chapters.file));
  const playground = readYaml(playgroundSchema, files.playground.file, files.playground.text);
  if (playground.result.ok) {
    problems.push(
      ...worldStartProblems(
        {
          file: files.playground.file,
          source: playground.source,
          what: "playground",
          idPath: ["format"],
        },
        playground.result.value,
        worlds,
        files.chapters.file,
      ),
    );
  } else {
    problems.push(...playground.result.problems);
  }
  if (uiCatalogs !== undefined) {
    problems.push(...playgroundTextProblems(uiCatalogs.en, ui.sources.get("en"), files.playground));
  }
  const handbook = readHandbook(files.handbook, files.handbookCatalogs, problems);
  if (handbook.commands !== undefined) {
    problems.push(...teachesProblems(levels, handbook.commands, files.handbook.file));
  }

  if (chapters.result.ok) {
    problems.push(
      ...chapterProblems(
        chapters.result.value.chapters,
        files.chapters.file,
        chapters.source,
        levels,
      ),
    );
    if (progression.result.ok) {
      problems.push(
        ...promotionProblems(
          chapters.result.value.chapters,
          files.chapters.file,
          chapters.source,
          progression.result.value.ranks,
          files.progression.file,
        ),
      );
    }
    if (uiCatalogs !== undefined) {
      problems.push(
        ...contentTextProblems(
          {
            group: CHAPTER_TITLE_GROUP,
            text: "a chapter title",
            noun: "title",
            what: "chapter",
            ids: chapters.result.value.chapters.map((chapter, index) => [
              chapter.id,
              ["chapters", index, "id"],
            ]),
            file: files.chapters.file,
            source: chapters.source,
          },
          uiCatalogs.en,
          ui.sources.get("en"),
        ),
        ...contentTextProblems(
          {
            group: PROMOTION_TEXT_GROUP,
            text: "a promotion's text",
            noun: "promotion text",
            what: "promotion to the rank",
            ids: chapters.result.value.chapters.flatMap((chapter, index) =>
              chapter.promotion === undefined
                ? []
                : [[chapter.promotion, ["chapters", index, "promotion"]] as const],
            ),
            file: files.chapters.file,
            source: chapters.source,
          },
          uiCatalogs.en,
          ui.sources.get("en"),
        ),
      );
    }
  }
  if (progression.result.ok && uiCatalogs !== undefined) {
    problems.push(
      ...contentTextProblems(
        {
          group: RANK_NAME_GROUP,
          text: "a rank name",
          noun: "name",
          what: "rank",
          ids: progression.result.value.ranks.map((rank, index) => [rank, ["ranks", index]]),
          file: files.progression.file,
          source: progression.source,
        },
        uiCatalogs.en,
        ui.sources.get("en"),
      ),
      ...contentTextProblems(
        {
          group: ACHIEVEMENT_TEXT_GROUP,
          text: "an achievement's texts",
          noun: "texts",
          what: "achievement",
          fields: ACHIEVEMENT_TEXT_FIELDS,
          ids: progression.result.value.achievements.map((achievement, index) => [
            achievement.id,
            ["achievements", index, "id"],
          ]),
          file: files.progression.file,
          source: progression.source,
        },
        uiCatalogs.en,
        ui.sources.get("en"),
      ),
    );
  }
  if (progression.result.ok && handbook.commands !== undefined) {
    problems.push(
      ...achievementCommandProblems(
        progression.result.value.achievements,
        files.progression.file,
        progression.source,
        handbook.commands,
        files.handbook.file,
      ),
    );
  }

  if (
    problems.length > 0 ||
    !chapters.result.ok ||
    !progression.result.ok ||
    uiCatalogs === undefined ||
    handbook.value === undefined ||
    !playground.result.ok
  ) {
    return { ok: false, problems: sortProblems(problems) };
  }
  const orderedLevels = new Map<string, Level>();
  const orderedCatalogs = new Map<string, LevelCatalogs>();
  for (const chapter of chapters.result.value.chapters) {
    for (const id of chapter.levels) {
      const level = levels.get(id)?.level;
      const catalogs = levelCatalogs.get(id);
      if (level !== undefined && catalogs !== undefined) {
        orderedLevels.set(id, level);
        orderedCatalogs.set(id, catalogs);
      }
    }
  }
  return {
    ok: true,
    value: {
      chapters: chapters.result.value.chapters,
      ranks: progression.result.value.ranks,
      achievements: progression.result.value.achievements,
      levels: orderedLevels,
      levelCatalogs: orderedCatalogs,
      uiCatalogs,
      worlds: validWorlds(worlds),
      handbook: handbook.value,
      playground: playground.result.value,
    },
  };
}

/** The handbook read, and its commands file if that is valid. */
interface HandbookRead {
  readonly commands?: HandbookCommands;
  /** The handbook, if its commands file and its English and German catalogs are valid. */
  readonly value?: Handbook;
}

/**
 * Reads the handbook (ADR 0117): `commands.yaml` and the catalogs next to it, each named after
 * its language and given once; English and German exist and hold the texts of every command.
 */
function readHandbook(
  commandsFile: ContentFile,
  catalogFiles: readonly ContentFile[],
  problems: ContentProblem[],
): HandbookRead {
  const { result } = readYaml(handbookCommandsSchema, commandsFile.file, commandsFile.text);
  if (!result.ok) {
    problems.push(...result.problems);
  }
  const catalogs = emptyCatalogsRead<HandbookCatalog, PartialHandbookCatalog>();
  for (const { file, text } of catalogFiles) {
    const language = HANDBOOK_CATALOG_FILE_PATTERN.exec(file)?.[1];
    if (language === undefined) {
      problems.push(
        fileProblem(
          file,
          "a handbook catalog must lie in the handbook folder, for example " +
            "content/handbook/de.yaml",
        ),
      );
      continue;
    }
    readCatalog(catalogs, { file, text }, language, problems, {
      complete: handbookCatalogSchema,
      partial: partialHandbookCatalogSchema,
      twice: `the ${language} handbook catalog is given twice`,
      checkTexts: (catalog, source) => handbookCatalogTextProblems(source, catalog, language),
    });
  }
  const folder = commandsFile.file.slice(0, commandsFile.file.lastIndexOf("/") + 1);
  for (const language of missingLanguages(catalogs)) {
    problems.push(
      fileProblem(
        `${folder}${language}.yaml`,
        `the ${LANGUAGE_NAMES[language]} handbook catalog is missing: the handbook needs ` +
          MANDATORY_LANGUAGES.map((code) => `${code}.yaml`).join(" and "),
      ),
    );
  }
  if (!result.ok) {
    return {};
  }
  const commands = result.value;
  problems.push(...handbookCompletenessProblems(commands, checkedCatalogs(catalogs)));
  const built = toCatalogs(catalogs);
  return {
    commands,
    ...(built === undefined
      ? {}
      : {
          value: {
            entries: new Map(commands.commands.map((entry) => [entry.command, entry])),
            catalogs: built,
          },
        }),
  };
}

/** Checks that every command that a valid level teaches has an entry in the handbook. */
function teachesProblems(
  levels: ReadonlyMap<string, LevelEntry>,
  commands: HandbookCommands,
  handbookFile: string,
): ContentProblem[] {
  const known = new Set(commands.commands.map((entry) => entry.command));
  const problems: ContentProblem[] = [];
  for (const { file, level, source } of levels.values()) {
    level?.teaches.forEach((command, index) => {
      if (!known.has(command)) {
        problems.push(
          located(
            file,
            source,
            ["teaches", index],
            `the handbook has no entry for the command "${command}" (add it to ${handbookFile})`,
          ),
        );
      }
    });
  }
  return problems;
}

/** A world file and what reading it gave. */
interface WorldEntry {
  readonly file: string;
  /** The world, if the file is valid. */
  readonly world?: BaseWorld;
}

/**
 * Reads the world files: each lies in a `worlds` folder, its name is the world's ID, and each
 * name is given once. Returns every world file by its name, also those with problems, so that
 * the levels that use a broken world are not reported as well.
 */
function readWorlds(
  files: readonly ContentFile[],
  problems: ContentProblem[],
): Map<string, WorldEntry> {
  const worlds = new Map<string, WorldEntry>();
  for (const { file, text } of files) {
    const name = WORLD_FILE_PATTERN.exec(file)?.[1];
    if (name === undefined) {
      problems.push(
        fileProblem(
          file,
          "a world file must lie in the worlds folder, for example content/worlds/office.yaml",
        ),
      );
      continue;
    }
    if (worlds.has(name)) {
      problems.push(fileProblem(file, `the world file "${name}.yaml" is given twice`));
      continue;
    }
    const { result, source } = readYaml(baseWorldSchema, file, text);
    if (!result.ok) {
      problems.push(...result.problems);
      worlds.set(name, { file });
    } else if (result.value.id !== name) {
      problems.push(
        located(
          file,
          source,
          ["id"],
          `the world ID "${result.value.id}" must be the name of its file "${name}.yaml"`,
        ),
      );
      worlds.set(name, { file });
    } else {
      worlds.set(name, { file, world: result.value });
    }
  }
  return worlds;
}

/** The valid worlds by their IDs. */
function validWorlds(worlds: ReadonlyMap<string, WorldEntry>): Map<string, BaseWorld> {
  const valid = new Map<string, BaseWorld>();
  for (const [id, { world }] of worlds) {
    if (world !== undefined) {
      valid.set(id, world);
    }
  }
  return valid;
}

/**
 * Checks every valid level against its world: the world exists, the start host is one of its
 * hosts, and the owners and groups of the start files are users and groups of the start host.
 * The player's own account cannot be named (ADR 0019); files in `~` belong to the player by
 * default. A level whose world file has problems is not checked.
 */
function levelWorldProblems(
  levels: ReadonlyMap<string, LevelEntry>,
  worlds: ReadonlyMap<string, WorldEntry>,
  chaptersFile: string,
): ContentProblem[] {
  const problems: ContentProblem[] = [];
  for (const { file, level, source } of levels.values()) {
    if (level === undefined) {
      continue;
    }
    problems.push(
      ...worldStartProblems(
        { file, source, what: "level", idPath: ["id"] },
        level,
        worlds,
        chaptersFile,
      ),
    );
  }
  return problems;
}

/** Where a level or the playground lies, for the problems of its world and start. */
interface StartFile {
  readonly file: string;
  readonly source: YamlSource | undefined;
  /** What the file holds, for messages: "level" or "playground". */
  readonly what: string;
  /** Where a missing standard world is reported. */
  readonly idPath: readonly PropertyKey[];
}

/**
 * Checks a level or the playground against its world: the world exists, and if its file is
 * valid, the start host and the owners and groups of the start files (see `startProblems`).
 */
function worldStartProblems(
  { file, source, what, idPath }: StartFile,
  { world, start }: { readonly world?: string; readonly start: LevelStart },
  worlds: ReadonlyMap<string, WorldEntry>,
  chaptersFile: string,
): ContentProblem[] {
  const folder = chaptersFile.slice(0, chaptersFile.lastIndexOf("/") + 1);
  const id = world ?? DEFAULT_WORLD_ID;
  const entry = worlds.get(id);
  if (entry === undefined) {
    return [
      world === undefined
        ? located(
            file,
            source,
            idPath,
            `the ${what} uses the standard world "${id}", which does not exist (no file ${folder}worlds/${id}.yaml)`,
          )
        : located(
            file,
            source,
            ["world"],
            `there is no world "${id}" (no file ${folder}worlds/${id}.yaml)`,
          ),
    ];
  }
  return entry.world === undefined ? [] : startProblems(file, source, start, entry.world);
}

/** Checks the start host and the owners and groups of the start files. */
function startProblems(
  file: string,
  source: YamlSource | undefined,
  start: LevelStart,
  world: BaseWorld,
): ContentProblem[] {
  const hostName = start.host;
  const host =
    hostName === undefined
      ? world.hosts[0]
      : world.hosts.find((candidate) => candidate.name === hostName);
  if (host === undefined) {
    return [
      located(
        file,
        source,
        ["start", "host"],
        `the world "${world.id}" has no host "${hostName ?? ""}"`,
      ),
    ];
  }
  const problems: ContentProblem[] = [];
  const users = new Set(host.users.map((user) => user.name));
  const groups = new Set(host.groups.map((group) => group.name));
  for (const entry of start.files) {
    const path = ["start", "files", entry.kind === "directory" ? `${entry.path}/` : entry.path];
    if (entry.owner !== undefined && !users.has(entry.owner)) {
      problems.push(
        located(
          file,
          source,
          path,
          `the owner "${entry.owner}" is no user of the host "${host.name}"`,
        ),
      );
    }
    if (entry.group !== undefined && !groups.has(entry.group)) {
      problems.push(
        located(
          file,
          source,
          path,
          `the group "${entry.group}" is no group of the host "${host.name}"`,
        ),
      );
    }
  }
  return problems;
}

/** The catalogs read for one level or for the UI. */
interface CatalogsRead<Complete, Partial> {
  readonly mandatory: Map<MandatoryLanguage, Complete>;
  readonly extra: Map<string, Partial>;
  /** The sources of the valid catalogs by language, for checks across files. */
  readonly sources: Map<string, YamlSource>;
  /** Every language given, also those whose file has problems. */
  readonly given: Set<string>;
}

function emptyCatalogsRead<Complete, Partial>(): CatalogsRead<Complete, Partial> {
  return { mandatory: new Map(), extra: new Map(), sources: new Map(), given: new Set() };
}

/**
 * Reads the level catalogs and checks them against the level folders: each lies in the folder
 * of an existing level, is named after its language and is given once; every level has an
 * English and a German catalog. Returns the catalogs of every level whose mandatory catalogs
 * are valid.
 */
function readLevelCatalogs(
  files: readonly ContentFile[],
  levels: ReadonlyMap<string, LevelEntry>,
  problems: ContentProblem[],
): Map<string, LevelCatalogs> {
  const read = new Map<string, CatalogsRead<LevelCatalog, PartialLevelCatalog>>();
  for (const { file, text } of files) {
    const match = LEVEL_CATALOG_FILE_PATTERN.exec(file);
    const folder = match?.[1];
    const language = match?.[2];
    if (folder === undefined || language === undefined) {
      problems.push(
        fileProblem(
          file,
          "a level catalog must lie in the folder of its level, for example " +
            "content/levels/first-steps/de.yaml",
        ),
      );
      continue;
    }
    if (!levels.has(folder)) {
      problems.push(
        fileProblem(
          file,
          `there is no level "${folder}" for this catalog (no file levels/${folder}/level.yaml)`,
        ),
      );
      continue;
    }
    const catalogs = read.get(folder) ?? emptyCatalogsRead();
    read.set(folder, catalogs);
    const level = levels.get(folder)?.level;
    readCatalog(catalogs, { file, text }, language, problems, {
      complete: levelCatalogSchema,
      partial: partialLevelCatalogSchema,
      twice: `the ${language} catalog of the level "${folder}" is given twice`,
      checkTexts: (catalog, source) => levelCatalogTextProblems(source, catalog, language, level),
    });
  }

  const complete = new Map<string, LevelCatalogs>();
  for (const entry of levels.values()) {
    const catalogs = read.get(entry.folder) ?? emptyCatalogsRead();
    for (const language of missingLanguages(catalogs)) {
      problems.push(
        fileProblem(
          entry.file.replace(/level\.yaml$/u, `${language}.yaml`),
          `the ${LANGUAGE_NAMES[language]} catalog is missing: every level needs ` +
            MANDATORY_LANGUAGES.map((code) => `${code}.yaml`).join(" and "),
        ),
      );
    }
    if (entry.level !== undefined && entry.source !== undefined) {
      problems.push(
        ...levelCompletenessProblems(entry.level, entry.source, checkedCatalogs(catalogs)),
      );
    }
    const built = toCatalogs(catalogs);
    if (built !== undefined) {
      complete.set(entry.folder, built);
    }
  }
  return complete;
}

/**
 * Reads the UI catalogs: each lies in a `ui` folder, is named after its language and is given
 * once; English and German exist. A missing one is reported at the file where it belongs, in
 * the folder of `chaptersFile`. The catalogs are `undefined` if a mandatory catalog is missing
 * or broken; the sources of the valid catalogs by language serve the checks across files.
 */
function readUiCatalogs(
  files: readonly ContentFile[],
  chaptersFile: string,
  problems: ContentProblem[],
): {
  readonly catalogs: UiCatalogs | undefined;
  readonly sources: ReadonlyMap<string, YamlSource>;
} {
  const catalogs = emptyCatalogsRead<UiCatalog, UiCatalog>();
  for (const { file, text } of files) {
    const language = UI_CATALOG_FILE_PATTERN.exec(file)?.[1];
    if (language === undefined) {
      problems.push(
        fileProblem(file, "a UI catalog must lie in the ui folder, for example content/ui/de.yaml"),
      );
      continue;
    }
    readCatalog(catalogs, { file, text }, language, problems, {
      complete: uiCatalogSchema,
      partial: uiCatalogSchema,
      twice: `the ${language} UI catalog is given twice`,
      checkTexts: (catalog, source) => uiCatalogTextProblems(source, catalog, language),
    });
  }
  const folder = chaptersFile.slice(0, chaptersFile.lastIndexOf("/") + 1);
  for (const language of missingLanguages(catalogs)) {
    problems.push(
      fileProblem(
        `${folder}ui/${language}.yaml`,
        `the ${LANGUAGE_NAMES[language]} UI catalog is missing: the game needs ` +
          MANDATORY_LANGUAGES.map((code) => `ui/${code}.yaml`).join(" and "),
      ),
    );
  }
  problems.push(...uiCompletenessProblems(checkedCatalogs(catalogs)));
  return { catalogs: toCatalogs(catalogs), sources: catalogs.sources };
}

/** The valid catalogs read, with their sources, for the completeness checks. */
function checkedCatalogs<Complete, Partial>(
  catalogs: CatalogsRead<Complete, Partial>,
): CheckedCatalogs<Complete, Partial> {
  const checked = <T>(language: string, value: T | undefined): CheckedCatalog<T>[] => {
    const source = catalogs.sources.get(language);
    return value === undefined || source === undefined ? [] : [{ language, value, source }];
  };
  const [en] = checked("en", catalogs.mandatory.get("en"));
  const [de] = checked("de", catalogs.mandatory.get("de"));
  return {
    ...(en === undefined ? {} : { en }),
    ...(de === undefined ? {} : { de }),
    extra: [...catalogs.extra].flatMap(([language, value]) => checked(language, value)),
  };
}

/** How to read the catalogs of one kind. */
interface CatalogKind<Complete, Partial> {
  /** Schema of an English or German catalog. */
  readonly complete: z.ZodType<Complete>;
  /** Schema of a catalog of a further language. */
  readonly partial: z.ZodType<Partial>;
  /** The problem of a language given twice. */
  readonly twice: string;
  /** Checks the texts of a catalog that passed its schema (ICU MessageFormat, markup). */
  readonly checkTexts: (catalog: Complete | Partial, source: YamlSource) => ContentProblem[];
}

/** Reads one catalog file into `catalogs`, after checking its name and that it is new. */
function readCatalog<Complete, Partial>(
  catalogs: CatalogsRead<Complete, Partial>,
  { file, text }: ContentFile,
  language: string,
  problems: ContentProblem[],
  kind: CatalogKind<Complete, Partial>,
): void {
  if (!LANGUAGE_PATTERN.test(language)) {
    problems.push(
      fileProblem(
        file,
        `"${language}.yaml" is not named after a language: a catalog is named after its ` +
          "language code, for example de.yaml, en.yaml or pt-br.yaml",
      ),
    );
    return;
  }
  if (catalogs.given.has(language)) {
    problems.push(fileProblem(file, kind.twice));
    return;
  }
  catalogs.given.add(language);
  if (textLocale(language) === undefined) {
    problems.push(
      fileProblem(
        file,
        `"${language}" is not a language that the game can format texts in (plurals and ` +
          "numbers): use an ISO 639 language code",
      ),
    );
    return;
  }
  if (isMandatoryLanguage(language)) {
    const read = readCatalogFile(kind.complete, kind.checkTexts, { file, text }, problems);
    if (read !== undefined) {
      catalogs.mandatory.set(language, read.value);
      catalogs.sources.set(language, read.source);
    }
  } else {
    const read = readCatalogFile(kind.partial, kind.checkTexts, { file, text }, problems);
    if (read !== undefined) {
      catalogs.extra.set(language, read.value);
      catalogs.sources.set(language, read.source);
    }
  }
}

/**
 * Reads a catalog file with a schema and checks its texts; returns it and its source if it has
 * no problems.
 */
function readCatalogFile<T>(
  schema: z.ZodType<T>,
  checkTexts: (catalog: T, source: YamlSource) => ContentProblem[],
  { file, text }: ContentFile,
  problems: ContentProblem[],
): { readonly value: T; readonly source: YamlSource } | undefined {
  const { result, source } = readYaml(schema, file, text);
  if (!result.ok || source === undefined) {
    problems.push(...(result.ok ? [] : result.problems));
    return undefined;
  }
  const textProblems = checkTexts(result.value, source);
  problems.push(...textProblems);
  return textProblems.length === 0 ? { value: result.value, source } : undefined;
}

/** The mandatory languages without a catalog file. */
function missingLanguages(catalogs: CatalogsRead<unknown, unknown>): MandatoryLanguage[] {
  return MANDATORY_LANGUAGES.filter((language) => !catalogs.given.has(language));
}

/** The catalogs read, or `undefined` if a mandatory one is missing or broken. */
function toCatalogs<Complete, Partial>(
  catalogs: CatalogsRead<Complete, Partial>,
): Catalogs<Complete, Partial> | undefined {
  const en = catalogs.mandatory.get("en");
  const de = catalogs.mandatory.get("de");
  return en === undefined || de === undefined ? undefined : { en, de, extra: catalogs.extra };
}

/**
 * Checks the chapters against the level folders: every listed level exists, no level is
 * listed twice, every level is listed.
 */
function chapterProblems(
  chapters: readonly Chapter[],
  chaptersFile: string,
  chaptersSource: YamlSource | undefined,
  levels: ReadonlyMap<string, LevelEntry>,
): ContentProblem[] {
  const problems: ContentProblem[] = [];
  const chapterOf = new Map<string, string>();
  chapters.forEach((chapter, chapterIndex) => {
    chapter.levels.forEach((id, levelIndex) => {
      const path = ["chapters", chapterIndex, "levels", levelIndex];
      const earlier = chapterOf.get(id);
      if (earlier !== undefined) {
        problems.push(
          located(
            chaptersFile,
            chaptersSource,
            path,
            `the level "${id}" is already in chapter "${earlier}"`,
          ),
        );
        return;
      }
      chapterOf.set(id, chapter.id);
      if (!levels.has(id)) {
        problems.push(
          located(
            chaptersFile,
            chaptersSource,
            path,
            `there is no level "${id}" (no file levels/${id}/level.yaml)`,
          ),
        );
      }
    });
  });
  for (const entry of levels.values()) {
    if (!chapterOf.has(entry.folder)) {
      problems.push(
        located(entry.file, entry.source, ["id"], `the level is in no chapter of ${chaptersFile}`),
      );
    }
  }
  return problems;
}

/** The UI text key of a chapter's title (ADR 0099). */
export function chapterTitleKey(chapterId: string): string {
  return `${CHAPTER_TITLE_GROUP}.${chapterId}`;
}

/** The group of the UI catalogs that holds the chapter titles by chapter ID. */
const CHAPTER_TITLE_GROUP = "chapters";

/** The UI text key of a rank's name (ADR 0118). */
export function rankNameKey(rankId: string): string {
  return `${RANK_NAME_GROUP}.${rankId}`;
}

/** The group of the UI catalogs that holds the rank names by rank ID. */
const RANK_NAME_GROUP = "ranks";

/** The UI text key of the story moment of a promotion to the rank `rankId` (ADR 0120). */
export function promotionTextKey(rankId: string): string {
  return `${PROMOTION_TEXT_GROUP}.${rankId}`;
}

/** The group of the UI catalogs that holds the text of every promotion by the rank's ID. */
const PROMOTION_TEXT_GROUP = "promotions";

/** The UI text key of an achievement's text `field`, `title` or `description` (ADR 0119). */
export function achievementTextKey(achievementId: string, field: AchievementTextField): string {
  return `${ACHIEVEMENT_TEXT_GROUP}.${achievementId}.${field}`;
}

/** The texts of an achievement in the UI catalogs. */
export type AchievementTextField = "title" | "description";

const ACHIEVEMENT_TEXT_FIELDS: readonly AchievementTextField[] = ["title", "description"];

/** The group of the UI catalogs that holds the texts of the achievements by achievement ID. */
const ACHIEVEMENT_TEXT_GROUP = "achievements";

/** The texts of the playground in the UI catalogs (ADR 0165). */
export type PlaygroundTextField = "title" | "intro";

const PLAYGROUND_TEXT_FIELDS: readonly PlaygroundTextField[] = ["title", "intro"];

/** The group of the UI catalogs that holds the texts of the playground. */
const PLAYGROUND_TEXT_GROUP = "playground";

/** The UI text key of the playground's text `field`, `title` or `intro` (ADR 0165). */
export function playgroundTextKey(field: PlaygroundTextField): string {
  return `${PLAYGROUND_TEXT_GROUP}.${field}`;
}

/**
 * The groups of the UI catalogs whose texts belong to the content, not to the UI's code: the
 * chapter titles, the rank names, the texts of the promotions, the texts of the achievements
 * and the texts of the playground.
 */
export const CONTENT_TEXT_GROUPS: readonly string[] = [
  CHAPTER_TITLE_GROUP,
  RANK_NAME_GROUP,
  PROMOTION_TEXT_GROUP,
  ACHIEVEMENT_TEXT_GROUP,
  PLAYGROUND_TEXT_GROUP,
];

/**
 * Checks the playground's texts in the English UI catalog (ADR 0165): it has a title and an
 * intro, and the group holds nothing else. The completeness checks of the UI catalogs carry this
 * over to German and further languages.
 */
function playgroundTextProblems(
  english: UiCatalog,
  englishSource: YamlSource | undefined,
  playground: ContentFile,
): ContentProblem[] {
  const problems: ContentProblem[] = [];
  for (const field of PLAYGROUND_TEXT_FIELDS) {
    const key = playgroundTextKey(field);
    if (!english.has(key)) {
      problems.push(
        fileProblem(
          playground.file,
          `the playground has no ${field}: the UI catalog ui/en.yaml needs "${key}"`,
        ),
      );
    }
  }
  if (englishSource === undefined) {
    return problems;
  }
  const reported = new Set<string>();
  for (const key of english.keys()) {
    const [group, field = "", ...rest] = key.split(".");
    if (group !== PLAYGROUND_TEXT_GROUP) {
      continue;
    }
    const known = (PLAYGROUND_TEXT_FIELDS as readonly string[]).includes(field);
    const path = [group, field];
    if (reported.has(field)) {
      continue;
    }
    if (!known) {
      reported.add(field);
      problems.push(
        sourceProblem(
          englishSource,
          path,
          `the playground's texts are only ${PLAYGROUND_TEXT_FIELDS.join(" and ")}`,
        ),
      );
    } else if (rest.length > 0) {
      reported.add(field);
      problems.push(
        sourceProblem(
          englishSource,
          path,
          `the playground's ${field} is a text, not a group of texts`,
        ),
      );
    }
  }
  return problems;
}

/**
 * Checks that every command of a `command_used` condition has an entry in the handbook (ADR
 * 0119): the handbook's content test runs every entry in the engine, so the command exists, and
 * the player can read about it.
 */
function achievementCommandProblems(
  achievements: readonly Achievement[],
  progressionFile: string,
  progressionSource: YamlSource | undefined,
  commands: HandbookCommands,
  handbookFile: string,
): ContentProblem[] {
  const known = new Set(commands.commands.map((entry) => entry.command));
  return achievements.flatMap((achievement, index) =>
    achievement.when.kind === "command_used" && !known.has(achievement.when.command)
      ? [
          located(
            progressionFile,
            progressionSource,
            ["achievements", index, "when", "command_used"],
            `the handbook has no entry for the command "${achievement.when.command}" (add it to ${handbookFile})`,
          ),
        ]
      : [],
  );
}

/**
 * A group of UI texts that holds one text for each ID that a content file lists, or with
 * `fields` one group of texts per ID with exactly those texts.
 */
interface ContentTextGroup {
  /** The group's name, the first part of its keys. */
  readonly group: string;
  /**
   * What one entry of the group is, for messages, for example "a chapter title" or "an
   * achievement's texts".
   */
  readonly text: string;
  /** What an ID has in the group without `fields`, for messages, for example "title". */
  readonly noun: string;
  /** What an ID names, for messages, for example "chapter". */
  readonly what: string;
  /** The texts that every ID has, such as `title` and `description`; none for a single text. */
  readonly fields?: readonly string[];
  /** The IDs with the path of each in the content file. */
  readonly ids: readonly (readonly [string, readonly PropertyKey[]])[];
  /** The content file that lists the IDs, and its source if it could be read. */
  readonly file: string;
  readonly source: YamlSource | undefined;
}

/**
 * Checks a group of content texts against the IDs that a content file lists (ADR 0099, ADR
 * 0118, ADR 0119): every ID has its text, or each of its `fields`, in the English UI catalog,
 * and every text of the group there belongs to an ID and has the right shape. Each wrong entry
 * is reported once. The completeness checks of the UI catalogs carry this over to German and
 * further languages.
 */
function contentTextProblems(
  { group, text, noun, what, fields, ids, file, source }: ContentTextGroup,
  english: UiCatalog,
  englishSource: YamlSource | undefined,
): ContentProblem[] {
  const problems: ContentProblem[] = [];
  for (const [id, path] of ids) {
    const needed: readonly (readonly [string, string])[] =
      fields === undefined
        ? [[noun, `${group}.${id}`]]
        : fields.map((field) => [field, `${group}.${id}.${field}`]);
    for (const [name, key] of needed) {
      if (!english.has(key)) {
        problems.push(
          located(
            file,
            source,
            path,
            `the ${what} "${id}" has no ${name}: the UI catalog ui/en.yaml needs "${key}"`,
          ),
        );
      }
    }
  }
  if (englishSource === undefined) {
    return problems;
  }
  const known = new Set(ids.map(([id]) => id));
  const reported = new Set<string>();
  const report = (path: readonly string[], message: string) => {
    const at = path.join(".");
    if (!reported.has(at)) {
      reported.add(at);
      problems.push(sourceProblem(englishSource, path, message));
    }
  };
  for (const key of english.keys()) {
    const path = key.split(".");
    const [first, id = "", field = ""] = path;
    if (first !== group) {
      continue;
    }
    if (!known.has(id)) {
      report(path.slice(0, 2), `there is no ${what} "${id}" in ${file}`);
    } else if (fields === undefined) {
      if (path.length > 2) {
        report(path.slice(0, 2), `${text} is a text, not a group of texts`);
      }
    } else if (path.length === 2) {
      report(path, `${text} are a group of the texts ${fields.join(" and ")}, not one text`);
    } else if (!fields.includes(field)) {
      report(path.slice(0, 3), `${text} are only ${fields.join(" and ")}`);
    } else if (path.length > 3) {
      report(path.slice(0, 3), `the ${field} of the ${what} is a text, not a group of texts`);
    }
  }
  return problems;
}

/**
 * Checks the promotions of the chapters against the ranks (ADR 0118): every promotion is a rank
 * other than the first, and each promotes to a higher rank than the promotions of the chapters
 * before it.
 */
function promotionProblems(
  chapters: readonly Chapter[],
  chaptersFile: string,
  chaptersSource: YamlSource | undefined,
  ranks: readonly string[],
  progressionFile: string,
): ContentProblem[] {
  const problems: ContentProblem[] = [];
  let highest = 0;
  let highestChapter: string | undefined;
  chapters.forEach((chapter, index) => {
    if (chapter.promotion === undefined) {
      return;
    }
    const path = ["chapters", index, "promotion"];
    const rank = ranks.indexOf(chapter.promotion);
    if (rank === -1) {
      problems.push(
        located(
          chaptersFile,
          chaptersSource,
          path,
          `there is no rank "${chapter.promotion}" in ${progressionFile}`,
        ),
      );
    } else if (rank === 0) {
      problems.push(
        located(
          chaptersFile,
          chaptersSource,
          path,
          `a chapter cannot promote to the first rank "${chapter.promotion}": every game starts there`,
        ),
      );
    } else if (rank <= highest && highestChapter !== undefined) {
      problems.push(
        located(
          chaptersFile,
          chaptersSource,
          path,
          `the rank "${chapter.promotion}" must be higher than the rank "${String(ranks[highest])}" that the earlier chapter "${highestChapter}" promotes to`,
        ),
      );
    } else {
      highest = rank;
      highestChapter = chapter.id;
    }
  });
  return problems;
}

/** A problem at the data at `path`, or at the file's start if the file could not be read. */
function located(
  file: string,
  source: YamlSource | undefined,
  path: readonly PropertyKey[],
  message: string,
): ContentProblem {
  return source === undefined ? fileProblem(file, message) : sourceProblem(source, path, message);
}

/** A problem with a whole file, located at its start. */
function fileProblem(file: string, message: string): ContentProblem {
  return { file, line: 1, column: 1, path: "", message };
}
