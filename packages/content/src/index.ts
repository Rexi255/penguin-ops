// Public API of the content package.
export {
  CHARACTERS,
  type CharacterId,
  DEFAULT_LEVEL_XP,
  type ExtraGoal,
  type FileSource,
  idSchema,
  LEVEL_FORMAT_VERSION,
  LEVEL_KINDS,
  type Level,
  type LevelInput,
  type LevelKind,
  type LevelMail,
  type LevelStart,
  type LevelStep,
  type LevelTip,
  levelSchema,
  MAIL_TRIGGERS,
  type MailTrigger,
  parseMode,
  RESERVED_TEXT_KEYS,
  TEXT_KEY_PATTERN,
  type StartAttributes,
  type StartEntry,
} from "./level-schema";
export { type FileAttributes, type FileEntry } from "./file-entries-schema";
export {
  type BaseWorld,
  type BaseWorldGroup,
  type BaseWorldHost,
  type BaseWorldInput,
  type BaseWorldUser,
  baseWorldSchema,
  DEFAULT_WORLD_ID,
  PLAYER_ID,
  WORLD_FORMAT_VERSION,
} from "./world-schema";
export { levelJsonSchema, playgroundJsonSchema, worldJsonSchema } from "./level-json-schema";
export { type RuleInput, rulePathSchema, ruleSchema } from "./rule-schema";
export {
  type ContentProblem,
  formatDataPath,
  formatProblem,
  type LoadResult,
  sortProblems,
} from "./content-problem";
export { loadLevel, loadYaml } from "./level-loader";
export {
  type Chapter,
  type Chapters,
  type ChaptersInput,
  CHAPTERS_FORMAT_VERSION,
  chaptersSchema,
} from "./chapters-schema";
export {
  achievementTextKey,
  type AchievementTextField,
  chapterTitleKey,
  CONTENT_TEXT_GROUPS,
  playgroundTextKey,
  type PlaygroundTextField,
  promotionTextKey,
  rankNameKey,
  type Content,
  type ContentFile,
  type ContentFiles,
  type LevelCatalogs,
  loadContent,
  type UiCatalogs,
} from "./content-loader";
export {
  type Handbook,
  type HandbookCatalog,
  type HandbookCatalogEntry,
  type HandbookCatalogs,
  type HandbookCommands,
  type HandbookEntry,
  type HandbookExampleTexts,
  type HandbookOptionTexts,
  type HandbookTexts,
  HANDBOOK_FORMAT_VERSION,
  handbookTexts,
  type PartialHandbookCatalog,
} from "./handbook";
export {
  type Achievement,
  type AchievementCondition,
  ACHIEVEMENT_CONDITIONS,
  type Progression,
  PROGRESSION_FORMAT_VERSION,
  progressionSchema,
} from "./progression-schema";
export {
  type Playground,
  PLAYGROUND_FORMAT_VERSION,
  type PlaygroundInput,
  playgroundSchema,
} from "./playground-schema";
export { CONTENT_FOLDER, sortContentFiles, type SortedContentFiles } from "./content-files";
export {
  type Catalogs,
  isMandatoryLanguage,
  LANGUAGE_NAMES,
  LANGUAGE_PATTERN,
  type LevelCatalog,
  levelCatalogSchema,
  type LevelExplanation,
  type LevelHints,
  type LevelOption,
  type MailTexts,
  MANDATORY_LANGUAGES,
  type MandatoryLanguage,
  type PartialLevelCatalog,
  partialLevelCatalogSchema,
  type UiCatalog,
  uiCatalogSchema,
} from "./catalog-schema";
export {
  parseYaml,
  type SourcePosition,
  type YamlParseResult,
  type YamlSource,
} from "./yaml-source";
export {
  type CatalogText,
  checkMessage,
  type CodeValue,
  formatMessage,
  type MessagePart,
  type MessageProblem,
  type MessageRules,
  messagePlaceholders,
  type PlaceholderUse,
  textLocale,
  type TextValue,
  type TextValues,
} from "./message";
export {
  checkText,
  formatText,
  parseMarkup,
  type RichText,
  type RichTextBlock,
  type RichTextInline,
} from "./markup";
export {
  type LevelTextOption,
  type LevelTexts,
  levelTexts,
  type MailCatalogTexts,
  type MissingTexts,
  missingTexts,
  type UiTexts,
  uiTexts,
} from "./language-fallback";
