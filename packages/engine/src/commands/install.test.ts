import { describe, expect, test } from "vitest";

import { START, testShell, testWorld } from "./files-testing";
import { install } from "./install";

const run = testShell(
  testWorld({
    "/home/alice/a.sh": { content: "echo a\n", mtime: START - 5000 },
    "/home/alice/b.txt": "b",
    "/home/alice/bin/a.sh": "old",
    "/home/alice/secret": { owner: "root", mode: 0o600 },
    "/usr/local/bin/": {},
  }),
  [install],
);

describe("install", () => {
  test("copies a file with the mode 755 whatever the umask says", () => {
    const result = run("install a.sh new");
    expect(result).toMatchObject({ out: "", err: "", status: 0 });
    expect(result.node("/home/alice/new")).toMatchObject({
      content: "echo a\n",
      mode: 0o755,
      mtime: START + 1000,
    });
  });

  test.each([
    ["install -m 640 a.sh new", "/home/alice/new", "640"],
    ["install -m u+rw,g+s a.sh new", "/home/alice/new", "2600"],
    ["install -m 644 a.sh b.txt bin", "/home/alice/bin/b.txt", "644"],
    ["install -t bin b.txt", "/home/alice/bin/b.txt", "755"],
    ["install -D a.sh x/y/z", "/home/alice/x/y/z", "755"],
    ["install -D -t x/y a.sh", "/home/alice/x/y/a.sh", "755"],
    ["install -d -m 700 x/y", "/home/alice/x/y", "700"],
    ["install -d -m 700 x/y", "/home/alice/x", "755"],
    ["install -d -m 750 bin", "/home/alice/bin", "750"],
    ["install -cT a.sh new", "/home/alice/new", "755"],
  ])("%s", (input, path, mode) => {
    const result = run(input);
    expect(result).toMatchObject({ out: "", err: "", status: 0 });
    expect(result.mode(path)).toBe(mode);
  });

  test("keeps the time with -p", () => {
    expect(run("install -p a.sh new").node("/home/alice/new")?.mtime).toBe(START - 5000);
  });

  test("sets the owner and the group as root", () => {
    const result = run("install -o bob -g devs -m 4755 /home/alice/a.sh /usr/local/bin", "root");
    expect(result.node("/usr/local/bin/a.sh")).toMatchObject({
      owner: 1001,
      group: 2000,
      mode: 0o4755,
    });
  });

  test("takes numeric IDs", () => {
    const result = run("install -o 1234 -g 5678 /home/alice/a.sh /usr/local/bin/x", "root");
    expect(result.node("/usr/local/bin/x")).toMatchObject({ owner: 1234, group: 5678 });
  });

  test("says what it does with -v", () => {
    expect(run("install -v a.sh bin; install -vd x/y").out).toBe(
      "removed 'bin/a.sh'\n'a.sh' -> 'bin/a.sh'\n" +
        "install: creating directory 'x'\ninstall: creating directory 'x/y'\n",
    );
  });

  test.each([
    ["install", "missing file operand\nTRY"],
    ["install a.sh", "missing destination file operand after 'a.sh'\nTRY"],
    ["install -T a b c", "extra operand 'c'\nTRY"],
    ["install -d -t bin x", "target directory not allowed when installing a directory\n"],
    ["install -m 999 a.sh x", "invalid mode ‘999’\n"],
    ["install -o nobody a.sh x", "invalid user ‘nobody’\n"],
    ["install -g nope a.sh x", "invalid group ‘nope’\n"],
    ["install nope x", "cannot stat 'nope': No such file or directory\n"],
    ["install bin x", "omitting directory 'bin'\n"],
    ["install secret x", "cannot open 'secret' for reading: Permission denied\n"],
    ["install a.sh a.sh", "'a.sh' and 'a.sh' are the same file\n"],
    ["install -T a.sh bin", "cannot overwrite directory 'bin' with non-directory\n"],
    ["install a.sh b.txt nope", "target 'nope': No such file or directory\n"],
    ["install -t b.txt a.sh", "target directory 'b.txt': Not a directory\n"],
    ["install a.sh x/y", "cannot create regular file 'x/y': No such file or directory\n"],
    [
      "install a.sh /usr/local/bin",
      "cannot create regular file '/usr/local/bin/a.sh': Permission denied\n",
    ],
    ["install -o bob a.sh x", "cannot change ownership of 'x': Operation not permitted\n"],
    ["install -d /usr/x", "cannot create directory ‘/usr/x’: Permission denied\n"],
    ["install -d a.sh/x/y", "cannot create directory ‘a.sh’: Not a directory\n"],
    ["install -d a.sh", "cannot create directory ‘a.sh’: File exists\n"],
    ["install -D a.sh /usr/x/y", "cannot create directory '/usr/x': Permission denied\n"],
    ["install -D -t a.sh/x a.sh", "cannot create directory 'a.sh': Not a directory\n"],
    ["install -d /tmp", "cannot change permissions of '/tmp': Operation not permitted\n"],
    ["install a.sh /home/bob/x", "cannot create regular file '/home/bob/x': Permission denied\n"],
  ])("%s fails", (input, message) => {
    const err = message.replace("TRY", "Try 'install --help' for more information.\n");
    expect(run(input)).toMatchObject({ out: "", err: `install: ${err}`, status: 1 });
  });
});
