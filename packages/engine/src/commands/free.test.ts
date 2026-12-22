import { describe, expect, test } from "vitest";

import { systemRunner } from "../host-system-testing";
import { free } from "./free";

const run = systemRunner([free]);
const HEADER = "               total        used        free      shared  buff/cache   available\n";

describe("free", () => {
  test("shows KiB by default", () => {
    const stdout =
      HEADER +
      "Mem:         7949312     1744896     4731904       41216     1735424     6204416\n" +
      "Swap:        8290300           0     8290300\n";
    expect(run("free")).toMatchObject({ status: 0, stdout });
    expect(run("free -k").stdout).toBe(stdout);
  });

  test("-h picks units", () => {
    expect(run("free -h").stdout).toBe(
      HEADER +
        "Mem:           7.6Gi       1.7Gi       4.5Gi        40Mi       1.7Gi       5.9Gi\n" +
        "Swap:          7.9Gi          0B       7.9Gi\n",
    );
    expect(run("free -h --si").stdout).toContain("Mem:            8.1G        1.8G");
  });

  test.each([
    ["free -b", "8140095488"],
    ["free -m", "7763"],
    ["free -g", "7"],
    ["free --tebi", "0"],
    ["free --mega", "8140"],
    ["free -m --si", "8140"],
  ])("%s", (input, total) => {
    expect(run(input).stdout.split("\n")[1]?.split(/\s+/u)[1]).toBe(total);
  });

  test("-t adds a total and -w splits buffers and cache", () => {
    const lines = run("free -tw").stdout.split("\n");
    expect(lines[0]).toContain("     buffers       cache   available");
    expect(lines[3]).toBe("Total:      16239612     1744896    13022204");
  });

  test("@differential errors", () => {
    expect(run("free -b -m")).toMatchObject({
      status: 1,
      stderr: "free: Multiple unit options doesn't make sense.\n",
    });
    expect(run("free -x").stderr).toMatch(
      /^free: invalid option -- 'x'\n\nUsage:\n free \[options\]\n/u,
    );
  });

  test("repeating is not simulated", () => {
    expect(run("free -s 1").notice).toBe("-s");
  });
});
