import { describe, expect, test } from "vitest";

import { createGameClock } from "../clock";
import { createCommandLookup } from "../command-registry";
import { runScript, type ScriptResult, type ShellEvent } from "../interpreter";
import { parse } from "../parser";
import { createSession, type Session } from "../session";
import { buildWorld } from "../world-builder";
import { COMMANDS } from ".";

const START = 1_700_000_000_000;

const LOG = "INFO start\nERROR disk full\ninfo retry\nWARN slow\nerror: again\n";

const world = buildWorld(
  {
    hosts: [
      {
        name: "ws01",
        groups: [
          { name: "root", gid: 0 },
          { name: "alice", gid: 1000 },
        ],
        users: [
          { name: "root", uid: 0 },
          { name: "alice", uid: 1000 },
        ],
        files: {
          "/home/alice/app.log": LOG,
          "/home/alice/notes.txt": "cat\nconcat\ndog\n",
          "/home/alice/partial.txt": "no newline here",
          "/home/alice/empty.txt": "",
          "/home/alice/data.bin": "head\0ERROR inside\n",
          "/home/alice/secret.txt": { content: "ERROR secret\n", mode: 0o200 },
          "/home/alice/logs/a.log": "ERROR in a\n",
          "/home/alice/logs/sub/b.log": "fine\nERROR in b\n",
          "/home/alice/logs/clean.log": "all fine\n",
          "/home/alice/locked/": { mode: 0o300 },
          "/home/alice/locked/x.log": "ERROR hidden\n",
          "/home/alice/plain/": {},
          "/home/alice/plain/one.txt": "ERROR one\n",
          "/home/alice/many-a.txt": `ERROR first\n${"a".repeat(60)}\n`,
        },
      },
    ],
  },
  createGameClock(START),
);

const alice = createSession(world, "ws01", "alice");

const commands = createCommandLookup(COMMANDS);

function run(input: string, session: Session = alice): ScriptResult {
  const parsed = parse(input);
  if (!parsed.ok) {
    throw new Error(`test input does not parse: ${input}`);
  }
  return runScript({
    world,
    session,
    script: parsed.script,
    commands,
    clock: createGameClock(START),
    terminal: { columns: 80 },
  });
}

function stdout(text: string): ShellEvent {
  return { kind: "output", stream: "stdout", text };
}

function stderr(text: string): ShellEvent {
  return { kind: "output", stream: "stderr", text };
}

const USAGE =
  "Usage: grep [OPTION]... PATTERNS [FILE]...\nTry 'grep --help' for more information.\n";

describe("grep: lines", () => {
  test("prints the matching lines with exit status 0", () => {
    const result = run("grep ERROR app.log");
    expect(result.events).toEqual([stdout("ERROR disk full\n")]);
    expect(result.session.exitStatus).toBe(0);
  });

  test("exits with 1 when no line matches", () => {
    const result = run("grep nothing app.log");
    expect(result.events).toEqual([]);
    expect(result.session.exitStatus).toBe(1);
  });

  test("adds a line break to a last line without one", () => {
    expect(run("grep here partial.txt").events).toEqual([stdout("no newline here\n")]);
  });

  test("an empty pattern matches every line", () => {
    expect(run("grep '' notes.txt").events).toEqual([stdout("cat\nconcat\ndog\n")]);
  });

  test("reads basic regular expressions", () => {
    expect(run("grep '^[A-Z]* ' app.log").events).toEqual([
      stdout("INFO start\nERROR disk full\nWARN slow\n"),
    ]);
  });

  test("a pattern with a line break is two patterns", () => {
    expect(run("grep 'WARN\nretry' app.log").events).toEqual([stdout("info retry\nWARN slow\n")]);
  });

  test("names the file before each line with several files", () => {
    expect(run("grep cat notes.txt app.log notes.txt").events).toEqual([
      stdout("notes.txt:cat\nnotes.txt:concat\nnotes.txt:cat\nnotes.txt:concat\n"),
    ]);
  });
});

