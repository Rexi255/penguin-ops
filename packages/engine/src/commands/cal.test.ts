import { describe, expect, test } from "vitest";

import { cal, ncal } from "./cal";
import { cat } from "./cat";
import { testShell } from "./test-shell";

const run = testShell([cal, ncal, cat]);

/** The output without the blanks at the ends of the lines. */
const lines = (input: string): string => run(input).out.replace(/ +$/gmu, "");

const DECEMBER = `   December 2026
Su Mo Tu We Th Fr Sa
       1  2  3  4  5
 6  7  8  9 10 11 12
13 14 15 16 17 18 19
20 21 22 23 24 25 26
27 28 29 30 31

`;

describe("@differential cal", () => {
  test("shows the month of the game time", () => {
    expect(lines("cal")).toBe(DECEMBER);
    expect(lines("cal | cat")).toBe(DECEMBER);
    for (const input of [
      "cal 12 2026",
      "cal dec 2026",
      "cal -m December 2026",
      "cal -d 2026-12",
      "cal -1h",
      "cal -MS",
      "ncal -b",
      "ncal -C",
    ]) {
      expect(lines(input)).toBe(DECEMBER);
    }
  });

  test("every line of a month has 22 columns", () => {
    expect(
      run("cal")
        .out.split("\n")
        .slice(0, -1)
        .map((line) => line.length),
    ).toEqual(Array.from({ length: 8 }, () => 22));
  });

  test("weeks from Monday", () => {
    expect(lines("cal -M 2 2027")).toBe(`   February 2027
Mo Tu We Th Fr Sa Su
 1  2  3  4  5  6  7
 8  9 10 11 12 13 14
15 16 17 18 19 20 21
22 23 24 25 26 27 28


`);
  });

  test("days of the year", () => {
    expect(lines("cal -j 2 2024").split("\n").slice(0, 3)).toEqual([
      "       February 2024",
      " Su  Mo  Tu  We  Th  Fr  Sa",
      "                 32  33  34",
    ]);
  });

  test("several months", () => {
    expect(lines("cal -3 -m 5").split("\n").slice(0, 4)).toEqual([
      "                            2026",
      "       April                  May                   June",
      "Su Mo Tu We Th Fr Sa  Su Mo Tu We Th Fr Sa  Su Mo Tu We Th Fr Sa",
      "          1  2  3  4                  1  2      1  2  3  4  5  6",
    ]);
    expect(lines("cal -A 1").split("\n")[0]).toBe("   December 2026          January 2027");
    expect(lines("cal -B 1").split("\n")[1]).toBe("      November              December");
  });

  test("a year", () => {
    const year = lines("cal 2026").split("\n");
    expect(year).toHaveLength(1 + 4 * 8 + 3 + 1);
    expect(year[0]).toBe("                            2026");
    expect(year[1]).toBe("      January               February               March");
    expect(lines("cal -y")).toBe(lines("cal 2026"));
    expect(lines("cal -jy").split("\n")).toHaveLength(1 + 6 * 8 + 5 + 1);
  });

  test("September 1752 has 19 days, and the Julian calendar comes before", () => {
    expect(lines("cal 9 1752")).toBe(`   September 1752
Su Mo Tu We Th Fr Sa
       1  2 14 15 16
17 18 19 20 21 22 23
24 25 26 27 28 29 30



`);
    // 14 October 1066 was a Saturday, and 1700 had a leap day.
    expect(lines("cal 10 1066").split("\n")[3]).toBe(" 8  9 10 11 12 13 14");
    expect(lines("cal 2 1700")).toContain("25 26 27 28 29");
    expect(lines("cal 2 1800")).not.toContain("29");
  });

  test("ncal has the weeks in columns", () => {
    expect(lines("ncal")).toBe(`    December 2026
Su     6 13 20 27
Mo     7 14 21 28
Tu  1  8 15 22 29
We  2  9 16 23 30
Th  3 10 17 24 31
Fr  4 11 18 25
Sa  5 12 19 26
`);
    expect(lines("cal -N")).toBe(lines("ncal"));
    expect(lines("ncal -j").split("\n")[3]).toBe("Tu 335 342 349 356 363");
    expect(lines("ncal -y").split("\n")).toHaveLength(1 + 3 * 8 + 2 + 1);
  });

  test.each([
    ["cal 13 2026", "13 is neither a month number (1..12) nor a name"],
    ["cal foo 2026", "foo is neither a month number (1..12) nor a name"],
    ["cal 0", "year `0' not in range 1..9999"],
    ["cal march", "year `march' not in range 1..9999"],
    ["cal -A x", "Argument must be positive"],
    ["cal -d 2026", "2026 is not in the format yyyy-mm"],
  ])("%s fails", (input, message) => {
    expect(run(input)).toMatchObject({ out: "", err: `cal: ${message}\n`, status: 64 });
  });

  test("usage errors and options that are not simulated", () => {
    expect(run("cal 1 2 3").err).toMatch(/^Usage: cal /u);
    expect(run("cal -x").err).toMatch(/^cal: invalid option -- 'x'\nUsage: cal /u);
    expect(run("ncal -w").notice).toEqual({ key: "option-not-simulated", option: "-w" });
  });
});
