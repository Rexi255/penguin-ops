import { describe, expect, test } from "vitest";

import { toGid, toUid } from "../ids";
import { createSession } from "../session";
import { cat } from "./cat";
import { getent } from "./getent";
import { hostname } from "./hostname";
import { groups, id } from "./id";
import { testShell, testWorld } from "./test-shell";
import { logname, users, who } from "./who";

const run = testShell([id, groups, who, users, logname, hostname, getent, cat], {
  "/etc/hosts":
    "127.0.0.1\tlocalhost\n127.0.1.1\tws01.example.org\tws01 # own\n\n" +
    "::1     localhost ip6-localhost\nff02::1 ip6-allnodes\n",
});
const bare = testShell([hostname, getent]);

/** A session whose user and groups are not in the lists of the host. */
const ghost = {
  ...createSession(testWorld(), "ws01", "alice"),
  credentials: { uid: toUid(5000), gid: toGid(6000), groups: [toGid(6000)] },
};

describe("id and groups", () => {
  test.each([
    ["id", "uid=1000(alice) gid=1000(alice) groups=1000(alice),27(sudo),1100(staff)\n"],
    ["id -a bob", "uid=1001(bob) gid=1001(bob) groups=1001(bob),1100(staff)\n"],
    ["id 0", "uid=0(root) gid=0(root) groups=0(root)\n"],
    ["id -u", "1000\n"],
    ["id -un", "alice\n"],
    ["id -g", "1000\n"],
    ["id -gnr", "alice\n"],
    ["id -G", "1000 27 1100\n"],
    ["id -Gn bob root", "bob staff\nroot\n"],
    ["id -Gz", "1000\x0027\x001100\0"],
    ["id -Gz bob root", "1001\x001100\0\x000\0\0"],
    ["id -uz", "1000\0"],
    ["groups", "alice sudo staff\n"],
    ["groups bob root", "bob : bob staff\nroot : root\n"],
    ["id -un | cat", "alice\n"],
  ])("%s", (input, out) => {
    expect(run(input)).toMatchObject({ out, err: "", status: 0 });
  });

  test.each([
    ["id nope", "", "id: ‘nope’: no such user\n"],
    ["id -un nope bob", "bob\n", "id: ‘nope’: no such user\n"],
    ["id -ug", "", 'id: cannot print "only" of more than one choice\n'],
    ["id -n", "", "id: cannot print only names or real IDs in default format\n"],
    ["id -z", "", "id: option --zero not permitted in default format\n"],
    ["groups nope bob", "bob : bob staff\n", "groups: ‘nope’: no such user\n"],
  ])("%s fails", (input, out, err) => {
    expect(run(input)).toMatchObject({ out, err, status: 1 });
  });

  test("IDs without a name", () => {
    const state = { session: ghost };
    expect(run("id", state).out).toBe("uid=5000 gid=6000 groups=6000\n");
    expect(run("id -un", state)).toMatchObject({
      out: "5000\n",
      err: "id: cannot find name for user ID 5000\n",
      status: 1,
    });
    expect(run("id -gn", state).err).toBe("id: cannot find name for group ID 6000\n");
    expect(run("groups", state)).toMatchObject({ out: "6000\n", status: 1 });
  });
});

describe("who, users and logname", () => {
  test.each([
    ["who", "alice    tty7         2026-12-22 07:57 (:0)\n"],
    [
      "who -H",
      "NAME     LINE         TIME             COMMENT\nalice    tty7         2026-12-22 07:57 (:0)\n",
    ],
    ["who -q", "alice\n# users=1\n"],
    ["who -b", "         system boot  2026-12-22 07:52\n"],
    ["who am i", ""],
    ["who -m", ""],
    ["users", "alice\n"],
    ["logname", "alice\n"],
  ])("@differential %s", (input, out) => {
    expect(run(input)).toMatchObject({ out, err: "", status: 0 });
  });

  test("errors and notices", () => {
    expect(run("who a b c").err).toContain("who: extra operand ‘c’\n");
    expect(run("users a b").err).toContain("users: extra operand ‘b’\n");
    expect(run("logname x").err).toContain("logname: extra operand ‘x’\n");
    expect(run("who /var/log/wtmp").notice).toEqual({ key: "command-not-simulated" });
    expect(run("users f").notice).toEqual({ key: "command-not-simulated" });
    expect(run("who -r").notice).toEqual({ key: "option-not-simulated", option: "-r" });
  });
});

