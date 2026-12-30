import { inodeOfPath } from "../inode";
import { describe, expect, test } from "vitest";

import { rm } from "./rm";
import { START, testShell, testWorld } from "./files-testing";
import { find } from "./find";

const MINUTE = 60_000;
const DAY = 86_400_000;

const run = testShell(
  testWorld({
    "/home/alice/notes.txt": { content: "hello\n", mtime: START - 10 * MINUTE },
    "/home/alice/README.TXT": { content: "", mode: 0o600 },
    "/home/alice/docs/plan.md": { content: "x".repeat(3000), mtime: START - 3 * DAY },
    "/home/alice/docs/run.sh": { content: "echo\n", mode: 0o755 },
    "/home/alice/docs/old/": { mtime: START - 40 * DAY },
    "/srv/team/a.txt": { owner: "bob", group: "devs", mode: 0o664 },
    "/srv/team/secret/x": { owner: "root" },
    "/srv/team/secret/": { mode: 0o700 },
    "/srv/readable/": { owner: "root", mode: 0o744 },
    "/srv/readable/y": "",
  }),
  [find, rm],
);

/** The lines `find` writes for `args`, without errors. */
function found(args: string): readonly string[] {
  const result = run(`find ${args}`);
  expect(result).toMatchObject({ err: "", status: 0 });
  return result.out.split("\n").slice(0, -1);
}

describe("the walk", () => {
  test("lists the working directory in the stored order", () => {
    const all = [
      ".",
      "./notes.txt",
      "./README.TXT",
      "./docs",
      "./docs/plan.md",
      "./docs/run.sh",
      "./docs/old",
    ];
    expect(found("")).toEqual(all);
    expect(found(". -print")).toEqual(all);
    expect(found("-L -- .")).toEqual(all);
  });

  test.each([
    ["docs notes.txt", ["docs", "docs/plan.md", "docs/run.sh", "docs/old", "notes.txt"]],
    ["docs/", ["docs/", "docs/plan.md", "docs/run.sh", "docs/old"]],
    ["-maxdepth 1", [".", "./notes.txt", "./README.TXT", "./docs"]],
    ["-mindepth 2", ["./docs/plan.md", "./docs/run.sh", "./docs/old"]],
    ["docs -depth", ["docs/plan.md", "docs/run.sh", "docs/old", "docs"]],
    ["/ -maxdepth 1 -name tmp", ["/tmp"]],
    [". -name docs -prune -o -type f -print", ["./notes.txt", "./README.TXT"]],
    [". -type f -print -quit", ["./notes.txt"]],
    [". -name docs -quit", []],
  ])("find %s", (args, expected) => {
    expect(found(args)).toEqual(expected);
  });
});

