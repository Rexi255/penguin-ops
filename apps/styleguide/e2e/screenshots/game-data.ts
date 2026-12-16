// The settings and saves that the screenshot tests hand to the desktop stub (ADR 0125). They are
// written in the stored file formats (ADR 0104, ADR 0108), like the saves of the desktop
// end-to-end tests, and fit the content: the tests check that the game reads every save.
import type { StoredFile, StoredSlot } from "@penguin-ops/ui";

/** The languages of the game (ADR 0012). */
export const LANGUAGES = ["en", "de"] as const;
export type Language = (typeof LANGUAGES)[number];

/** The colour schemes of the settings (ADR 0111). */
export const COLOR_SCHEMES = ["default", "retro-crt", "solarized", "high-contrast"] as const;
export type ColorScheme = (typeof COLOR_SCHEMES)[number];

/** The game start time of ADR 0095: 2026-01-05, 08:00 UTC. */
const GAME_START_TIME = 1_767_600_000_000;
const MINUTE = 60_000;

/**
 * The real time of every screenshot test: 2026-11-30, 18:00 UTC. The page's clock stands still at
 * it, so the play time and "last played" of a game started in a test never change.
 */
export const REAL_TIME = 1_796_061_600_000;

/** The page settings that a screenshot test chooses. */
export interface PageSettings {
  readonly language: Language;
  readonly colorScheme: ColorScheme;
  /** Glow and scanlines (ADR 0112); they need "reduce motion" off. */
  readonly effects?: boolean;
  /** The font size in percent (ADR 0110); 100 by default. */
  readonly fontSize?: number;
}

/**
 * The settings file of `settings`. "Reduce motion" is on, so that nothing moves (ADR 0110),
 * except with the effects, which it would turn off; Playwright stops the animations then.
 */
export function settingsFile({
  language,
  colorScheme,
  effects = false,
  fontSize = 100,
}: PageSettings): StoredFile {
  const file = {
    format: "penguin-ops-settings",
    version: 1,
    language,
    volumes: { master: 0, music: 0, effects: 0 },
    fullscreen: false,
    fontSize,
    colorScheme,
    effects: { glow: effects, scanlines: effects },
    reduceMotion: effects ? "off" : "on",
  };
  return { kind: "text", text: `${JSON.stringify(file, undefined, 2)}\n` };
}

function saveFile(save: Record<string, unknown>): StoredFile {
  return {
    kind: "text",
    text: `${JSON.stringify({ format: "penguin-ops-save", version: 3, ...save }, undefined, 2)}\n`,
  };
}

/** A solved ticket of `level` without hints or extra goals. */
function solvedTicket(level: string, reachedExtraGoals: readonly string[] = []) {
  return { level, solved: true, hintsShown: 0, reachedExtraGoals };
}

/** The eight tickets of chapter 0 "First day" (ADR 0157), solved. */
const FIRST_DAY_SOLVED = [
  "first-steps",
  "welcome-folder",
  "absolute-paths",
  "long-names",
  "what-did-i-do",
  "ask-for-help",
  "herbert-folder",
  "lost-checklist",
].map((level) => solvedTicket(level));

/** The mails of chapter 0, read. */
const FIRST_DAY_MAILS = [
  { level: "first-steps", mail: "welcome", received: GAME_START_TIME, read: true },
  { level: "what-did-i-do", mail: "it-rules", received: GAME_START_TIME + 40 * MINUTE, read: true },
  { level: "lost-checklist", mail: "thanks", received: GAME_START_TIME + 60 * MINUTE, read: true },
];

/** The commands that the reference solutions of chapter 0 use. */
const FIRST_DAY_COMMANDS = ["pwd", "ls", "cd", "history", "help", "hint"];

/** The tickets of chapter 1 "What others left behind" but the printer, solved. */
const LEFT_BEHIND_SOLVED = [
  "badge-office",
  "bernds-notes",
  "backup-log",
  "inventory-count",
  "hidden-files",
  "whose-folder",
  "newsletter-subscribers",
  "handover",
].map((level) => solvedTicket(level));

/** Herbert's thanks for the handover at the end of chapter 1, read. */
const HANDOVER_MAIL = {
  level: "handover",
  mail: "handover-thanks",
  received: GAME_START_TIME + 90 * MINUTE,
  read: true,
};

/**
 * The achievements (ADR 0164) that a game unlocked after solving chapters 0 and 1: their
 * tickets, `history`, `cat`, `less` and their XP.
 */
const TWO_CHAPTERS_ACHIEVEMENTS = [
  { id: "first-ticket", unlocked: GAME_START_TIME + 10 * MINUTE },
  { id: "on-the-record", unlocked: GAME_START_TIME + 40 * MINUTE },
  { id: "half-a-kilo", unlocked: GAME_START_TIME + 50 * MINUTE },
  { id: "settled-in", unlocked: GAME_START_TIME + 60 * MINUTE },
  { id: "not-a-pet", unlocked: GAME_START_TIME + 65 * MINUTE },
  { id: "routine", unlocked: GAME_START_TIME + 70 * MINUTE },
  { id: "less-is-more", unlocked: GAME_START_TIME + 75 * MINUTE },
  { id: "a-kilo", unlocked: GAME_START_TIME + 85 * MINUTE },
  { id: "getting-the-hang", unlocked: GAME_START_TIME + 90 * MINUTE },
];

