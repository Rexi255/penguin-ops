import type { Achievement, Chapter, Level } from "@penguin-ops/content";
import { describe, expect, test } from "vitest";

import {
  achievementsInContent,
  addCommandsUsed,
  conditionHolds,
  type GameStats,
  gameStats,
  unlockAchievements,
} from "./achievements";
import type { XpTicket } from "./progression";
import type { AchievementRecord } from "./save-game";

/** A level `id` with 100 XP and the extra goals `goals`, each worth 10 XP. */
function level(id: string, goals: readonly string[] = []): Level {
  return {
    format: 1,
    id,
    kind: "main",
    teaches: ["ls"],
    xp: 100,
    start: { cwd: "~", files: [] },
    goal: { kind: "cwd_is", path: "~" },
    tips: [],
    extraGoals: goals.map((goal) => ({ id: goal, when: { kind: "cwd_is", path: "/" }, xp: 10 })),
    mails: [],
    solutions: [["cd"]],
  };
}

const CONTENT = {
  chapters: [
    { id: "one", levels: ["a"] },
    { id: "two", levels: ["b", "c"] },
  ] satisfies Chapter[],
  levels: new Map([
    ["a", level("a", ["fast", "pipe"])],
    ["b", level("b", ["neat"])],
    ["c", level("c")],
  ]),
};

function ticket(levelId: string, solved: boolean, reachedExtraGoals: string[] = []): XpTicket {
  return { level: levelId, solved, reachedExtraGoals };
}

const NO_STATS: GameStats = {
  ticketsSolved: 0,
  extraGoalsReached: 0,
  chaptersCompleted: 0,
  xp: 0,
  commandsUsed: new Set(),
};

const T0 = 1_767_225_600_000;
const T1 = T0 + 60_000;

describe("gameStats", () => {
  test("is all zero for a new game", () => {
    expect(gameStats(CONTENT, [ticket("a", false)], [])).toEqual(NO_STATS);
  });

  test("counts solved tickets, reached extra goals, completed chapters, XP and commands", () => {
    expect(
      gameStats(
        CONTENT,
        [ticket("a", true, ["pipe", "fast"]), ticket("b", true, ["neat"]), ticket("c", false)],
        ["ls", "cd", "ls"],
      ),
    ).toEqual({
      ticketsSolved: 2,
      extraGoalsReached: 3,
      chaptersCompleted: 1,
      xp: 230,
      commandsUsed: new Set(["ls", "cd"]),
    });
  });

  test("ignores tickets and extra goals that the content does not have", () => {
    expect(
      gameStats(CONTENT, [ticket("a", false, ["gone"]), ticket("x", true, ["fast"])], []),
    ).toMatchObject({ ticketsSolved: 1, extraGoalsReached: 0, chaptersCompleted: 0, xp: 0 });
  });
});

describe("conditionHolds", () => {
  const stats: GameStats = {
    ticketsSolved: 3,
    extraGoalsReached: 2,
    chaptersCompleted: 1,
    xp: 320,
    commandsUsed: new Set(["cat"]),
  };

  test.each([
    [{ kind: "tickets_solved", count: 3 }, true],
    [{ kind: "tickets_solved", count: 4 }, false],
    [{ kind: "extra_goals_reached", count: 2 }, true],
    [{ kind: "extra_goals_reached", count: 3 }, false],
    [{ kind: "chapters_completed", count: 1 }, true],
    [{ kind: "chapters_completed", count: 2 }, false],
    [{ kind: "xp", xp: 320 }, true],
    [{ kind: "xp", xp: 321 }, false],
    [{ kind: "command_used", command: "cat" }, true],
    [{ kind: "command_used", command: "grep" }, false],
  ] satisfies [Achievement["when"], boolean][])("%o holds: %s", (condition, holds) => {
    expect(conditionHolds(condition, stats)).toBe(holds);
  });
});

describe("unlockAchievements", () => {
  const ACHIEVEMENTS: readonly Achievement[] = [
    { id: "first", when: { kind: "tickets_solved", count: 1 } },
    { id: "cat", when: { kind: "command_used", command: "cat" } },
    { id: "rich", when: { kind: "xp", xp: 1000 } },
  ];

  test("unlocks nothing while no condition holds, and keeps the same list", () => {
    const unlocked: readonly AchievementRecord[] = [];
    expect(unlockAchievements(ACHIEVEMENTS, NO_STATS, unlocked, T0)).toBe(unlocked);
  });

  test("unlocks every achievement whose condition holds at the time, in content order", () => {
    const stats = { ...NO_STATS, ticketsSolved: 1, commandsUsed: new Set(["cat"]) };
    expect(unlockAchievements(ACHIEVEMENTS, stats, [], T1)).toEqual([
      { id: "first", unlocked: T1 },
      { id: "cat", unlocked: T1 },
    ]);
  });

  test("keeps unlocked achievements with their time and adds new ones after them", () => {
    const stats = { ...NO_STATS, ticketsSolved: 1, commandsUsed: new Set(["cat"]) };
    expect(unlockAchievements(ACHIEVEMENTS, stats, [{ id: "cat", unlocked: T0 }], T1)).toEqual([
      { id: "cat", unlocked: T0 },
      { id: "first", unlocked: T1 },
    ]);
  });

  test("keeps an unlocked achievement whose condition no longer holds", () => {
    const unlocked = [{ id: "rich", unlocked: T0 }];
    expect(unlockAchievements(ACHIEVEMENTS, NO_STATS, unlocked, T1)).toBe(unlocked);
  });
});

describe("achievementsInContent", () => {
  test("drops the records of achievements the content no longer has", () => {
    const achievements: Achievement[] = [{ id: "first", when: { kind: "xp", xp: 1 } }];
    expect(
      achievementsInContent(achievements, [
        { id: "gone", unlocked: T0 },
        { id: "first", unlocked: T1 },
      ]),
    ).toEqual([{ id: "first", unlocked: T1 }]);
  });
});

describe("addCommandsUsed", () => {
  test("adds the new names at the end, each once, in their order", () => {
    expect(addCommandsUsed(["ls"], ["cd", "ls", "cat", "cd"])).toEqual(["ls", "cd", "cat"]);
  });

  test("keeps the same list when no name is new", () => {
    const used = ["ls", "cd"];
    expect(addCommandsUsed(used, ["cd"])).toBe(used);
    expect(addCommandsUsed(used, [])).toBe(used);
  });
});