describe("grep: options", () => {
  test("-v with only empty patterns reads nothing, but other patterns are searched", () => {
    expect(run("grep -v '' nosuch").events).toEqual([]);
    const other = run("grep -v -e '' -e x nosuch");
    expect(other.events).toEqual([stderr("grep: nosuch: No such file or directory\n")]);
    expect(other.session.exitStatus).toBe(2);
  });

  test("@differential -vL with an empty pattern still reads the file and lists it", () => {
    const result = run("grep -vL '' notes.txt");
    expect(result.events).toEqual([stdout("notes.txt\n")]);
    expect(result.session.exitStatus).toBe(1);
  });

  test("-rl . names the files with ./ in front", () => {
    const result = run("grep -rl ERROR .");
    expect(result.events).toEqual([
      stdout("./app.log\n./data.bin\n"),
      stderr("grep: ./secret.txt: Permission denied\n"),
      stdout("./logs/a.log\n./logs/sub/b.log\n"),
      stderr("grep: ./locked: Permission denied\n"),
      stdout("./plain/one.txt\n./many-a.txt\n"),
    ]);
  });

  test.each(["-i", "-y", "--ignore-case"])("%s ignores case", (option) => {
    expect(run(`grep ${option} error app.log`).events).toEqual([
      stdout("ERROR disk full\nerror: again\n"),
    ]);
  });

  test("--no-ignore-case undoes -i", () => {
    expect(run("grep -i --no-ignore-case error app.log").events).toEqual([
      stdout("error: again\n"),
    ]);
  });

  test.each(["-v", "--invert-match"])("%s selects the lines that do not match", (option) => {
    expect(run(`grep ${option} -i error app.log`).events).toEqual([
      stdout("INFO start\ninfo retry\nWARN slow\n"),
    ]);
  });

  test.each(["-n", "--line-number"])("%s numbers the lines", (option) => {
    expect(run(`grep ${option} -i info app.log`).events).toEqual([
      stdout("1:INFO start\n3:info retry\n"),
    ]);
  });

  test("the file name comes before the line number", () => {
    expect(run("grep -Hn dog notes.txt").events).toEqual([stdout("notes.txt:3:dog\n")]);
  });

  test.each(["-c", "--count"])("%s counts the selected lines", (option) => {
    expect(run(`grep ${option} -i error app.log notes.txt`).events).toEqual([
      stdout("app.log:2\nnotes.txt:0\n"),
    ]);
  });

  test("-c with -v counts the other lines", () => {
    expect(run("grep -cv cat notes.txt").events).toEqual([stdout("1\n")]);
  });

  test.each(["-l", "--files-with-matches"])("%s lists the files with a selected line", (option) => {
    const result = run(`grep ${option} cat app.log notes.txt notes.txt`);
    expect(result.events).toEqual([stdout("notes.txt\nnotes.txt\n")]);
    expect(result.session.exitStatus).toBe(0);
  });

  test("-L lists the files without one, with the exit status of the lines", () => {
    const result = run("grep -L cat app.log notes.txt");
    expect(result.events).toEqual([stdout("app.log\n")]);
    expect(result.session.exitStatus).toBe(0);
    expect(run("grep -L zebra notes.txt").session.exitStatus).toBe(1);
  });

  test("-l overrides -c", () => {
    expect(run("grep -lc cat notes.txt").events).toEqual([stdout("notes.txt\n")]);
  });

  test.each(["-q", "--quiet", "--silent"])(
    "%s prints nothing and only sets the exit status",
    (option) => {
      const found = run(`grep ${option} cat notes.txt`);
      expect(found.events).toEqual([]);
      expect(found.session.exitStatus).toBe(0);
      expect(run(`grep ${option} zebra notes.txt`).session.exitStatus).toBe(1);
    },
  );

  test("-q exits at the first selected line, even after an error", () => {
    const result = run("grep -q cat missing.txt notes.txt missing2.txt");
    expect(result.events).toEqual([stderr("grep: missing.txt: No such file or directory\n")]);
    expect(result.session.exitStatus).toBe(0);
  });

  test.each(["-w", "--word-regexp"])("%s matches whole words only", (option) => {
    expect(run(`grep ${option} cat notes.txt`).events).toEqual([stdout("cat\n")]);
  });

  test.each(["-x", "--line-regexp"])("%s matches whole lines only", (option) => {
    expect(run(`grep ${option} 'c.t' notes.txt`).events).toEqual([stdout("cat\n")]);
    expect(run(`grep ${option} -e at -e dog notes.txt`).events).toEqual([stdout("dog\n")]);
  });

  test.each(["-e", "--regexp"])(
    "%s gives the patterns, so the first operand is a file",
    (option) => {
      expect(run(`grep ${option} dog ${option} WARN notes.txt app.log`).events).toEqual([
        stdout("notes.txt:dog\napp.log:WARN slow\n"),
      ]);
    },
  );

  test("-e protects a pattern that starts with -", () => {
    expect(run("echo 'a -v b' | grep -e -v").events).toEqual([stdout("a -v b\n")]);
  });

  test.each(["-E", "--extended-regexp"])("%s reads extended regular expressions", (option) => {
    expect(run(`grep ${option} 'cat|dog' notes.txt`).events).toEqual([
      stdout("cat\nconcat\ndog\n"),
    ]);
  });

  test.each(["-F", "--fixed-strings", "--fixed-regexp"])("%s reads fixed strings", (option) => {
    expect(run(`grep ${option} 'r.y' app.log`).events).toEqual([]);
    expect(run(`grep ${option} -i 'error:' app.log`).events).toEqual([stdout("error: again\n")]);
  });

  test("-G reads basic regular expressions again", () => {
    expect(run("grep -G 'cat|dog' notes.txt").session.exitStatus).toBe(1);
  });

  test("-h leaves out the file names, -H always shows them", () => {
    expect(run("grep -h dog notes.txt notes.txt").events).toEqual([stdout("dog\ndog\n")]);
    expect(run("grep -H dog notes.txt").events).toEqual([stdout("notes.txt:dog\n")]);
  });
});

