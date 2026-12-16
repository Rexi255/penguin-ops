import type { Chapter } from "@penguin-ops/content";
import { describe, expect, test } from "vitest";

import { chapterMap } from "./chapter-map";

const CHAPTERS: readonly Chapter[] = [
  { id: "first", levels: ["a1", "a2", "a3"] },
  { id: "second", levels: ["b1", "b2"] },
  { id: "third", levels: ["c1"] },
];

const solved = (...ids: string[]): ReadonlySet<string> => new Set(ids);

describe("chapterMap", () => {
  test("has a floor per chapter in game order, only the first open in a new story game", () => {
    expect(chapterMap(CHAPTERS, "story", solved())).toEqual([
      { id: "first", open: true, progress: { solved: 0, count: 3 }, next: "a1" },
      { id: "second", open: false, progress: { solved: 0, count: 2 }, next: "b1" },
      { id: "third", open: false, progress: { solved: 0, count: 1 }, next: "c1" },
    ]);
  });

  test("opens the next floor in Story mode once a chapter is solved", () => {
    const floors = chapterMap(CHAPTERS, "story", solved("a1", "a2", "a3", "b2"));
    expect(floors.map((floor) => floor.open)).toEqual([true, true, false]);
    expect(floors[1]).toEqual({
      id: "second",
      open: true,
      progress: { solved: 1, count: 2 },
      next: "b1",
    });
  });

  test("opens every floor in Sandbox mode", () => {
    expect(chapterMap(CHAPTERS, "sandbox", solved()).map((floor) => floor.open)).toEqual([
      true,
      true,
      true,
    ]);
  });

  test("leads to the first unsolved ticket, or to the first one of a solved chapter", () => {
    const floors = chapterMap(CHAPTERS, "sandbox", solved("a1", "a3", "c1"));
    expect(floors.map((floor) => floor.next)).toEqual(["a2", "b1", "c1"]);
  });

  test("throws for a chapter without levels", () => {
    expect(() => chapterMap([{ id: "empty", levels: [] }], "sandbox", solved())).toThrow(
      'The chapter "empty" has no levels.',
    );
  });
});
