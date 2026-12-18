// Tests of the durable writes of the real file system (ADR 0105): a written file and a copied
// file are both flushed to the disk before they are renamed into place.
import { mkdtemp, open, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { copyFileDurably, NODE_FILE_SYSTEM, writeFileDurably } from "./stored-files";

let folder: string;

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "penguin-ops-stored-files-"));
});

afterEach(async () => {
  vi.restoreAllMocks();
  await rm(folder, { recursive: true, force: true });
});

/** Spies on `sync` of Node's file handles, which have no exported class. */
async function spyOnSync() {
  const probe = await open(join(folder, "probe"), "w");
  const prototype = Object.getPrototypeOf(probe) as { sync: () => Promise<void> };
  await probe.close();
  return vi.spyOn(prototype, "sync");
}

describe("the real file system of the stores", () => {
  test("writes a file and flushes it", async () => {
    const sync = await spyOnSync();
    const path = join(folder, "slot-1.json");
    await writeFileDurably(path, "über");
    expect(await readFile(path, "utf8")).toBe("über");
    expect(sync).toHaveBeenCalledOnce();
  });

  test("copies a file over an older copy and flushes the copy", async () => {
    const from = join(folder, "slot-1.json");
    const to = join(folder, "slot-1.backup.json");
    await writeFile(from, "new save");
    await writeFile(to, "an older and longer backup");
    const sync = await spyOnSync();
    await copyFileDurably(from, to);
    expect(await readFile(to, "utf8")).toBe("new save");
    expect(await readFile(from, "utf8")).toBe("new save");
    expect(sync).toHaveBeenCalledOnce();
  });

  test("copies through the stores' file system", () => {
    expect(NODE_FILE_SYSTEM.copyFile).toBe(copyFileDurably);
    expect(NODE_FILE_SYSTEM.writeFile).toBe(writeFileDurably);
  });

  test("fails when the file to copy is missing", async () => {
    await expect(
      copyFileDurably(join(folder, "missing.json"), join(folder, "copy.json")),
    ).rejects.toMatchObject({ code: "ENOENT" });
  });
});
