// Tests of the ticket's progress (ADR 0097, ADR 0098, ADR 0100): what the game events of an input
// add up to, the step the player works on, the hints the player asked for and the reached extra
// goals.
import type { Level } from "@penguin-ops/content";
import { type GameEvent, newTicketRecord } from "@penguin-ops/gameplay";
import { describe, expect, test } from "vitest";

import { loadTestContent } from "../content/test-content";
import {
  applyGameEvents,
  HINT_COUNT,
  progressFromRecord,
  restartProgress,
  showNextHint,
  stepPosition,
  TICKET_START,
  type TicketProgress,
  ticketRecordOf,
} from "./ticket-progress";

describe("applyGameEvents", () => {
  test("starts with no step, unsolved, without messages, extra goals and hints", () => {
    expect(TICKET_START).toEqual({
      completedSteps: 0,
      solved: false,
      messages: [],
      reachedExtraGoals: [],
      hintsShown: 0,
    });
  });

  test("changes nothing without events", () => {
    expect(applyGameEvents(TICKET_START, [])).toBe(TICKET_START);
  });

  test("counts completed steps and keeps their messages in order", () => {
    const progress = applyGameEvents(TICKET_START, [
      { kind: "step-completed", step: "backup", say: "step-backup" },
      { kind: "step-completed", step: "firmware" },
    ]);
    expect(progress).toEqual({
      completedSteps: 2,
      solved: false,
      messages: [{ kind: "step", say: "step-backup" }],
      reachedExtraGoals: [],
      hintsShown: 0,
    });
  });

  test("marks the ticket solved and keeps it solved", () => {
    const solved = applyGameEvents(TICKET_START, [{ kind: "solved" }]);
    expect(solved.solved).toBe(true);
    expect(applyGameEvents(solved, [{ kind: "tip", say: "tip-late" }]).solved).toBe(true);
  });

  test("adds tips after the messages before them, across inputs", () => {
    const first = applyGameEvents(TICKET_START, [{ kind: "tip", say: "tip-moved-config" }]);
    const second = applyGameEvents(first, [
      { kind: "step-completed", step: "backup", say: "step-backup" },
      { kind: "tip", say: "tip-copied-firmware" },
    ]);
    expect(second.messages).toEqual([
      { kind: "tip", say: "tip-moved-config" },
      { kind: "step", say: "step-backup" },
      { kind: "tip", say: "tip-copied-firmware" },
    ]);
    // The earlier progress is unchanged.
    expect(first.messages).toEqual([{ kind: "tip", say: "tip-moved-config" }]);
  });

  test("keeps a reached extra goal and adds a message with its bonus XP", () => {
    const events: GameEvent[] = [{ kind: "extra-goal", id: "floor1", xp: 20 }];
    expect(applyGameEvents(TICKET_START, events)).toEqual({
      ...TICKET_START,
      reachedExtraGoals: ["floor1"],
      messages: [{ kind: "extra-goal", id: "floor1", xp: 20 }],
    });
  });

  test("keeps extra goals in the order reached, also after solving", () => {
    const first = applyGameEvents(TICKET_START, [
      { kind: "step-completed", step: "backup", say: "step-backup" },
      { kind: "extra-goal", id: "floor1", xp: 20 },
    ]);
    const second = applyGameEvents(first, [
      { kind: "solved" },
      { kind: "extra-goal", id: "careful", xp: 50 },
    ]);
    expect(second.solved).toBe(true);
    expect(second.reachedExtraGoals).toEqual(["floor1", "careful"]);
    expect(second.messages).toEqual([
      { kind: "step", say: "step-backup" },
      { kind: "extra-goal", id: "floor1", xp: 20 },
      { kind: "extra-goal", id: "careful", xp: 50 },
    ]);
    // The earlier progress is unchanged.
    expect(first.reachedExtraGoals).toEqual(["floor1"]);
  });

  test("shows the next hint for every hint the game command asked for", () => {
    const progress = applyGameEvents(TICKET_START, [
      { kind: "hint-requested" },
      { kind: "hint-requested" },
      { kind: "solved" },
    ]);
    expect(progress).toEqual({ ...TICKET_START, solved: true, hintsShown: 2 });
    const all = applyGameEvents(progress, [{ kind: "hint-requested" }, { kind: "hint-requested" }]);
    expect(all.hintsShown).toBe(3);
  });

  test("keeps the hints shown", () => {
    const hinted = showNextHint(TICKET_START);
    expect(applyGameEvents(hinted, [{ kind: "solved" }]).hintsShown).toBe(1);
  });
});

describe("showNextHint", () => {
  test("shows one more hint each time, up to the three hints of every level", () => {
    expect(HINT_COUNT).toBe(3);
    const first = showNextHint(TICKET_START);
    const second = showNextHint(first);
    const third = showNextHint(second);
    expect([first, second, third].map((progress) => progress.hintsShown)).toEqual([1, 2, 3]);
    // The earlier progress is unchanged.
    expect(TICKET_START.hintsShown).toBe(0);
  });

  test("keeps the progress the same once all hints are shown", () => {
    const all: TicketProgress = { ...TICKET_START, hintsShown: HINT_COUNT };
    expect(showNextHint(all)).toBe(all);
  });

  test("still shows hints after the ticket is solved", () => {
    const solved = applyGameEvents(TICKET_START, [{ kind: "solved" }]);
    expect(showNextHint(solved)).toEqual({ ...solved, hintsShown: 1 });
  });

  test("changes nothing but the hints", () => {
    const progress: TicketProgress = {
      completedSteps: 1,
      solved: false,
      messages: [{ kind: "tip", say: "tip-moved-config" }],
      reachedExtraGoals: ["floor1"],
      hintsShown: 1,
    };
    expect(showNextHint(progress)).toEqual({ ...progress, hintsShown: 2 });
  });
});

