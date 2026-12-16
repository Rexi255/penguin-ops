// The content test (ADR 0011, ADR 0078): loads the repository's content/ folder with every check
// of the loader and plays every reference solution in every language and with two player names.
// The texts that further languages lack are listed, not errors (ADR 0074).

import { join } from "node:path";

import { formatProblem, loadContent, missingTexts } from "@penguin-ops/content";
import {
  checkHandbook,
  checkReferenceSolutions,
  checkUserName,
  formatHandbookProblem,
  formatSolutionProblem,
  playgroundSetup,
  reservedUserNames,
  runPlaygroundInput,
  startPlayground,
} from "@penguin-ops/gameplay";
import { createGameClock } from "@penguin-ops/engine";
import { describe, expect, test } from "vitest";

import { readContentFiles } from "./read-content-files";

const folder = readContentFiles(join(import.meta.dirname, "..", ".."));
const loaded = loadContent(folder.files);

function content() {
  if (!loaded.ok) {
    throw new Error("content/ has problems (see the test that loads it)");
  }
  return loaded.value;
}

describe("content/", () => {
  test("holds only content files", () => {
    expect(folder.problems).toEqual([]);
  });

  test("loads without problems", () => {
    expect(loaded.ok ? [] : loaded.problems.map(formatProblem)).toEqual([]);
  });

  test("every reference solution solves its level in every language with two player names", () => {
    expect(checkReferenceSolutions(content()).map(formatSolutionProblem)).toEqual([]);
  });

  test("every handbook entry is taught by a level and works in the terminal", () => {
    expect(checkHandbook(content()).map(formatHandbookProblem)).toEqual([]);
  });

  test.each(["kai-brenner", "x"])(
    "the playground starts for the player %s with its practice files (ADR 0165)",
    (player) => {
      const clock = createGameClock(Date.UTC(2026, 0, 5, 8));
      const session = startPlayground(playgroundSetup(content(), player), clock);
      expect(session.shell.cwd).toBe(`/home/${player}`);
      const result = runPlaygroundInput(session, "ls -a practice", {
        clock,
        terminal: { columns: 200 },
      });
      expect(result.kind === "ran" ? result.output : "").toBe(
        " .   ..  'a file with spaces.txt'   empty-folder   .hidden-settings   inventory.csv   logs   projects   reports   scans\n",
      );
    },
  );

  test("the office world is the workstation it-pc03 of gnomefield.internal (ADR 0131)", () => {
    const [host] = content().worlds.get("office")?.hosts ?? [];
    expect(host?.name).toBe("it-pc03");
    const files = new Map(
      (host?.files ?? []).flatMap((entry) =>
        entry.kind === "file" && entry.source.kind === "content"
          ? [[entry.path, entry.source.content] as const]
          : [],
      ),
    );
    expect(files.get("/etc/hostname")).toBe("it-pc03\n");
    expect(files.get("/etc/hosts")).toContain("127.0.1.1\tit-pc03.gnomefield.internal\tit-pc03\n");
  });

  test("the characters' user names are taken in the office world and reserved (ADR 0154)", () => {
    const [host] = content().worlds.get("office")?.hosts ?? [];
    expect(host?.users.map((user) => user.name)).toEqual(
      expect.arrayContaining(["bernd", "kai", "jana", "herbert"]),
    );
    const reserved = reservedUserNames([...content().worlds.values()]);
    for (const name of ["bernd", "kai", "jana", "herbert"]) {
      expect(checkUserName(name, reserved)).toBe("reserved");
    }
    expect(checkUserName("kai-brenner", reserved)).toBeUndefined();
  });

  test("lists the texts that further languages lack", () => {
    const missing = missingTexts(content());
    for (const entry of missing) {
      const where =
        entry.level !== undefined
          ? `level "${entry.level}"`
          : entry.handbook === true
            ? "handbook"
            : "UI";
      const what = entry.catalogMissing ? "no catalog" : entry.keys.join(", ");
      console.info(`${entry.language}: ${where}: ${what}`);
    }
    expect(missing.every((entry) => entry.language !== "en" && entry.language !== "de")).toBe(true);
  });
});