describe("tests", () => {
  test.each([
    ["-name '*.txt'", ["./notes.txt"]],
    ["-iname '*.txt'", ["./notes.txt", "./README.TXT"]],
    ["-name .", ["."]],
    ["-path './docs/*'", ["./docs/plan.md", "./docs/run.sh", "./docs/old"]],
    ["-ipath '*/DOCS'", ["./docs"]],
    ["-type d", [".", "./docs", "./docs/old"]],
    ["-type l", []],
    ["-type f,d -name docs", ["./docs"]],
    ["-empty", ["./README.TXT", "./docs/old"]],
    ["-size 6 -name docs", []],
    ["-type f -size 1", ["./notes.txt", "./docs/run.sh"]],
    ["-type f -size +2k", ["./docs/plan.md"]],
    ["-type f -size -6c", ["./README.TXT", "./docs/run.sh"]],
    ["-type f -size 0", ["./README.TXT"]],
    ["-mtime 3", ["./docs/plan.md"]],
    ["-mtime +30", ["./docs/old"]],
    ["-type f -mtime -1", ["./notes.txt", "./README.TXT", "./docs/run.sh"]],
    ["-type f -mmin -5", ["./README.TXT", "./docs/run.sh"]],
    ["-mmin 11", ["./notes.txt"]],
    ["-type f -newer notes.txt", ["./README.TXT", "./docs/run.sh"]],
    ["-type f ! -newermt 2023-11-14", ["./docs/plan.md"]],
    ["-type f ! -newermt '2023-11-14 22:10'", ["./notes.txt", "./docs/plan.md"]],
    ["-type f -newermt @1699999999", ["./README.TXT", "./docs/run.sh"]],
    ["-perm 600", ["./README.TXT"]],
    ["-perm u=rw", ["./README.TXT"]],
    ["-type f -perm -u+x", ["./docs/run.sh"]],
    ["-type f -perm /111", ["./docs/run.sh"]],
    ["-name docs -perm /000", ["./docs"]],
    ["-type f -executable", ["./docs/run.sh"]],
    ["-name README.TXT -readable -writable", ["./README.TXT"]],
    ["-links 3", [".", "./docs"]],
    ["-samefile docs/../docs", ["./docs"]],
    [`-inum ${String(inodeOfPath("/home/alice/docs"))}`, ["./docs"]],
    ["-regex '.*/n[a-z]+\\.txt'", ["./notes.txt"]],
    ["-regex notes.txt", []],
    ["-iregex '.*\\.\\(TXT\\|md\\)'", ["./notes.txt", "./README.TXT", "./docs/plan.md"]],
    ["-regextype posix-extended -regex '.*(sh|md)'", ["./docs/plan.md", "./docs/run.sh"]],
    ["-regextype sed -regex '.*o\\{1\\}ld'", ["./docs/old"]],
    ["/srv/team -user bob", ["/srv/team/a.txt"], "root"],
    ["/srv/team -group 2000 -uid 1001 -gid 2000", ["/srv/team/a.txt"], "root"],
    ["-nouser -o -nogroup", []],
    ["-xdev -true -name docs", ["./docs"]],
    ["-false", []],
  ])("find %s", (args, expected, user = "alice") => {
    const result = run(`find ${args}`, user);
    expect(result).toMatchObject({ err: "", status: 0 });
    expect(result.out.split("\n").slice(0, -1)).toEqual(expected);
  });
});

describe("operators", () => {
  test.each([
    ["-name docs -o -name old", ["./docs", "./docs/old"]],
    ["-name docs -or -name old -a -false", ["./docs"]],
    ["'(' -name docs -o -name old ')' -and -empty", ["./docs/old"]],
    ["-type f -not -name '*.*'", []],
    ["-type d ! -name docs", [".", "./docs/old"]],
    ["-false , -name docs", ["./docs"]],
    ["-name docs -print -o -name old", ["./docs"]],
  ])("find %s", (args, expected) => {
    expect(found(args)).toEqual(expected);
  });
});

describe("actions", () => {
  test("-print0 ends names with NUL", () => {
    expect(run("find docs -maxdepth 0 -print0").out).toBe("docs\0");
  });

  test.each([
    ["%p|%f|%h|%P|%H|%d", "docs/plan.md|plan.md|docs|plan.md|docs|1"],
    ["%s %k %b %m %#m %M %n %y %Y", "3000 4 8 644 0644 -rw-r--r-- 1 f f"],
    ["%u %g %U %G%l %F %D", "alice alice 1000 1000 ext4 2049"],
    ["[%6s|%-6s|%06s|%.2f]", "[  3000|3000  |003000|pl]"],
    ["%TY-%Tm-%Td %TH:%TM:%TS %T@", "2023-11-11 22:13:20.0000000000 1699740800.0000000000"],
    ["%t", "Sat Nov 11 22:13:20.0000000000 2023"],
    ["%T+ %TF %TT %TD", "2023-11-11+22:13:20.0000000000 2023-11-11 22:13:20.0000000000 11/11/23"],
    [
      "%Ta %TA %Tb %TB %Th %TI %Tk %Tl %Tp %Ty %TZ",
      "Sat Saturday Nov November Nov 10 22 10 PM 23 UTC",
    ],
    ["%%\\t\\101\\\\\\cignored", "%\tA\\"],
  ])("-printf %s", (format, expected) => {
    expect(run(`find docs -name plan.md -printf '${format}'`)).toMatchObject({
      out: expected,
      err: "",
    });
  });

  test("-printf %h, %P and %i of other files", () => {
    expect(run("find notes.txt -printf '%h [%P] %i\\n'").out).toBe(
      `. [] ${String(inodeOfPath("/home/alice/notes.txt"))}\n`,
    );
  });

  test("-printf warns about what it does not know @differential", () => {
    expect(run("find notes.txt -printf '%q\\q\\n'")).toMatchObject({
      out: "%q\\q\n",
      err:
        "find: warning: unrecognized format directive `%q'\n" +
        "find: warning: unrecognized escape `\\q'\n",
    });
    expect(run("find -printf %a").notice).toMatchObject({ option: "-printf" });
    expect(run("find -printf %Tj").notice).toMatchObject({ option: "-printf" });
  });

  test("-ls writes a long line", () => {
    const inode = String(inodeOfPath("/home/alice/docs")).padStart(9);
    expect(run("find docs -maxdepth 0 -ls").out).toBe(
      `${inode}      4 drwxr-xr-x   3 alice    alice        4096 Nov 14 22:13 docs\n`,
    );
  });

  test("-delete removes the contents first", () => {
    const result = run("find docs -delete");
    expect(result).toMatchObject({ out: "", err: "", status: 0 });
    expect(result.node("/home/alice/docs")).toBeUndefined();
    expect(run("find . -maxdepth 0 -delete").status).toBe(0);
  });

  test("-delete reports what it cannot remove", () => {
    expect(run("find docs -name docs -delete")).toMatchObject({
      err: "find: cannot delete ‘docs’: Directory not empty\n",
      status: 1,
    });
  });
});