describe("stepPosition", () => {
  const progress = (completedSteps: number, solved = false): TicketProgress => ({
    completedSteps,
    solved,
    messages: [],
    reachedExtraGoals: [],
    hintsShown: 0,
  });

  test("has no step for a ticket with a single goal", () => {
    expect(stepPosition(progress(0), 0)).toBeUndefined();
    expect(stepPosition(progress(0, true), 0)).toBeUndefined();
  });

  test("names the step after the completed ones, counting from 1", () => {
    expect(stepPosition(progress(0), 3)).toEqual({ current: 1, count: 3 });
    expect(stepPosition(progress(2), 3)).toEqual({ current: 3, count: 3 });
  });

  test("has no step for a solved ticket", () => {
    expect(stepPosition(progress(3, true), 3)).toBeUndefined();
  });

  test("never names a step after the last one", () => {
    expect(stepPosition(progress(5), 3)).toEqual({ current: 3, count: 3 });
  });
});

describe("saved tickets (ADR 0106)", () => {
  const content = loadTestContent();
  function level(id: string): Level {
    const found = content.levels.get(id);
    if (found === undefined) {
      throw new Error(`The content has no level "${id}".`);
    }
    return found;
  }
  // project-folders has the steps `folders` (with a message) and `notes`, and the extra goal
  // `readme` with 20 XP.
  const steps = level("project-folders");
  const single = level("first-steps");

  test("rebuilds a new ticket as the start of a ticket", () => {
    expect(progressFromRecord(steps, newTicketRecord("project-folders"))).toEqual(TICKET_START);
  });

  test("rebuilds the completed steps and their messages from the checkpoint", () => {
    const progress = progressFromRecord(steps, {
      ...newTicketRecord("project-folders"),
      checkpoint: "folders",
      hintsShown: 2,
      reachedExtraGoals: ["readme"],
    });
    expect(progress).toEqual({
      completedSteps: 1,
      solved: false,
      messages: [
        { kind: "step", say: "step-folders" },
        { kind: "extra-goal", id: "readme", xp: 20 },
      ],
      reachedExtraGoals: ["readme"],
      hintsShown: 2,
    });
  });

  test("rebuilds a solved ticket with every step completed", () => {
    const progress = progressFromRecord(steps, {
      ...newTicketRecord("project-folders"),
      solved: true,
      checkpoint: "notes",
    });
    expect(progress.completedSteps).toBe(2);
    expect(progress.solved).toBe(true);
  });

  test("leaves out an extra goal that the level does not have", () => {
    const progress = progressFromRecord(single, {
      ...newTicketRecord("first-steps"),
      reachedExtraGoals: ["gone"],
    });
    expect(progress.messages).toEqual([]);
  });

  test("keeps the last completed step as the checkpoint", () => {
    const progress: TicketProgress = { ...TICKET_START, completedSteps: 1, hintsShown: 1 };
    expect(ticketRecordOf(steps, progress)).toEqual({
      level: "project-folders",
      solved: false,
      checkpoint: "folders",
      hintsShown: 1,
      reachedExtraGoals: [],
    });
  });

  test("keeps no checkpoint without a completed step or for a ticket with one goal", () => {
    expect(ticketRecordOf(steps, TICKET_START)).toEqual(newTicketRecord("project-folders"));
    expect(ticketRecordOf(single, { ...TICKET_START, solved: true })).toEqual({
      ...newTicketRecord("first-steps"),
      solved: true,
    });
  });

  test("gives back the same progress after a round trip without tips", () => {
    const progress = applyGameEvents(TICKET_START, [
      { kind: "step-completed", step: "folders", say: "step-folders" },
      { kind: "extra-goal", id: "readme", xp: 20 },
      { kind: "hint-requested" },
    ]);
    expect(progressFromRecord(steps, ticketRecordOf(steps, progress))).toEqual(progress);
  });
});

describe("restartProgress (ADR 0182)", () => {
  const level = loadTestContent().levels.get("project-folders");
  if (level === undefined) {
    throw new Error("The test content has no project-folders.");
  }

  test("keeps steps, extra goals and hints and drops the tips", () => {
    const record = {
      ...newTicketRecord("project-folders"),
      checkpoint: "folders",
      hintsShown: 2,
      reachedExtraGoals: ["readme"],
    };
    const before = progressFromRecord(level, record);
    const withTip = applyGameEvents(before, [{ kind: "tip", say: "tip-any" }]);
    expect(restartProgress(level, withTip)).toEqual(before);
  });

  test("keeps a solved ticket solved", () => {
    const solved = progressFromRecord(level, {
      ...newTicketRecord("project-folders"),
      solved: true,
    });
    expect(restartProgress(level, solved)).toEqual(solved);
  });

  test("changes nothing in a ticket that just started", () => {
    expect(restartProgress(level, TICKET_START)).toEqual(TICKET_START);
  });
});
