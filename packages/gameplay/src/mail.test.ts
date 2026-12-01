import type { Level } from "@penguin-ops/content";
import { describe, expect, test } from "vitest";

import { deliverMails, mailsInContent, markMailRead, unreadMailCount } from "./mail";
import { GAME_START_TIME } from "./new-game";
import type { MailRecord } from "./save-game";

/** A level `id` with the mails `mails`; the other fields do not matter for mail. */
function level(id: string, mails: Level["mails"]): Level {
  return {
    format: 1,
    id,
    kind: "main",
    teaches: ["ls"],
    xp: 100,
    start: { cwd: "~", files: [] },
    goal: { kind: "cwd_is", path: "~" },
    tips: [],
    extraGoals: [],
    mails,
    solutions: [["cd"]],
  };
}

const LEVELS: ReadonlyMap<string, Level> = new Map([
  [
    "first",
    level("first", [
      { id: "thanks", on: "solved" },
      { id: "welcome", on: "opened" },
      { id: "rules", on: "opened" },
    ]),
  ],
  ["second", level("second", [{ id: "hello", on: "opened" }])],
  ["quiet", level("quiet", [])],
]);

const T0 = GAME_START_TIME;
const T1 = GAME_START_TIME + 60_000;

function mail(level: string, id: string, fields: Partial<MailRecord> = {}): MailRecord {
  return { level, mail: id, received: T0, read: false, ...fields };
}

describe("deliverMails", () => {
  test("delivers the mails of an opened ticket in the order of the level file", () => {
    expect(deliverMails(LEVELS, [{ level: "first", solved: false }], [], T0)).toEqual([
      mail("first", "welcome"),
      mail("first", "rules"),
    ]);
  });

  test("delivers the mails of a solved ticket after those of the opened one", () => {
    expect(deliverMails(LEVELS, [{ level: "first", solved: true }], [], T0)).toEqual([
      mail("first", "welcome"),
      mail("first", "rules"),
      mail("first", "thanks"),
    ]);
  });

  test("keeps the mails delivered before and adds new ones at the game time", () => {
    const before = [mail("first", "welcome", { read: true }), mail("first", "rules")];
    expect(
      deliverMails(
        LEVELS,
        [
          { level: "first", solved: true },
          { level: "second", solved: false },
        ],
        before,
        T1,
      ),
    ).toEqual([
      ...before,
      mail("first", "thanks", { received: T1 }),
      mail("second", "hello", { received: T1 }),
    ]);
  });

  test("returns the same mails when none is new", () => {
    const before = [mail("first", "welcome"), mail("first", "rules")];
    expect(deliverMails(LEVELS, [{ level: "first", solved: false }], before, T1)).toBe(before);
    const none: readonly MailRecord[] = [];
    expect(deliverMails(LEVELS, [{ level: "quiet", solved: true }], none, T1)).toBe(none);
  });

  test("ignores tickets whose level the content does not have", () => {
    expect(deliverMails(LEVELS, [{ level: "gone", solved: true }], [], T0)).toEqual([]);
  });
});

describe("markMailRead", () => {
  test("marks the one mail read", () => {
    const mails = [mail("first", "welcome"), mail("second", "welcome")];
    expect(markMailRead(mails, "second", "welcome")).toEqual([
      mail("first", "welcome"),
      mail("second", "welcome", { read: true }),
    ]);
  });

  test("returns the same mails for a read mail or one that is not there", () => {
    const mails = [mail("first", "welcome", { read: true })];
    expect(markMailRead(mails, "first", "welcome")).toBe(mails);
    expect(markMailRead(mails, "first", "rules")).toBe(mails);
  });
});

describe("unreadMailCount", () => {
  test("counts the unread mails", () => {
    expect(unreadMailCount([])).toBe(0);
    expect(
      unreadMailCount([
        mail("first", "welcome", { read: true }),
        mail("first", "rules"),
        mail("second", "hello"),
      ]),
    ).toBe(2);
  });
});

describe("mailsInContent", () => {
  test("keeps the mails of opened tickets that their level still has", () => {
    const mails = [
      mail("first", "welcome"),
      mail("first", "gone"),
      mail("second", "hello"),
      mail("gone", "welcome"),
    ];
    expect(mailsInContent(LEVELS, new Set(["first", "gone"]), mails)).toEqual([
      mail("first", "welcome"),
    ]);
  });
});
