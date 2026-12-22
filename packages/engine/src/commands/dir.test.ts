import { describe, expect, test } from "vitest";

import { dir, vdir } from "./dir";
import { testShell, testWorld } from "./files-testing";

const run = testShell(
  testWorld({ "/home/alice/a.txt": "a", "/home/alice/docs/": {}, "/srv/my file": "" }),
  [dir, vdir],
);

describe("dir and vdir", () => {
  test("dir writes columns, also into a pipe", () => {
    expect(run("dir").out).toBe("a.txt  docs\n");
    expect(run("dir | cat").out).toBe("a.txt  docs\n");
    expect(run("dir -a -1 docs").out).toBe(".\n..\n");
  });

  test("vdir writes the long format", () => {
    expect(run("vdir").out).toBe(
      "total 8\n" +
        "-rw-r--r-- 1 alice alice    1 Nov 14 22:13 a.txt\n" +
        "drwxr-xr-x 2 alice alice 4096 Nov 14 22:13 docs\n",
    );
  });

  test("names itself in errors", () => {
    expect(run("dir nope")).toMatchObject({
      out: "",
      err: "dir: cannot access 'nope': No such file or directory\n",
      status: 2,
    });
  });

  test("stops for names that -b would escape", () => {
    expect(run("vdir /srv")).toMatchObject({ out: "", notice: { option: "--escape" } });
  });
});
