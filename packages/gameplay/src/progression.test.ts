import type { Chapter, Level } from "@penguin-ops/content";
import { describe, expect, test } from "vitest";

import {
  chapterProgress,
  completedChapters,
  gameXp,
  isChapterComplete,
  rankOf,
  ticketXp,
  type XpTicket,
} from "./progression";

/** A level `id` with `xp` and the extra goals `goals` as `[id, xp]`. */
function level(id: string, xp: number, goals: readonly (readonly [string, number])[] = []): Level {
  return {
    format: 1,
    id,
    kind: "main",
    teaches: ["ls"],
    xp,
    start: { cwd: "~", files: [] },
    goal: { kind: "cwd_is", path: "~" },
    tips: [],
    extraGoals: goals.map(([goalId, goalXp]) => ({
      id: goalId,
      when: { kind: "cwd_is", path: "/" },
      xp: goalXp,
    })),
    mails: [],
    solutions: [["cd"]],
  };
}

function ticket(levelId: string, solved: boolean, reachedExtraGoals: string[] = []): XpTicket {
  return { level: levelId, solved, reachedExtraGoals };
}

const LEVELS: ReadonlyMap<string, Level> = new Map([
  [
    "a",
    level("a", 100, [
      ["fast", 25],
      ["pipe", 50],
    ]),
  ],
  ["b", level("b", 150)],
]);

const RANKS = ["intern", "trainee", "admin", "senior-admin"];

function chapter(id: string, levels: string[], promotion?: string): Chapter {
  return { id, levels, ...(promotion === undefined ? {} : { promotion }) };
}

const CHAPTERS: readonly Chapter[] = [
  chapter("one", ["a"], "trainee"),
  chapter("two", ["b", "c"]),
  chapter("three", ["d"], "senior-admin"),
];

describe("ticketXp", () => {
  test("gives nothing for an open ticket without extra goals", () => {
    expect(ticketXp(level("x", 100), ticket("x", false))).toBe(0);
  });

  test("gives the level's XP for a solved ticket", () => {
    expect(ticketXp(level("x", 120), ticket("x", true))).toBe(120);
  });

  test("adds the bonus XP of every reached extra goal, also before the ticket is solved", () => {
    const x = level("x", 100, [
      ["fast", 25],
      ["pipe", 50],
    ]);
    expect(ticketXp(x, ticket("x", false, ["pipe"]))).toBe(50);
    expect(ticketXp(x, ticket("x", true, ["pipe", "fast"]))).toBe(175);
  });

  test("ignores an extra goal the level does not have", () => {
    expect(ticketXp(level("x", 100, [["fast", 25]]), ticket("x", true, ["gone"]))).toBe(100);
  });
});

describe("gameXp", () => {
  test("is 0 for a game without tickets", () => {
    expect(gameXp(LEVELS, [])).toBe(0);
  });

  test("adds the XP of every ticket", () => {
    expect(gameXp(LEVELS, [ticket("a", true, ["fast"]), ticket("b", true)])).toBe(275);
    expect(gameXp(LEVELS, [ticket("a", false, ["pipe"]), ticket("b", false)])).toBe(50);
  });

  test("ignores a ticket of a level the content does not have", () => {
    expect(gameXp(LEVELS, [ticket("gone", true), ticket("b", true)])).toBe(150);
  });
});

describe("isChapterComplete and completedChapters", () => {
  test("a chapter is complete when every one of its tickets is solved", () => {
    const two = chapter("two", ["b", "c"]);
    expect(isChapterComplete(two, new Set(["b"]))).toBe(false);
    expect(isChapterComplete(two, new Set(["b", "c", "a"]))).toBe(true);
  });

  test("lists the completed chapters in game order", () => {
    expect(completedChapters(CHAPTERS, new Set())).toEqual([]);
    expect(completedChapters(CHAPTERS, new Set(["d", "a"])).map(({ id }) => id)).toEqual([
      "one",
      "three",
    ]);
  });
});

describe("rankOf", () => {
  const content = { chapters: CHAPTERS, ranks: RANKS };

  test("is the first rank before any chapter is complete", () => {
    expect(rankOf(content, new Set())).toBe("intern");
    expect(rankOf(content, new Set(["b"]))).toBe("intern");
  });

  test("is the promotion of a completed chapter", () => {
    expect(rankOf(content, new Set(["a"]))).toBe("trainee");
  });

  test("stays when a completed chapter promotes to no rank", () => {
    expect(rankOf(content, new Set(["a", "b", "c"]))).toBe("trainee");
  });

  test("is the highest promotion of the completed chapters, in any order", () => {
    expect(rankOf(content, new Set(["a", "b", "c", "d"]))).toBe("senior-admin");
    // Sandbox mode: the last chapter completed first promotes at once.
    expect(rankOf(content, new Set(["d"]))).toBe("senior-admin");
  });

  test("ignores a promotion to a rank the content does not have", () => {
    expect(rankOf({ chapters: [chapter("x", ["a"], "boss")], ranks: RANKS }, new Set(["a"]))).toBe(
      "intern",
    );
  });

  test("throws for content without ranks", () => {
    expect(() => rankOf({ chapters: CHAPTERS, ranks: [] }, new Set())).toThrow(
      "the content has no rank",
    );
  });
});

describe("chapterProgress", () => {
  test("counts the solved tickets of the chapter", () => {
    const two = chapter("two", ["b", "c"]);
    expect(chapterProgress(two, new Set())).toEqual({ solved: 0, count: 2 });
    expect(chapterProgress(two, new Set(["c", "a"]))).toEqual({ solved: 1, count: 2 });
    expect(chapterProgress(two, new Set(["b", "c"]))).toEqual({ solved: 2, count: 2 });
  });
});
