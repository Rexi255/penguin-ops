import { describe, expect, test } from "vitest";

import { toGid, toUid } from "../ids";
import { chgrp } from "./chgrp";
import { chown } from "./chown";
import { testShell, testWorld } from "./files-testing";

const run = testShell(
  testWorld({
    "/home/alice/a.txt": "a",
    "/home/alice/shared.txt": { group: "devs" },
    "/home/alice/docs/b.txt": "b",
    "/home/alice/docs/closed/": { owner: "root", mode: 0o700 },
    "/etc/hosts": "x",
  }),
  [chown, chgrp],
);

const FILE = "/home/alice/a.txt";
const tryHelp = (name: string) => `Try '${name} --help' for more information.\n`;

describe("chown as root", () => {
  test.each([
    ["chown bob", 1001, 1000],
    ["chown bob:devs", 1001, 2000],
    ["chown bob:", 1001, 1001],
    ["chown :devs", 1000, 2000],
    ["chown 1234:5678", 1234, 5678],
    ["chown +1001", 1001, 1000],
    ["chown ''", 1000, 1000],
    ["chown --reference=/home/alice/shared.txt", 1000, 2000],
    ["chgrp devs", 1000, 2000],
    ["chgrp 5678", 1000, 5678],
    ["chgrp --reference=/home/alice/shared.txt", 1000, 2000],
  ])("%s", (command, owner, group) => {
    const result = run(`${command} ${FILE}`, "root");
    expect(result).toMatchObject({ out: "", err: "", status: 0 });
    expect(result.node(FILE)).toMatchObject({ owner: toUid(owner), group: toGid(group) });
  });

  test("warns about the obsolete dot @differential", () => {
    const result = run(`chown bob.devs ${FILE}`, "root");
    expect(result.err).toBe("chown: warning: '.' should be ':': ‘bob.devs’\n");
    expect(result.node(FILE)?.owner).toBe(1001);
  });

  test("changes a whole tree with -R, the contents first", () => {
    expect(run("chown -Rv bob /home/alice/docs", "root").out).toBe(
      "changed ownership of '/home/alice/docs/b.txt' from alice to bob\n" +
        "changed ownership of '/home/alice/docs/closed' from root to bob\n" +
        "changed ownership of '/home/alice/docs' from alice to bob\n",
    );
  });

  test.each([
    ["chown -v alice", "ownership of 'F' retained as alice\n"],
    ["chown -v ''", "ownership of 'F' retained\n"],
    ["chown -c alice", ""],
    ["chown -c :devs", "changed ownership of 'F' from alice:alice to :devs\n"],
    ["chgrp -v devs", "changed group of 'F' from alice to devs\n"],
    ["chgrp -v alice", "group of 'F' retained as alice\n"],
  ])("reports with %s @differential", (command, out) => {
    expect(run(`${command} ${FILE}`, "root").out).toBe(out.replace("F", FILE));
  });

  test("refuses / with --preserve-root", () => {
    expect(run("chown -R --preserve-root bob / /etc/..", "root")).toMatchObject({
      err:
        "chown: it is dangerous to operate recursively on '/'\n" +
        "chown: use --no-preserve-root to override this failsafe\n" +
        "chown: it is dangerous to operate recursively on '/etc/..' (same as '/')\n" +
        "chown: use --no-preserve-root to override this failsafe\n",
      status: 1,
    });
  });
});

describe("chown and chgrp as another user", () => {
  test("may change the group to one of the user's groups", () => {
    expect(run("chgrp devs a.txt").node(FILE)?.group).toBe(2000);
    expect(run("chown :devs a.txt").node(FILE)?.group).toBe(2000);
  });

  test.each([
    ["chown bob a.txt", "changing ownership of 'a.txt': Operation not permitted\n"],
    ["chown :bob a.txt", "changing group of 'a.txt': Operation not permitted\n"],
    ["chgrp bob a.txt", "changing group of 'a.txt': Operation not permitted\n"],
    ["chown alice nope", "cannot access 'nope': No such file or directory\n"],
    ["chown nobody a.txt", "invalid user: ‘nobody’\n"],
    ["chown alice:nope a.txt", "invalid group: ‘alice:nope’\n"],
    ["chown 1000: a.txt", "invalid spec: ‘1000:’\n"],
    ["chown nobody: a.txt", "invalid spec: ‘nobody:’\n"],
    ["chown a.b a.txt", "invalid user: ‘a.b’\n"],
    ["chgrp nope a.txt", "invalid group: ‘nope’\n"],
    ["chown", `missing operand\n${tryHelp("chown")}`],
    ["chown bob", `missing operand after ‘bob’\n${tryHelp("chown")}`],
    [
      "chgrp --reference=nope a.txt",
      "failed to get attributes of 'nope': No such file or directory\n",
    ],
    ["chgrp -R devs docs", "cannot read directory 'docs/closed': Permission denied\n"],
  ])("%s fails", (input, message) => {
    const name = input.split(" ")[0] ?? "";
    expect(run(input)).toMatchObject({ out: "", err: `${name}: ${message}`, status: 1 });
  });

  test("reports failures with -v, and hides errors with -f", () => {
    expect(run("chown -vf bob a.txt nope")).toMatchObject({
      out:
        "failed to change ownership of 'a.txt' from alice to bob\n" +
        "failed to change ownership of 'nope' to bob\n",
      err: "",
      status: 1,
    });
    expect(run("chgrp -vf bob a.txt").out).toBe(
      "failed to change group of 'a.txt' from alice to bob\n",
    );
    expect(run("chown -vf '' nope").out).toBe("failed to change ownership of 'nope'\n");
  });

  test("does not simulate --from", () => {
    expect(run("chown --from=bob alice a.txt").notice).toMatchObject({ option: "--from" });
  });
});