describe("grep: standard input", () => {
  test("reads standard input without a file operand", () => {
    expect(run("cat notes.txt | grep dog").events).toEqual([stdout("dog\n")]);
  });

  test("names standard input (standard input)", () => {
    expect(run("cat notes.txt | grep -c dog - notes.txt").events).toEqual([
      stdout("(standard input):1\nnotes.txt:1\n"),
    ]);
  });

  test("the terminal stops the input with a notice", () => {
    const result = run("grep dog");
    expect(result.events).toEqual([
      { kind: "notice", command: "grep", notice: { key: "terminal-input-not-simulated" } },
    ]);
  });

  test("a directory as standard input is an error", () => {
    expect(run("grep dog < logs").events).toEqual([
      stderr("grep: (standard input): Is a directory\n"),
    ]);
  });
});

describe("grep: errors with files", () => {
  test.each([
    ["missing.txt", "No such file or directory"],
    ["notes.txt/x", "Not a directory"],
    ["secret.txt", "Permission denied"],
    ["logs", "Is a directory"],
  ])("%s: %s, with exit status 2", (operand, message) => {
    const result = run(`grep ERROR ${operand}`);
    expect(result.events).toEqual([stderr(`grep: ${operand}: ${message}\n`)]);
    expect(result.session.exitStatus).toBe(2);
  });

  test("an error makes the exit status 2 even when lines were found", () => {
    const result = run("grep dog missing.txt notes.txt");
    expect(result.events).toEqual([
      stderr("grep: missing.txt: No such file or directory\n"),
      stdout("notes.txt:dog\n"),
    ]);
    expect(result.session.exitStatus).toBe(2);
  });

  test.each(["-s", "--no-messages"])("%s hides the messages, but not the exit status", (option) => {
    const result = run(`grep ${option} dog missing.txt logs notes.txt`);
    expect(result.events).toEqual([stdout("notes.txt:dog\n")]);
    expect(result.session.exitStatus).toBe(2);
  });

  test("a binary file shows a message instead of its lines", () => {
    const result = run("grep ERROR data.bin");
    expect(result.events).toEqual([stderr("grep: data.bin: binary file matches\n")]);
    expect(result.session.exitStatus).toBe(0);
    expect(run("grep -c ERROR data.bin").events).toEqual([stdout("1\n")]);
  });

  test("refuses to read the file it writes to", () => {
    const result = run("grep dog notes.txt app.log > app.log");
    expect(result.events).toEqual([stderr("grep: app.log: input file is also the output\n")]);
    expect(result.session.exitStatus).toBe(2);
  });

  test("may read the file it writes to when it prints no lines", () => {
    expect(run("grep -c dog notes.txt >> notes.txt").session.exitStatus).toBe(0);
  });
});

