// Command-line entry of `npm run differential:record` (ADR 0189), which records what the cases of
// the differential tests do on a real system.
//
//   npm run differential:record                       new and changed cases with this machine's Bash:
//                                                     Git Bash on Windows, else the system's own
//   npm run differential:record -- --all              every case
//   npm run differential:record -- --script <file>    only write the script, for another machine
//   npm run differential:record -- --import <file> <name>
//                                                     store that script's output as recording <name>
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, resolve } from "node:path";

import { type DifferentialCase, readCases } from "./case-files.ts";
import { withGlibcOptionMessages } from "./cygwin.ts";
import {
  createRecording,
  type Outcome,
  parseReferenceOutput,
  readRecording,
  recordedOutcome,
  recordingFile,
  type Recording,
} from "./recording.ts";
import { referenceScript } from "./reference-script.ts";

const USAGE =
  "usage: npm run differential:record [-- --all | --script <file> | --import <file> <name>]";

/** The locale of Debian's English installation. */
const DEBIAN_LOCALE = "en_US.UTF-8";

/** Cygwin sorts names of en_US by the rules of Windows; C.UTF-8 is the same everywhere. */
const GIT_BASH_LOCALE = "C.UTF-8";

/** Paths are relative to where npm was started (INIT_CWD), not to this script. */
function fromCaller(path: string): string {
  return isAbsolute(path) ? path : resolve(process.env["INIT_CWD"] ?? process.cwd(), path);
}

/** Git Bash's own `bash.exe`; `bash` in the PATH of Windows would be the one of WSL. */
function gitBash(): string {
  const git = spawnSync("git", ["--exec-path"], { encoding: "utf8" });
  // C:/Program Files/Git/mingw64/libexec/git-core
  let folder = git.stdout.trim();
  while (folder !== dirname(folder)) {
    folder = dirname(folder);
    const bash = join(folder, "usr", "bin", "bash.exe");
    if (existsSync(bash)) {
      return bash;
    }
  }
  throw new Error("Git Bash was not found next to Git.");
}

function runScript(bash: string, script: string): string {
  const folder = mkdtempSync(join(tmpdir(), "penguin-ops-differential-"));
  try {
    const file = join(folder, "differential.sh");
    writeFileSync(file, script);
    const result = spawnSync(bash, [file.replaceAll("\\", "/")], {
      encoding: "utf8",
      maxBuffer: 2 ** 28,
      env: { PATH: "/usr/bin:/bin" },
      stdio: ["ignore", "pipe", "inherit"],
    });
    if (result.status !== 0) {
      throw new Error(`The reference script failed with ${String(result.error ?? result.status)}.`);
    }
    return result.stdout;
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

function store(name: string, recording: Recording): void {
  const count = Object.values(recording.topics).reduce((sum, { cases }) => sum + cases.length, 0);
  writeFileSync(recordingFile(name), `${JSON.stringify(recording, undefined, 2)}\n`);
  console.log(`${recordingFile(name)} has ${String(count)} cases.`);
}

/** Records on this machine: the cases without a recorded outcome, or all of them. */
function recordHere(cases: readonly DifferentialCase[], all: boolean): void {
  const isWindows = process.platform === "win32";
  const name = isWindows ? "git-bash" : "local";
  const old = all ? undefined : readRecording(name);
  const missing = cases.filter((one) => recordedOutcome(old, one) === undefined);
  console.log(`Recording ${String(missing.length)} of ${String(cases.length)} cases ...`);
  const locale = isWindows ? GIT_BASH_LOCALE : DEBIAN_LOCALE;
  const output = parseReferenceOutput(
    runScript(isWindows ? gitBash() : "/bin/bash", referenceScript(missing, locale)),
  );
  const toStored = ({ stdout, stderr, status }: Outcome): Outcome => ({
    stdout,
    stderr: isWindows ? withGlibcOptionMessages(stderr) : stderr,
    status,
  });
  const recorded = new Map(
    missing.map((one, index) => {
      const outcome = output.outcomes.get(index);
      return [one, outcome && toStored(outcome)];
    }),
  );
  store(
    name,
    createRecording(output.system, cases, (one) => recorded.get(one) ?? recordedOutcome(old, one)),
  );
}

function main(argv: readonly string[]): void {
  const [option, file, name, ...rest] = argv;
  const cases = readCases();
  if (option === undefined || (option === "--all" && file === undefined)) {
    recordHere(cases, option === "--all");
  } else if (option === "--script" && file !== undefined && name === undefined) {
    writeFileSync(fromCaller(file), referenceScript(cases, DEBIAN_LOCALE));
    console.log(`Run it as a normal user of a Debian 13 machine: bash ${file} > recording.txt`);
  } else if (option === "--import" && file && name && rest.length === 0) {
    const { system, outcomes } = parseReferenceOutput(readFileSync(fromCaller(file), "utf8"));
    if (outcomes.size !== cases.length) {
      throw new Error("The case files changed since the script was written. Run a new one.");
    }
    const numbers = new Map(cases.map((one, index) => [one, index]));
    store(
      name,
      createRecording(system, cases, (one) => outcomes.get(numbers.get(one) ?? -1)),
    );
  } else {
    throw new Error(USAGE);
  }
}

try {
  main(process.argv.slice(2));
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
