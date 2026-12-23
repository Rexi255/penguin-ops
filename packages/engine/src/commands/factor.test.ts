import { describe, expect, test } from "vitest";

import { echo } from "./echo";
import { factor } from "./factor";
import { testShell } from "./test-shell";

const run = testShell([factor, echo], { "/home/alice/dir/": {} });

describe("factor", () => {
  test.each([
    ["factor 12", "12: 2 2 3\n"],
    ["factor 0 1 2 +5 007 ' 6'", "0:\n1:\n2: 2\n5: 5\n7: 7\n6: 2 3\n"],
    ["factor -h 360 7", "360: 2^3 3^2 5\n7: 7\n"],
    ["factor --exponents 1024", "1024: 2^10\n"],
    ["factor 1022117", "1022117: 1009 1013\n"],
    ["factor 1018081", "1018081: 1009 1009\n"],
    ["factor 2147483647", "2147483647: 2147483647\n"],
    ["factor 18446744073709551615", "18446744073709551615: 3 5 17 257 641 65537 6700417\n"],
    ["factor 18446743979220271189", "18446743979220271189: 4294967279 4294967291\n"],
    ["echo 6 8 | factor", "6: 2 3\n8: 2 2 2\n"],
  ])("%s", (input, out) => {
    expect(run(input)).toMatchObject({ out, err: "", status: 0 });
  });

  test("errors go on with the next number", () => {
    expect(run("factor x -- -5 1e3 '' 4")).toMatchObject({
      out: "4: 2 2\n",
      err: ["x", "-5", "1e3", ""]
        .map((word) => `factor: ‘${word}’ is not a valid positive integer\n`)
        .join(""),
      status: 1,
    });
    expect(run("echo 6 x | factor").status).toBe(1);
    expect(run("factor < dir").status).toBe(1);
  });

  test("the terminal and hard numbers stop", () => {
    expect(run("factor").notice).toEqual({ key: "terminal-input-not-simulated" });
    // The product of two primes with 27 digits each.
    const hard = (10n ** 26n + 67n) * (10n ** 27n + 103n);
    expect(run(`factor ${String(hard)}`).notice).toEqual({ key: "command-not-simulated" });
  }, 120_000);
});