describe("grep -r", () => {
  test.each(["-r", "-R", "--recursive", "--dereference-recursive"])(
    "@differential %s searches directories with their names before each line",
    (option) => {
      expect(run(`grep ${option} ERROR logs`).events).toEqual([
        stdout("logs/a.log:ERROR in a\nlogs/sub/b.log:ERROR in b\n"),
      ]);
    },
  );

  test("@differential searches the working directory without operands, without ./", () => {
    const result = run("cd logs && grep -r ERROR");
    expect(result.events).toEqual([stdout("a.log:ERROR in a\nsub/b.log:ERROR in b\n")]);
  });

  test("@differential keeps ./ for an explicit .", () => {
    expect(run("cd logs && grep -rl ERROR .").events).toEqual([stdout("./a.log\n./sub/b.log\n")]);
  });

  test("shows no names for a single file operand", () => {
    expect(run("grep -r ERROR logs/a.log").events).toEqual([stdout("ERROR in a\n")]);
  });

  test("@differential -h leaves out the names", () => {
    expect(run("grep -rh ERROR logs").events).toEqual([stdout("ERROR in a\nERROR in b\n")]);
  });

  test("reports a directory it cannot read and goes on", () => {
    const result = run("grep -r ERROR locked plain");
    expect(result.events).toEqual([
      stderr("grep: locked: Permission denied\n"),
      stdout("plain/one.txt:ERROR one\n"),
    ]);
    expect(result.session.exitStatus).toBe(2);
  });

  test("@differential -c counts per file", () => {
    expect(run("grep -rc ERROR logs").events).toEqual([
      stdout("logs/a.log:1\nlogs/sub/b.log:1\nlogs/clean.log:0\n"),
    ]);
  });
});

describe("grep: pattern errors and warnings", () => {
  test("an invalid pattern is an error with exit status 2", () => {
    const result = run("grep '[abc' app.log");
    expect(result.events).toEqual([stderr("grep: Unmatched [, [^, [:, [., or [=\n")]);
    expect(result.session.exitStatus).toBe(2);
  });

  test("each invalid pattern is reported", () => {
    expect(run("grep -e '\\(' -e 'a\\' app.log").events).toEqual([
      stderr("grep: Unmatched ( or \\(\ngrep: Trailing backslash\n"),
    ]);
  });

  test("a stray backslash gives a warning, and grep goes on", () => {
    const result = run("grep 'disk\\ full' app.log");
    expect(result.events).toEqual([
      stderr("grep: warning: stray \\ before white space\n"),
      stdout("ERROR disk full\n"),
    ]);
    expect(result.session.exitStatus).toBe(0);
  });

  test("[:space:] without its brackets is an error", () => {
    expect(run("grep '[:space:]' app.log").events).toEqual([
      stderr("grep: character class syntax is [[:space:]], not [:space:]\n"),
    ]);
  });

  test("-F reads no regular expression, so nothing is invalid", () => {
    expect(run("grep -F '[abc' app.log").session.exitStatus).toBe(1);
  });
});

describe("grep: the game's matcher (ADR 0171)", () => {
  test("a nested repetition that backtracking JavaScript needs minutes for is answered at once", () => {
    const line = "the printer on floor two is not working again";
    const result = run(
      `echo '${line}' | grep -E '([a-z]+ ?)+:'; echo '${line}:' | grep -E '([a-z]+ ?)+:'`,
    );
    expect(result.events).toEqual([stdout(`${line}:\n`)]);
    expect(result.session.exitStatus).toBe(0);
  });

  test("a pattern too large for the matcher stops the input with a game notice", () => {
    const result = run("grep -E '(a{1,1000}){1,1000}' app.log; echo after");
    expect(result.events).toEqual([
      {
        kind: "notice",
        command: "grep",
        notice: { key: "complex-pattern-not-simulated" },
      },
    ]);
    expect(result.session.exitStatus).toBe(1);
  });

  // The search uses up the matcher's whole step budget. With coverage and all other tests running
  // that takes more than Vitest's 5 seconds on a laptop, so the test has more time.
  test(
    "a search that needs too many steps stops after the lines it printed",
    { timeout: 120_000 },
    () => {
      const result = run("grep '\\(a*\\)*\\(a*\\)*\\1b\\|ERROR' many-a.txt; echo after");
      expect(result.events).toEqual([
        stdout("ERROR first\n"),
        { kind: "notice", command: "grep", notice: { key: "complex-pattern-not-simulated" } },
      ]);
    },
  );
});

