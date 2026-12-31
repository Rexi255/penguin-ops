// Public API of the engine package.
export { withAccountFiles } from "./accounts";
export {
  type CharacterDeviceNode,
  type DirectoryNode,
  type FileNode,
  type FsNode,
  type HardLinks,
  type NodeAttributes,
  isValidEntryName,
  isValidMode,
  MAX_MODE,
  type SymlinkNode,
} from "./fs-node";
export {
  BUILTIN_USAGE_STATUS,
  type BuiltinDefinition,
  builtinError,
  type BuiltinInvocation,
  type BuiltinOptionParse,
  defineBuiltin,
  parseBuiltinOptions,
} from "./builtins";
export { legalNumber, toCInt } from "./bash-number";
export { type Clock, createGameClock, type GameClock } from "./clock";
export { cd, clear, COMMANDS, echo, history, ls, pwd, whoami } from "./commands";
export {
  type CommandDefinition,
  type CommandInvocation,
  createCommandLookup,
  defineCommand,
  type RegisteredCommand,
} from "./command-registry";
export { type CalendarTime, utcCalendarTime } from "./calendar";
export { compareNames } from "./collation";
export {
  complete,
  type Completion,
  type CompletionMatch,
  COMPLETION_QUERY_ITEMS,
  completionQuestion,
  type CompletionRequest,
  formatCompletionList,
} from "./completion";
export { displayWidth } from "./display-width";
export {
  FILE_SYSTEM_BLOCK_SIZE,
  type FileStatus,
  fileStatus,
  fileTypeLetter,
  modeString,
  STAT_BLOCK_SIZE,
} from "./file-status";
export { type Credentials } from "./credentials";
export {
  type AssignmentExpansion,
  expandAssignment,
  type ExpansionError,
  expandWords,
  type UnsupportedParameter,
  type WordsExpansion,
} from "./expand";
export {
  type DirectoryEntry,
  type DirectoryOpenResult,
  openDirectory,
  type OpenedForReading,
  openForReading,
  type ReadOpenResult,
} from "./fs-read";
export {
  type FileWrite,
  writeFile,
  type WriteError,
  type WriteMode,
  type WriteResult,
} from "./fs-write";
export { createHardLink, createSymlink, type LinkError, type LinkResult } from "./fs-link";
export {
  addHistoryEntry,
  applyHistorySize,
  clearHistory,
  EMPTY_HISTORY,
  type History,
  type HistoryControl,
  type HistoryEntry,
  historyControl,
  recordHistory,
  removeHistoryRange,
  stifleHistory,
} from "./history";
export {
  acceptHistoryLine,
  AT_NEW_LINE,
  type HistoryNavigation,
  type HistoryStep,
  nextHistory,
  previousHistory,
} from "./history-navigation";
export {
  answerEditor,
  editorKey,
  type EditorNotice,
  type EditorOpening,
  type EditorReply,
  type EditorRequest,
  type EditorSession,
  type EditorSize,
  type EditorState,
  type EditorStep,
  openEditor,
  typeInEditor,
} from "./editor";
export { MAX_TEXT_LENGTH } from "./limits";
export { type EditorRow, type EditorSegment, type EditorView, editorView } from "./editor-view";
export { type Gid, MAX_ID, toGid, toUid, type Uid } from "./ids";
export {
  type ChildCommand,
  type ChildResult,
  type CommandContext,
  type CommandDiscard,
  type CommandExit,
  type CommandLookup,
  type CommandNotice,
  type CommandNotSimulated,
  type ComplexPatternNotSimulated,
  type EndlessCommandNotSimulated,
  type ShellNotSimulated,
  type CommandResult,
  type CommandStop,
  type CommandTerminal,
  type InvalidUtf8NotSimulated,
  type LargeOutputNotSimulated,
  type OpenFile,
  type OptionNotSimulated,
  type OutputFile,
  type OutputStream,
  type FullScreenProgram,
  type LastShellNotSimulated,
  runScript,
  type ScriptResult,
  type ScriptRun,
  type ShellCommand,
  type ShellEvent,
  type StandardInput,
  type ShellAccess,
  type ShellScript,
  type Terminal,
  type TerminalInputNotSimulated,
  TIME_PER_INPUT,
  type TypedInput,
  type UnsupportedExecution,
  type VariableNotSimulated,
  type WaitingFor,
} from "./interpreter";
export {
  type ControlOperator,
  type ControlToken,
  lex,
  type LexError,
  type LexResult,
  type MissingInput,
  type NewlineToken,
  type ParameterPart,
  type RedirectionOperator,
  type RedirectionToken,
  type TextPart,
  type TildePart,
  type Token,
  type UnsupportedFeature,
  type WordPart,
  type WordToken,
} from "./lexer";
export { lookup, type LookupError, lookupLink, type LookupResult } from "./lookup";
export {
  type OptionArgument,
  type OptionError,
  optionErrorMessage,
  type OptionOrder,
  type OptionParseResult,
  type OptionSpec,
  type OptionSyntax,
  type ParsedOption,
  parseOptions,
  tryHelpMessage,
  validateOptionSpecs,
} from "./options";
export {
  type AndOrList,
  type AndOrOperator,
  type AndOrPart,
  type ArithmeticCommand,
  type ArithmeticForCommand,
  type Assignment,
  type CaseClause,
  type CaseCommand,
  type Command,
  type CompoundCommand,
  type Expression,
  type ForCommand,
  type FunctionDefinition,
  type GroupCommand,
  type IfCommand,
  parse,
  type ParseError,
  type ParseMissingInput,
  type ParseOptions,
  type ParseResult,
  type Pipeline,
  type Redirection,
  type Script,
  type SimpleCommand,
  type SupportedRedirectionOperator,
  type UnsupportedSyntax,
  type WhileCommand,
  type Word,
} from "./parser";
export {
  fileLines,
  openPager,
  type PagerFile,
  pagerKey,
  type PagerMode,
  type PagerNotice,
  type PagerRow,
  type PagerSegment,
  type PagerSize,
  type PagerState,
  type PagerView,
  pagerView,
  shortPrompt,
} from "./pager";
export { joinAbsolute, type PathParts, splitPath } from "./path";
export { type Access, hasPermission } from "./permissions";
export {
  CONTINUATION_PROMPT,
  INTERRUPT_EXIT_STATUS,
  interruptInput,
  primaryPrompt,
  type PromptParts,
  promptText,
} from "./prompt";
export { localeQuote, shellQuote, shellQuoteAlways } from "./quote";
export { createRandom, type RandomGenerator } from "./random";
export {
  checkRule,
  evaluateRule,
  GAME_OUTPUT_KINDS,
  type GameOutputKind,
  gameOutputKinds,
  InvalidRuleError,
  type Rule,
  type RuleContext,
  terminalOutput,
} from "./rules";
export {
  INTERACTIVE_SOURCE,
  type ShellSource,
  type ShellSyntaxError,
  syntaxErrorMessage,
} from "./shell-source";
export {
  createSession,
  DEFAULT_IFS,
  type Session,
  setVariable,
  TERMINAL_TYPE,
  userAtHost,
} from "./session";
export { decodeUtf8, encodeCodePoint, encodeUtf8, isScalarValue } from "./utf8";
export {
  createWorld,
  findGroup,
  findGroupByGid,
  findHost,
  findUser,
  findUserByUid,
  type Group,
  groupIdsOf,
  type Host,
  InvalidWorldError,
  replaceHostRoot,
  type User,
  type World,
} from "./world";
export {
  buildWorld,
  type GroupSpec,
  type HostSpec,
  type NodeSpec,
  type UserSpec,
  type WorldSpec,
} from "./world-builder";