describe("-exec", () => {
  test("runs a command for each file, or one for all", () => {
    expect(run("find docs -type f -exec echo a {}={} ';'").out).toBe(
      "a docs/plan.md=docs/plan.md\na docs/run.sh=docs/run.sh\n",
    );
    expect(run("find docs -type f -exec echo a {} + -print").out).toBe(
      "docs/plan.md\ndocs/run.sh\na docs/plan.md docs/run.sh\n",
    );
    expect(run("find docs -name nope -exec echo {} +").out).toBe("");
  });

  test("is a test for the exit status", () => {
    const result = run("find docs -type f -exec cat {}/ ';' -print");
    expect(result.out).toBe("");
    expect(result.status).toBe(0);
    expect(run("find docs -type f -exec cat {}/ {} +").err).toContain("only one instance of {}");
    expect(run("find docs -name plan.md -exec cat nope {} +").status).toBe(1);
  });

  test("keeps the changes of each command", () => {
    const result = run("find . -type f -exec rm {} ';'");
    expect(result.node("/home/alice/notes.txt")).toBeUndefined();
    expect(result.node("/home/alice/docs/run.sh")).toBeUndefined();
    expect(run("find docs -exec rm -r {} ';'")).toMatchObject({
      err: "find: ‘docs’: No such file or directory\n",
      status: 1,
    });
  });

  test("-execdir runs in the directory of the file", () => {
    expect(run("find docs -name run.sh -execdir cat {} ';'").out).toBe("echo\n");
    expect(run("find docs -name run.sh -execdir echo {} ';'").out).toBe("./run.sh\n");
    expect(run("find . -maxdepth 0 -execdir cat notes.txt ';'").out).toBe("hello\n");
    expect(run("find . -execdir echo {} +").notice?.key).toBe("option-not-simulated");
  });

  test("reports a missing command and stops for one that is not simulated", () => {
    expect(run("find docs -maxdepth 0 -exec nope {} ';'")).toMatchObject({
      err: "find: ‘nope’: No such file or directory\n",
      status: 0,
    });
    const stopped = run("find docs -type f -exec rm {} ';' -exec mount ';'");
    expect(stopped.notice).toEqual({ command: "mount", key: "command-not-simulated" });
    expect(stopped.node("/home/alice/docs/plan.md")).toBeUndefined();
    expect(stopped.node("/home/alice/docs/run.sh")).toBeDefined();
  });

  test("-ok asks, which the game cannot answer", () => {
    expect(run("find docs -maxdepth 0 -ok rm -r {} ';'")).toMatchObject({
      err: "< rm ... docs > ? ",
      notice: { command: "find", key: "terminal-input-not-simulated" },
    });
  });
});