describe("grep: usage", () => {
  test("without a pattern prints the usage", () => {
    const result = run("grep");
    expect(result.events).toEqual([stderr(USAGE)]);
    expect(result.session.exitStatus).toBe(2);
  });

  test("an invalid option prints glibc's message and the usage", () => {
    const result = run("grep -k dog notes.txt");
    expect(result.events).toEqual([stderr(`grep: invalid option -- 'k'\n${USAGE}`)]);
    expect(result.session.exitStatus).toBe(2);
  });

  test("@differential two different matchers conflict", () => {
    const result = run("grep -E -F dog notes.txt");
    expect(result.events).toEqual([stderr("grep: conflicting matchers specified\n")]);
    expect(result.session.exitStatus).toBe(2);
    expect(run("grep -E -E dog notes.txt").session.exitStatus).toBe(0);
  });

  test("-v with an empty pattern selects nothing and reads nothing", () => {
    const result = run("grep -v '' missing.txt");
    expect(result.events).toEqual([]);
    expect(result.session.exitStatus).toBe(1);
  });

  test.each([
    ["grep --color=always dog notes.txt", "--color"],
    ["grep --color dog notes.txt", "--color"],
    ["grep -P dog notes.txt", "-P"],
    ["grep -z dog notes.txt", "-z"],
    ["grep --help", "--help"],
  ])("%s gives a notice", (input, option) => {
    expect(run(input).events).toEqual([
      { kind: "notice", command: "grep", notice: { key: "option-not-simulated", option } },
    ]);
  });
});

/** What `input` writes to standard output, and its exit status. */
function outcome(input: string): { readonly text: string; readonly status: number } {
  const { events, session } = run(input);
  const text = events.map((event) => (event.kind === "output" ? event.text : `<${event.kind}>`));
  return { text: text.join(""), status: session.exitStatus };
}

describe("grep: context", () => {
  test.each([
    ["grep -A1 ERROR app.log", "ERROR disk full\ninfo retry\n"],
    ["grep -B1 -n ERROR app.log", "1-INFO start\n2:ERROR disk full\n"],
    ["grep -C1 -e WARN app.log", "info retry\nWARN slow\nerror: again\n"],
    ["grep -1 -B0 WARN app.log", "WARN slow\nerror: again\n"],
    ["grep -A0 -i error app.log", "ERROR disk full\n--\nerror: again\n"],
    ["grep -A0 --group-separator='#' -i error app.log", "ERROR disk full\n#\nerror: again\n"],
    ["grep -A0 --no-group-separator -i error app.log", "ERROR disk full\nerror: again\n"],
    // Groups that touch have no separator between them.
    ["grep -A1 -e INFO -e ERROR app.log", "INFO start\nERROR disk full\ninfo retry\n"],
    ["grep -HB1 cat notes.txt", "notes.txt:cat\nnotes.txt:concat\n"],
    [
      "grep -A9 ERROR logs/a.log logs/sub/b.log",
      "logs/a.log:ERROR in a\n--\nlogs/sub/b.log:ERROR in b\n",
    ],
  ])("%s", (input, text) => {
    expect(outcome(input)).toEqual({ text, status: 0 });
  });

  test.each([
    ["grep -A x dog notes.txt", "grep: x: invalid context length argument\n"],
    ["grep -C -1 dog notes.txt", "grep: -1: invalid context length argument\n"],
    ["grep -m x dog notes.txt", "grep: invalid max count\n"],
    ["grep --binary-files=x dog notes.txt", "grep: unknown binary-files type\n"],
  ])("%s fails", (input, text) => {
    expect(outcome(input)).toEqual({ text, status: 2 });
  });
});

