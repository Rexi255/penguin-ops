import { describe, expect, test } from "vitest";

import { compareNames } from "./collation";

function sorted(names: readonly string[]): readonly string[] {
  return [...names].sort(compareNames);
}

describe("compareNames", () => {
  test("@differential sorts a home directory like ls -a on Debian in en_US.UTF-8", () => {
    expect(
      sorted([
        "Documents",
        ".profile",
        "snap",
        ".bashrc",
        "Desktop",
        ".cache",
        ".bash_logout",
        "Music",
        ".bash_history",
        ".local",
      ]),
    ).toEqual([
      ".bash_history",
      ".bash_logout",
      ".bashrc",
      ".cache",
      "Desktop",
      "Documents",
      ".local",
      "Music",
      ".profile",
      "snap",
    ]);
  });

  test("sorts ß and ẞ as ss, after ss and SS, like ls with glibc 2.39", () => {
    // `ls -1` in en_US.UTF-8 on Ubuntu 24.04 (glibc 2.39), for the same files.
    const ls = [
      "s",
      "sr",
      "ss",
      "Ss",
      "SS",
      "ß",
      "ẞ",
      "ssa",
      "ßa",
      "st",
      "strase",
      "strasse",
      "straße",
      "strassen",
      "sz",
      "t",
    ];
    expect(sorted([...ls].reverse())).toEqual(ls);
    expect(sorted(["ßa", "ssa", "straße", "sz", "st"])).toEqual([
      "ssa",
      "ßa",
      "st",
      "straße",
      "sz",
    ]);
  });

  test("never calls ß equal to ss, nor ẞ to ß", () => {
    expect(compareNames("ß", "ss")).toBeGreaterThan(0);
    expect(compareNames("ss", "ß")).toBeLessThan(0);
    expect(compareNames("ẞ", "ß")).toBeGreaterThan(0);
    expect(compareNames("ß", "ß")).toBe(0);
  });

  test("ignores case on the first level", () => {
    expect(sorted(["c", "B", "a"])).toEqual(["a", "B", "c"]);
  });

  test("puts digits before letters", () => {
    expect(sorted(["b", "2", "a", "10"])).toEqual(["10", "2", "a", "b"]);
  });

  test("puts the lower-case letter first when only the case differs", () => {
    expect(sorted(["A", "a", "Ab", "ab", "aB"])).toEqual(["a", "A", "ab", "aB", "Ab"]);
  });

  test("ignores accents first and puts the letter without accent first on a tie", () => {
    expect(sorted(["ä", "b", "a"])).toEqual(["a", "ä", "b"]);
    expect(sorted(["Äpfel", "Apfel", "apfel"])).toEqual(["apfel", "Apfel", "Äpfel"]);
  });

  test("@differential uses punctuation only when letters and digits are equal", () => {
    expect(sorted(["a_b", "ab", "a-b", "a.c"])).toEqual(["a-b", "a_b", "ab", "a.c"]);
  });

  test("sorts a name before its longer continuation", () => {
    expect(sorted(["notes.txt", "notes"])).toEqual(["notes", "notes.txt"]);
  });

  test("gives 0 only for equal names", () => {
    expect(compareNames("x.log", "x.log")).toBe(0);
    expect(compareNames("x.log", "x_log")).not.toBe(0);
    expect(compareNames("", "")).toBe(0);
    expect(compareNames("", "a")).toBeLessThan(0);
  });
});