describe("errors", () => {
  test("reports missing and closed directories and goes on", () => {
    expect(run("find nope docs -maxdepth 0")).toMatchObject({
      out: "docs\n",
      err: "find: ‘nope’: No such file or directory\n",
      status: 1,
    });
    expect(run("find /srv/team")).toMatchObject({
      out: "/srv/team\n/srv/team/a.txt\n/srv/team/secret\n",
      err: "find: ‘/srv/team/secret’: Permission denied\n",
      status: 1,
    });
    expect(run("find /srv/team/secret -maxdepth 0 -empty")).toMatchObject({
      out: "",
      err: "find: ‘/srv/team/secret’: Permission denied\n",
      status: 1,
    });
  });

  test("reports the files of a directory it may not search @differential", () => {
    expect(run("find /srv/readable")).toMatchObject({
      out: "/srv/readable\n",
      err: "find: ‘/srv/readable/y’: Permission denied\n",
      status: 1,
    });
  });

  test.each([
    ["-name", "missing argument to `-name'"],
    ["-exec echo", "missing argument to `-exec'"],
    ["-exec ';'", "missing argument to `-exec'"],
    ["-foo", "unknown predicate `-foo'"],
    ["-name a b", "paths must precede expression: `b'"],
    [
      "-name notes.txt README.TXT",
      "paths must precede expression: `README.TXT'\n" +
        "find: possible unquoted pattern after predicate `-name'?",
    ],
    ["-maxdepth x", "Expected a positive decimal integer argument to -maxdepth, but got ‘x’"],
    ["-type x", "Unknown argument to -type: x"],
    ["-type fd", "Must separate multiple arguments to -type using: ','"],
    ["-type f,", "Arguments to -type should contain at least one letter"],
    ["-size x", "invalid -size type `x'"],
    ["-size k", "Invalid argument `k' to -size"],
    ["-size 5x", "invalid -size type `x'"],
    ["-mtime x", "invalid argument `x' to `-mtime'"],
    ["-perm xyz", "invalid mode ‘xyz’"],
    ["-user nobody", "invalid user name or UID argument to -user: ‘nobody’"],
    ["-group nope", "invalid group name or GID argument to -group: ‘nope’"],
    ["-newer nope", "‘nope’: No such file or directory"],
    ["-regex '\\('", "failed to compile regular expression '\\(': Unmatched ( or \\("],
    [
      "-o -name a",
      "invalid expression; you have used a binary operator '-o' with nothing before it.",
    ],
    ["-name a -o", "expected an expression after '-o'"],
    ["!", "expected an expression after '!'"],
    [
      "'('",
      "invalid expression; expected to find a ')' but didn't see one.  Perhaps you need an extra predicate after '('",
    ],
    ["'(' ')'", "invalid expression; empty parentheses are not allowed."],
    [
      "'(' -name a",
      "invalid expression; I was expecting to find a ')' somewhere but did not see one.",
    ],
    ["-name a ')'", "you have too many ')'"],
    ["'(' -name a -o ')'", "expected an expression between '-o' and ')'"],
    [
      "-prune -delete",
      "The -delete action automatically turns on -depth, but -prune does nothing when -depth " +
        "is in effect.  If you want to carry on anyway, just explicitly use the -depth option.",
    ],
  ])("find . %s @differential", (args, message) => {
    expect(run(`find . ${args}`)).toMatchObject({ out: "", err: `find: ${message}\n`, status: 1 });
  });

  test("warns on a terminal, but not in a pipe or with -nowarn", () => {
    const late = run("find docs -name old -maxdepth 1");
    expect(late.out).toBe("docs/old\n");
    expect(late.err).toMatch(
      /^find: warning: you have specified the global option -maxdepth after the argument -name,/u,
    );
    expect(run("find docs -name a/b").err).toContain("Did you mean ‘-wholename’?");
    expect(run("find docs -iname a/b").err).toContain("Did you mean ‘-iwholename’?");
    expect(run("echo | find docs -name old -maxdepth 1").err).toBe("");
    expect(run("find docs -nowarn -name old -depth").err).toBe("");
  });

  test.each(["-atime", "-newerat", "-fprint", "-D"])("does not simulate %s", (option) => {
    expect(run(`find ${option} 1`).notice).toMatchObject({ key: "option-not-simulated", option });
  });

  test("does not simulate other dates, expressions and very complex patterns", () => {
    expect(run("find -newermt yesterday").notice).toMatchObject({ option: "-newermt" });
    expect(run("find -newermt 2023-02-30").notice).toMatchObject({ option: "-newermt" });
    expect(run("find -regextype awk").notice).toMatchObject({ option: "-regextype awk" });
    expect(run("find -regextype egrep -regex '((a{1,1000}){1,1000})'").notice?.key).toBe(
      "complex-pattern-not-simulated",
    );
  });
});