/** The commands that chapter 1 adds. */
const LEFT_BEHIND_COMMANDS = ["cat", "less", "head", "tail", "wc"];

/**
 * Grace in Story mode after the first two chapters, in the multi-step ticket "project-folders"
 * with its first step done and one hint shown; one of her five mails is unread.
 */
export const STORY_SAVE = saveFile({
  playerName: "Grace Hopper",
  userName: "grace",
  mode: "story",
  gameTime: GAME_START_TIME + 95 * MINUTE,
  playTime: 5_400_000,
  lastPlayed: REAL_TIME - 26 * 60 * MINUTE,
  currentTicket: "project-folders",
  tickets: [
    ...FIRST_DAY_SOLVED,
    { level: "printer-floor2", solved: true, hintsShown: 1, reachedExtraGoals: [] },
    ...LEFT_BEHIND_SOLVED,
    {
      level: "project-folders",
      solved: false,
      checkpoint: "folders",
      hintsShown: 1,
      reachedExtraGoals: [],
    },
  ],
  mails: [
    ...FIRST_DAY_MAILS,
    {
      level: "printer-floor2",
      mail: "printer-thanks",
      received: GAME_START_TIME + 70 * MINUTE,
      read: false,
    },
    HANDOVER_MAIL,
  ],
  commandsUsed: [...FIRST_DAY_COMMANDS, ...LEFT_BEHIND_COMMANDS, "mkdir"],
  achievements: TWO_CHAPTERS_ACHIEVEMENTS,
});

/**
 * A game of Lin in `mode` before the last ticket of chapter 2 "Tidying up", "disk-full", whose
 * solution promotes the player to trainee (ADR 0132). One extra goal is reached, so the extra
 * goal of "disk-full" unlocks "Above and beyond" too, and completing the chapter "Clean desk".
 */
export function beforePromotionSave(mode: "story" | "sandbox"): StoredFile {
  return saveFile({
    playerName: "Lin Ada",
    userName: "lin",
    mode,
    gameTime: GAME_START_TIME + 140 * MINUTE,
    playTime: 7_200_000,
    lastPlayed: REAL_TIME - 60 * MINUTE,
    currentTicket: "disk-full",
    tickets: [
      ...FIRST_DAY_SOLVED,
      solvedTicket("printer-floor2"),
      ...LEFT_BEHIND_SOLVED,
      solvedTicket("project-folders", ["readme"]),
      solvedTicket("empty-folders"),
      solvedTicket("switch-backup"),
      solvedTicket("sort-scans"),
      solvedTicket("quarter-reports"),
      solvedTicket("rename-files"),
      solvedTicket("herbert-desktop"),
      { level: "disk-full", solved: false, hintsShown: 0, reachedExtraGoals: [] },
    ],
    mails:
      mode === "story"
        ? [
            ...FIRST_DAY_MAILS,
            {
              level: "printer-floor2",
              mail: "printer-thanks",
              received: GAME_START_TIME + 70 * MINUTE,
              read: true,
            },
            HANDOVER_MAIL,
          ]
        : [],
    commandsUsed: [
      ...FIRST_DAY_COMMANDS,
      ...LEFT_BEHIND_COMMANDS,
      "mkdir",
      "touch",
      "rmdir",
      "cp",
      "mv",
      "rm",
    ],
    achievements: TWO_CHAPTERS_ACHIEVEMENTS,
  });
}

/** Ada in Sandbox mode after the first ticket (the save of the desktop end-to-end tests). */
export const SANDBOX_SAVE = saveFile({
  playerName: "Ada Lovelace",
  userName: "ada",
  mode: "sandbox",
  gameTime: GAME_START_TIME + 60 * MINUTE,
  playTime: 4_500_000,
  lastPlayed: REAL_TIME - 9 * 24 * 60 * MINUTE,
  currentTicket: "project-folders",
  tickets: [
    { level: "first-steps", solved: true, hintsShown: 0, reachedExtraGoals: [] },
    {
      level: "project-folders",
      solved: false,
      checkpoint: "folders",
      hintsShown: 1,
      reachedExtraGoals: [],
    },
  ],
  mails: [],
  commandsUsed: ["pwd", "ls", "cd", "mkdir"],
  achievements: [
    { id: "first-ticket", unlocked: GAME_START_TIME + 10 * MINUTE },
    { id: "settled-in", unlocked: GAME_START_TIME + 10 * MINUTE },
  ],
});

/** A file that is no save: a slot with it as save and backup is locked as damaged. */
const BROKEN_FILE: StoredFile = { kind: "text", text: "This is not a save.\n" };

/** A slot without files. */
export const EMPTY_SLOT: StoredSlot = { save: { kind: "missing" }, backup: { kind: "missing" } };

/** Three empty slots. */
export const EMPTY_SLOTS: readonly StoredSlot[] = [EMPTY_SLOT, EMPTY_SLOT, EMPTY_SLOT];

/** A Story game, a Sandbox game and a damaged slot. */
export const FULL_SLOTS: readonly StoredSlot[] = [
  { save: STORY_SAVE, backup: { kind: "missing" } },
  { save: SANDBOX_SAVE, backup: { kind: "missing" } },
  { save: BROKEN_FILE, backup: BROKEN_FILE },
];