describe("hostname", () => {
  test.each([
    ["hostname", "ws01\n"],
    ["hostname -s", "ws01\n"],
    ["hostname -f", "ws01.example.org\n"],
    ["hostname --long", "ws01.example.org\n"],
    ["hostname -d", "example.org\n"],
    ["hostname -a", "ws01\n"],
    ["hostname -i", "127.0.1.1\n"],
  ])("%s", (input, out) => {
    expect(run(input)).toMatchObject({ out, err: "", status: 0 });
  });

  test("@differential -I lists the addresses of the interfaces", () => {
    expect(run("hostname -I").out).toMatch(/^10\.20\.4\.\d+ \n$/u);
  });

  test("errors", () => {
    expect(run("hostname new")).toMatchObject({
      err: "hostname: you must be root to change the host name\n",
      status: 1,
    });
    expect(run("hostname new", { user: "root" }).notice).toEqual({ key: "command-not-simulated" });
    expect(bare("hostname -f")).toMatchObject({
      err: "hostname: Name or service not known\n",
      status: 1,
    });
    expect(run("hostname -x").err).toMatch(/^hostname: invalid option -- 'x'\nUsage: hostname/u);
    expect(run("hostname -A").notice).toEqual({ key: "option-not-simulated", option: "-A" });
  });
});

describe("getent", () => {
  test.each([
    ["getent passwd alice", "alice:x:1000:1000::/home/alice:/bin/bash\n"],
    ["getent passwd 0", "root:x:0:0:root:/root:/bin/bash\n"],
    ["getent group sudo 1100", "sudo:x:27:alice\nstaff:x:1100:alice,bob\n"],
    ["getent hosts localhost", "::1             localhost ip6-localhost\n"],
    ["getent hosts ws01", "127.0.1.1       ws01.example.org ws01\n"],
    ["getent hosts 127.0.0.1", "127.0.0.1       localhost\n"],
    [
      "getent hosts",
      "127.0.0.1       localhost\n127.0.1.1       ws01.example.org ws01\n" +
        "127.0.0.1       localhost ip6-localhost\n",
    ],
    ["getent hosts 9.9.9.9", "9.9.9.9         dns9.quad9.net\n"],
    ["getent hosts example.com", "93.184.215.14   example.com\n"],
  ])("@differential %s", (input, out) => {
    expect(run(input)).toMatchObject({ out, err: "", status: 0 });
  });

  test("lists whole databases", () => {
    expect(run("getent passwd").out.split("\n")).toHaveLength(4);
    expect(run("getent group").out.split("\n")).toHaveLength(6);
    expect(bare("getent hosts").out).toBe("");
  });

  test.each([
    ["getent passwd nope", 2, ""],
    ["getent group nope", 2, ""],
    ["getent hosts nope.example", 2, ""],
    [
      "getent foo",
      1,
      "Unknown database: foo\nTry `getent --help' or `getent --usage' for more information.\n",
    ],
    [
      "getent",
      1,
      "getent: wrong number of arguments\nTry `getent --help' or `getent --usage' for more information.\n",
    ],
    [
      "getent -x",
      64,
      "getent: invalid option -- 'x'\nTry `getent --help' or `getent --usage' for more information.\n",
    ],
  ])("%s fails with %i", (input, status, err) => {
    expect(run(input)).toMatchObject({ out: "", err, status });
  });

  test("databases the game does not have", () => {
    expect(run("getent shadow").notice).toEqual({ key: "option-not-simulated", option: "shadow" });
  });
});
