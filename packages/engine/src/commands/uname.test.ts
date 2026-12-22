import { describe, expect, test } from "vitest";

import { cat } from "./cat";
import { nproc } from "./nproc";
import { sleep } from "./sleep";
import { testShell } from "./test-shell";
import { tty } from "./tty";
import { arch, uname } from "./uname";
import { wc } from "./wc";
import { yes } from "./yes";
import { head } from "./head";

const run = testShell([uname, arch, nproc, tty, sleep, yes, head, wc, cat]);

const VERSION = "#1 SMP PREEMPT_DYNAMIC Debian 6.12.57-1 (2025-11-05)";

describe("names of the system", () => {
  test.each([
    ["uname", "Linux"],
    ["uname -s", "Linux"],
    ["uname -r", "6.12.57+deb13-amd64"],
    ["uname -v", VERSION],
    ["uname -mno", "ws01 x86_64 GNU/Linux"],
    ["uname -pi", "unknown unknown"],
    ["uname -a", `Linux ws01 6.12.57+deb13-amd64 ${VERSION} x86_64 GNU/Linux`],
    ["uname --kernel-name --machine | cat", "Linux x86_64"],
    ["arch", "x86_64"],
    ["nproc", "4"],
    ["nproc --all", "4"],
    ["nproc --ignore=1", "3"],
    ["nproc --ignore=99", "1"],
    ["tty", "/dev/pts/0"],
  ])("%s", (input, out) => {
    expect(run(input)).toMatchObject({ out: `${out}\n`, err: "", status: 0 });
  });

  test.each([
    ["uname x", 1, "uname: extra operand ‘x’"],
    ["uname -q", 1, "uname: invalid option -- 'q'"],
    ["arch x", 1, "arch: extra operand ‘x’"],
    ["nproc x", 1, "nproc: extra operand ‘x’"],
    ["tty x", 2, "tty: extra operand ‘x’"],
  ])("%s fails with %i", (input, status, message) => {
    const [name = ""] = input.split(" ");
    const err = `${message}\nTry '${name} --help' for more information.\n`;
    expect(run(input)).toMatchObject({ out: "", err, status });
  });

  test("nproc checks its number", () => {
    expect(run("nproc --ignore=x")).toMatchObject({
      err: "nproc: invalid number: ‘x’\n",
      status: 1,
    });
  });

  test("tty sees that its input is not a terminal", () => {
    expect(run("arch | tty")).toMatchObject({ out: "not a tty\n", status: 1 });
    expect(run("arch | tty -s")).toMatchObject({ out: "", status: 1 });
    expect(run("tty -s")).toMatchObject({ out: "", status: 0 });
  });
});

describe("sleep", () => {
  test.each(["sleep 1", "sleep 0.5 1m 2h 3d 4s"])("%s ends at once", (input) => {
    expect(run(input)).toMatchObject({ out: "", err: "", status: 0 });
  });

  test("errors", () => {
    expect(run("sleep")).toMatchObject({
      err: "sleep: missing operand\nTry 'sleep --help' for more information.\n",
      status: 1,
    });
    expect(run("sleep 1x 2 y")).toMatchObject({
      err:
        "sleep: invalid time interval ‘1x’\nsleep: invalid time interval ‘y’\n" +
        "Try 'sleep --help' for more information.\n",
      status: 1,
    });
    expect(run("sleep infinity").notice).toEqual({ key: "command-not-simulated" });
  });
});

describe("yes", () => {
  test("fills a pipe", () => {
    expect(run("yes | head -n 2").out).toBe("y\ny\n");
    expect(run("yes a b | head -n 2").out).toBe("a b\na b\n");
    expect(run("yes | wc -c").out).toBe("65536\n");
  });

  test("would never end elsewhere", () => {
    expect(run("yes").notice).toEqual({ key: "large-output-not-simulated" });
    expect(run("yes > f").notice).toEqual({ key: "large-output-not-simulated" });
    expect(run("yes --foo").status).toBe(1);
  });
});