describe("grep: parts of lines", () => {
  test.each([
    ["grep -o cat notes.txt", "cat\ncat\n"],
    ["grep -on '[a-z]*o' app.log", "3:info\n4:slo\n5:erro\n"],
    // The longest match counts, whichever pattern finds it.
    ["grep -o -e con -e conc notes.txt", "conc\n"],
    ["grep -oE 'con|conca' notes.txt", "conca\n"],
    // Offsets count bytes.
    ["echo 'größe größe' | grep -ob größe", "0:größe\n8:größe\n"],
    // Empty matches are not written.
    ["grep -o 'x*' notes.txt", ""],
    ["grep -oA1 cat notes.txt", "cat\ncat\n"],
    ["grep -b dog notes.txt", "11:dog\n"],
    ["grep -Tn dog notes.txt", " 3:\tdog\n"],
    ["echo dog | grep -Tb dog", "                  0:\tdog\n"],
    ["grep -Tn dog < notes.txt", " 3:\tdog\n"],
  ])("%s", (input, text) => {
    expect(outcome(input)).toEqual({ text, status: 0 });
  });

  test("-m stops after some lines, but still writes the context", () => {
    expect(outcome("grep -m1 -A1 cat notes.txt")).toEqual({ text: "cat\nconcat\n", status: 0 });
    expect(outcome("grep -m1 -c cat notes.txt")).toEqual({ text: "1\n", status: 0 });
    expect(outcome("grep -m0 cat notes.txt")).toEqual({ text: "", status: 1 });
    expect(outcome("grep -m-1 cat notes.txt")).toEqual({ text: "cat\nconcat\n", status: 0 });
  });

  test("a pattern that is too large for -o gives a notice", () => {
    const nested = "\\(".repeat(3) + "a" + "\\{200\\}\\)".repeat(3);
    expect(run(`grep -o '${nested}' notes.txt`).events).toEqual([
      { kind: "notice", command: "grep", notice: { key: "complex-pattern-not-simulated" } },
    ]);
  });
});

describe("grep: choice of files and patterns", () => {
  test.each([
    ["grep -r --include='a*' ERROR logs", "logs/a.log:ERROR in a\n"],
    ["grep -r --exclude='a*' ERROR logs", "logs/sub/b.log:ERROR in b\n"],
    ["grep -r --exclude-dir=sub/ ERROR logs", "logs/a.log:ERROR in a\n"],
    // The last option that matches decides.
    ["grep -r --include='*.log' --exclude='b*' ERROR logs", "logs/a.log:ERROR in a\n"],
    ["grep --include='*.log' cat notes.txt app.log; echo $?", "1\n"],
    ["grep --exclude=notes.txt cat ./notes.txt; echo $?", "1\n"],
    ["grep -r --exclude-dir=logs ERROR logs; echo $?", "1\n"],
    ["printf 'dog\\ncon\\n' > pats; grep -f pats notes.txt", "concat\ndog\n"],
    ["echo dog | grep -f - notes.txt", "dog\n"],
    ["echo dog | grep -f - - notes.txt", "notes.txt:dog\n"],
    ["grep -f empty.txt notes.txt; echo $?", "1\n"],
    ["grep -vf empty.txt notes.txt", "cat\nconcat\ndog\n"],
    ["grep -cZ dog notes.txt app.log", "notes.txt\u00001\napp.log\u00000\n"],
    ["grep -lZ dog notes.txt", "notes.txt\u0000"],
    ["echo dog | grep -H --label=input dog", "input:dog\n"],
    ["grep --color=never --line-buffered dog notes.txt", "dog\n"],
  ])("%s", (input, text) => {
    expect(outcome(input)).toEqual({ text, status: 0 });
  });

  test("a file of -f that cannot be read ends grep", () => {
    expect(outcome("grep -f nosuch notes.txt")).toEqual({
      text: "grep: nosuch: No such file or directory\n",
      status: 2,
    });
    expect(outcome("grep -f logs notes.txt")).toEqual({
      text: "grep: logs: Is a directory\n",
      status: 2,
    });
  });

  test("-f - at the terminal gives a notice", () => {
    expect(run("grep -f - notes.txt").events).toEqual([
      { kind: "notice", command: "grep", notice: { key: "terminal-input-not-simulated" } },
    ]);
  });
});

describe("grep: binary files", () => {
  test.each([
    ["grep -a ERROR data.bin", "head\u0000ERROR inside\n", 0],
    ["grep --binary-files=text -c '' data.bin", "1\n", 0],
    // A NUL byte ends a line in a binary file.
    ["grep -c '' data.bin", "2\n", 0],
    ["grep -I ERROR data.bin", "", 1],
    ["grep --binary-files=binary ERROR data.bin", "grep: data.bin: binary file matches\n", 0],
  ])("%s", (input, text, status) => {
    expect(outcome(input)).toEqual({ text, status });
  });
});
