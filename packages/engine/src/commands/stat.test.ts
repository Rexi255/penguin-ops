import { describe, expect, test } from "vitest";

import { inodeNumber } from "./file-details";
import { testShell, testWorld } from "./files-testing";
import { stat } from "./stat";

const run = testShell(
  testWorld({
    "/home/alice/a.txt": { content: "hello\n", mode: 0o640, mtime: 1_700_000_000_123 },
    "/home/alice/empty": "",
    "/home/alice/a b": "x",
    "/home/alice/old": { content: "x", mtime: -1 },
    "/srv/closed/": { mode: 0o700 },
  }),
  [stat],
);

describe("stat", () => {
  test("shows a file in the default layout", () => {
    const inode = String(inodeNumber("/home/alice/a.txt"));
    const time = "2023-11-14 22:13:20.123000000 +0000";
    expect(run("stat a.txt")).toMatchObject({
      out:
        "  File: a.txt\n" +
        "  Size: 6         \tBlocks: 8          IO Block: 4096   regular file\n" +
        `Device: 8,1\tInode: ${inode.padEnd(10)}  Links: 1\n` +
        "Access: (0640/-rw-r-----)  Uid: ( 1000/   alice)   Gid: ( 1000/   alice)\n" +
        `Access: ${time}\nModify: ${time}\nChange: ${time}\n Birth: ${time}\n`,
      err: "",
      status: 0,
    });
  });

  test.each([
    ["stat -c %a a.txt", "640\n"],
    ["stat -c '%A %U:%G %u:%g %s %h %n' a.txt", "-rw-r----- alice:alice 1000:1000 6 1 a.txt\n"],
    ["stat --format='%F' a.txt empty /tmp", "regular file\nregular empty file\ndirectory\n"],
    ["stat -c '%N %n' 'a b' ", "'a b' a b\n"],
    ["stat -c '%b %B %o %f %d %D %Hd %Ld %t %T %m' a.txt", "8 512 4096 81a0 2049 801 8 1 0 0 /\n"],
    [
      "stat -c '%X %W %.3Y %.Y %.0Z' a.txt",
      "1700000000 1700000000 1700000000.123 1700000000.123000000 1700000000\n",
    ],
    ["stat -c '%y' old", "1969-12-31 23:59:59.999000000 +0000\n"],
    ["stat -c '[%5a|%05a|%#a|%-5s|%.3n]' a.txt", "[  640|00640|0640|6    |a.t]\n"],
    ["stat -c '%% %q %' a.txt", "% ? %\n"],
    ["stat -c '\\n' a.txt", "\\n\n"],
    ["stat --printf='%s\\n\\t\\x41\\101\\\\' a.txt", "6\n\tAA\\"],
    ["stat -L -c %i /", "2\n"],
    [
      "stat -t /",
      "/ 4096 8 41ed 0 0 801 2 5 0 0 1700000000 1700000000 1700000000 1700000000 4096\n",
    ],
  ])("%s", (input, out) => {
    expect(run(input)).toMatchObject({ out, err: "", status: 0 });
  });

  test("names IDs without a user UNKNOWN", () => {
    const world = testWorld({ "/home/alice/x": "" });
    const [host] = world.hosts;
    const lost = { hosts: host === undefined ? [] : [{ ...host, users: host.users.slice(0, 2) }] };
    expect(run("stat -c %U /home/bob", "alice", lost).out).toBe("UNKNOWN\n");
  });

  test("warns about unknown escapes", () => {
    expect(run("stat --printf='\\q\\' a.txt")).toMatchObject({
      out: "q\\",
      err:
        "stat: warning: unrecognized escape '\\q'\n" +
        "stat: warning: backslash at end of format\n",
    });
    expect(run("stat --printf='\\xff' a.txt").notice?.key).toBe("invalid-utf8-not-simulated");
  });

  test.each([
    ["stat", "missing operand\nTry 'stat --help' for more information.\n"],
    ["stat nope", "cannot statx 'nope': No such file or directory\n"],
    ["stat a.txt/x", "cannot statx 'a.txt/x': Not a directory\n"],
    ["stat /srv/closed/x", "cannot statx '/srv/closed/x': Permission denied\n"],
  ])("%s fails", (input, message) => {
    expect(run(input)).toMatchObject({ out: "", err: `stat: ${message}`, status: 1 });
  });

  test("does not simulate the file system and standard input", () => {
    expect(run("stat -f /").notice).toMatchObject({ option: "-f" });
    expect(run("stat -").notice?.key).toBe("terminal-input-not-simulated");
  });
});
