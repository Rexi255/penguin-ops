import { describe, expect, test } from "vitest";

import { testShell } from "./test-shell";
import { umask } from "./umask";

const run = testShell([umask]);

describe("umask", () => {
  test.each([
    ["umask", "0002\n"],
    ["umask -S", "u=rwx,g=rwx,o=rx\n"],
    ["umask -p", "umask 0002\n"],
    ["umask -pS", "umask -S u=rwx,g=rwx,o=rx\n"],
    ["umask 027; umask", "0027\n"],
    ["umask 1777; umask", "0777\n"],
    ["umask -S 77", "u=rwx,g=,o=\n"],
    ["umask 027; umask g-w,o+r; umask", "0023\n"],
    ["umask a=r; umask -S", "u=r,g=r,o=r\n"],
    ["umask 22; umask +w; umask", "0000\n"],
    ["umask u=rwx,g=rx,o=; umask", "0027\n"],
    ["umask 077; umask g=u; umask", "0007\n"],
    ["umask ug=rx; umask -S", "u=rx,g=rx,o=rx\n"],
  ])("%s", (input, out) => {
    expect(run(input)).toMatchObject({ out, err: "", status: 0 });
  });

  test.each([
    ["umask 999", "999: octal number out of range"],
    ["umask 77777", "77777: octal number out of range"],
    ["umask zz", "`z': invalid symbolic mode operator"],
    ["umask u+q", "`q': invalid symbolic mode character"],
    ["umask ''", "`': invalid symbolic mode operator"],
  ])("%s fails", (input, message) => {
    const result = run(input);
    expect(result).toMatchObject({ out: "", err: `bash: umask: ${message}\n`, status: 1 });
    expect(result.session.umask).toBe(0o002);
  });

  test("an unknown option is a usage error", () => {
    expect(run("umask -x")).toMatchObject({
      err: "bash: umask: -x: invalid option\numask: usage: umask [-p] [-S] [mode]\n",
      status: 2,
    });
  });
});
