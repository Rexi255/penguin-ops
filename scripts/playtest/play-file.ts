// The play file of `npm run playtest` (ROADMAP M3.17, ADR 0128): which level the play test opens
// on the developer bench (ADR 0127), in which languages and colour scheme, as which reference
// player, and what it does there, one action after the other. It is JSON, so that it needs no
// parser of its own:
//
//   {
//     "level": "project-folders",
//     "step": "notes",
//     "languages": ["en", "de"],
//     "actions": ["ls", "mkdir relaunch", { "hint": true }, { "type": "cd pro" },
//                 { "press": "Tab" }, { "solution": 1 }, { "restart": true }]
//   }
//
// A string is an input line: it is typed into the terminal and entered.

/** The languages of the game (ADR 0012). */
export const PLAY_LANGUAGES = ["en", "de"] as const;
export type PlayLanguage = (typeof PLAY_LANGUAGES)[number];

/** The players of the developer bench: the reference players of the content tests. */
export const PLAY_PLAYERS = ["alice", "max-2"] as const;

/** The colour schemes of the settings (ADR 0111). */
export const PLAY_COLOR_SCHEMES = ["default", "retro-crt", "solarized", "high-contrast"] as const;
export type PlayColorScheme = (typeof PLAY_COLOR_SCHEMES)[number];

/** The keys an action may press: the terminal's editing keys and those of the editor `nano`. */
export const PLAY_KEYS = [
  "Tab",
  "Enter",
  "Backspace",
  "Delete",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "Home",
  "End",
  "Control+C",
  "Control+L",
  "Control+A",
  "Control+E",
  "PageUp",
  "PageDown",
  "Control+F",
  "Control+G",
  "Control+K",
  "Control+O",
  "Control+S",
  "Control+U",
  "Control+X",
  "Control+/",
  "Alt+E",
  "Alt+N",
  "Alt+U",
  "Alt+6",
  "y",
  "n",
] as const;
export type PlayKey = (typeof PLAY_KEYS)[number];

/** One thing the play test does on the bench. */
export type PlayAction =
  /** Types the line into the terminal and presses Enter. */
  | { readonly kind: "input"; readonly line: string }
  /** Types the text into the terminal without pressing Enter. */
  | { readonly kind: "type"; readonly text: string }
  /** Presses a key in the terminal. */
  | { readonly kind: "press"; readonly key: PlayKey }
  /** Shows the ticket's next hint (the bench's "Next hint"). */
  | { readonly kind: "hint" }
  /** Plays the reference solution with this number, counted from 1 (the bench's "Auto-play"). */
  | { readonly kind: "solution"; readonly number: number }
  /** Starts the ticket again at the chosen step (the bench's "Restart"). */
  | { readonly kind: "restart" };

export interface PlayFile {
  readonly level: string;
  /** The step to start at; `undefined` starts the level from the beginning. */
  readonly step: string | undefined;
  readonly languages: readonly PlayLanguage[];
  readonly player: string;
  readonly colorScheme: PlayColorScheme;
  readonly actions: readonly PlayAction[];
}

/** A play file that cannot be played; the message says what is wrong and where. */
export class PlayFileError extends Error {
  override name = "PlayFileError";
}

const FIELDS = ["level", "step", "languages", "player", "colorScheme", "actions"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function oneOf<T extends string>(
  value: unknown,
  allowed: readonly T[],
  field: string,
): T | undefined {
  if (value === undefined) {
    return undefined;
  }
  const found = allowed.find((entry) => entry === value);
  if (found === undefined) {
    throw new PlayFileError(
      `"${field}" must be one of ${allowed.map((entry) => JSON.stringify(entry)).join(", ")}`,
    );
  }
  return found;
}

function nonEmptyString(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new PlayFileError(`"${field}" must be a non-empty string`);
  }
  return value;
}

function parseLanguages(value: unknown): readonly PlayLanguage[] {
  if (value === undefined) {
    return PLAY_LANGUAGES;
  }
  if (!Array.isArray(value) || value.length === 0) {
    throw new PlayFileError(`"languages" must be a non-empty list`);
  }
  const languages = value.flatMap((entry: unknown, index) => {
    const language = oneOf(entry, PLAY_LANGUAGES, `languages[${String(index)}]`);
    return language === undefined ? [] : [language];
  });
  if (new Set(languages).size !== languages.length) {
    throw new PlayFileError(`"languages" names a language twice`);
  }
  return languages;
}

function parseAction(value: unknown, index: number): PlayAction {
  const where = `actions[${String(index)}]`;
  if (typeof value === "string") {
    if (value.includes("\n")) {
      throw new PlayFileError(`${where} is an input line and must not contain a line break`);
    }
    return { kind: "input", line: value };
  }
  if (!isRecord(value) || Object.keys(value).length !== 1) {
    throw new PlayFileError(
      `${where} must be an input line or an object with one of "type", "press", "hint", "solution", "restart"`,
    );
  }
  const [name, argument] = Object.entries(value)[0] ?? ["", undefined];
  switch (name) {
    case "type":
      if (typeof argument !== "string" || argument === "" || argument.includes("\n")) {
        throw new PlayFileError(`${where}.type must be text without a line break`);
      }
      return { kind: "type", text: argument };
    case "press": {
      const key = oneOf(argument, PLAY_KEYS, `${where}.press`);
      if (key === undefined) {
        throw new PlayFileError(`${where}.press must name a key`);
      }
      return { kind: "press", key };
    }
    case "hint":
    case "restart":
      if (argument !== true) {
        throw new PlayFileError(`${where}.${name} must be true`);
      }
      return { kind: name };
    case "solution":
      if (typeof argument !== "number" || !Number.isInteger(argument) || argument < 1) {
        throw new PlayFileError(`${where}.solution must be a whole number from 1`);
      }
      return { kind: "solution", number: argument };
    default:
      throw new PlayFileError(`${where} has the unknown action ${JSON.stringify(name)}`);
  }
}

/** Reads the text of a play file. Throws a PlayFileError that says what is wrong. */
export function parsePlayFile(text: string): PlayFile {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new PlayFileError(`the play file is not JSON: ${reason}`);
  }
  if (!isRecord(value)) {
    throw new PlayFileError("the play file must be a JSON object");
  }
  const unknown = Object.keys(value).filter((key) => !FIELDS.includes(key));
  if (unknown.length > 0) {
    throw new PlayFileError(
      `unknown field ${JSON.stringify(unknown[0])}; the fields are ${FIELDS.join(", ")}`,
    );
  }
  const { actions } = value;
  if (!Array.isArray(actions) || actions.length === 0) {
    throw new PlayFileError(`"actions" must be a non-empty list`);
  }
  return {
    level: nonEmptyString(value["level"], "level"),
    step: value["step"] === undefined ? undefined : nonEmptyString(value["step"], "step"),
    languages: parseLanguages(value["languages"]),
    player: oneOf(value["player"], PLAY_PLAYERS, "player") ?? PLAY_PLAYERS[0],
    colorScheme: oneOf(value["colorScheme"], PLAY_COLOR_SCHEMES, "colorScheme") ?? "default",
    actions: actions.map(parseAction),
  };
}

/** A short title of an action for the transcript and the screenshot's file name. */
export function actionTitle(action: PlayAction): string {
  switch (action.kind) {
    case "input":
      return action.line === "" ? "Enter" : `${action.line} + Enter`;
    case "type":
      return `type ${action.text}`;
    case "press":
      return `press ${action.key}`;
    case "hint":
      return "next hint";
    case "solution":
      return `auto-play solution ${String(action.number)}`;
    case "restart":
      return "restart";
  }
}
