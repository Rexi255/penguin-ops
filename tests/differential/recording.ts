// A recording: what the cases of the differential tests did on a real system (ADR 0189). The
// repository keeps recordings as JSON files, so that a changed result shows up in a review.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import type { DifferentialCase } from "./case-files.ts";

/** What a case wrote and its exit status. */
export interface Outcome {
  readonly stdout: string;
  readonly stderr: string;
  readonly status: number;
}

/** What the case `script` did after its topic's setup. */
export interface RecordedCase extends Outcome {
  readonly script: string;
}

/** The recorded cases of one case file and the setup they ran with. */
export interface RecordedTopic {
  readonly setup: string;
  readonly cases: readonly RecordedCase[];
}

export interface Recording {
  /** The system and the versions of its tools, one line each. */
  readonly system: readonly string[];
  /** By the name of the case file. */
  readonly topics: Readonly<Record<string, RecordedTopic>>;
}

export const RECORDINGS_DIRECTORY = join(import.meta.dirname, "recordings");

const EXTENSION = ".json";

/** The names of the recordings in the repository, such as `git-bash`. */
export function recordingNames(): readonly string[] {
  return readdirSync(RECORDINGS_DIRECTORY)
    .filter((name) => name.endsWith(EXTENSION))
    .map((name) => name.slice(0, -EXTENSION.length))
    .sort();
}

export function recordingFile(name: string): string {
  return join(RECORDINGS_DIRECTORY, `${name}${EXTENSION}`);
}

/** The recording `name`, or undefined if the repository has none with this name. */
export function readRecording(name: string): Recording | undefined {
  const file = recordingFile(name);
  return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as Recording) : undefined;
}

/** What `differentialCase` did in `recording`; undefined if it or its setup is new or changed. */
export function recordedOutcome(
  recording: Recording | undefined,
  { topic, setup, script }: DifferentialCase,
): Outcome | undefined {
  const recorded = recording?.topics[topic];
  if (recorded?.setup !== setup) {
    return undefined;
  }
  const found = recorded.cases.find((candidate) => candidate.script === script);
  return found && { stdout: found.stdout, stderr: found.stderr, status: found.status };
}

/**
 * The recording of `cases` with the outcomes from `outcomeOf`. Cases without an outcome are left
 * out, and so are recorded cases that no case file has any more.
 */
export function createRecording(
  system: readonly string[],
  cases: readonly DifferentialCase[],
  outcomeOf: (differentialCase: DifferentialCase) => Outcome | undefined,
): Recording {
  const topics: Record<string, { setup: string; cases: RecordedCase[] }> = {};
  for (const differentialCase of cases) {
    const { topic, setup, script } = differentialCase;
    const outcome = outcomeOf(differentialCase);
    if (outcome !== undefined) {
      topics[topic] ??= { setup, cases: [] };
      topics[topic].cases.push({ script, ...outcome });
    }
  }
  return { system, topics };
}

/** What the reference script wrote: the system and the outcome of each case by its number. */
export interface ReferenceOutput {
  readonly system: readonly string[];
  readonly outcomes: ReadonlyMap<number, Outcome>;
}

/** Reads the output of the reference script (`reference-script.ts`). */
export function parseReferenceOutput(text: string): ReferenceOutput {
  const system: string[] = [];
  const outcomes = new Map<number, Outcome>();
  for (const line of text.split(/\r?\n/u).filter((part) => part !== "")) {
    const result = /^case (\d+) (\d+) out:(\S*) err:(\S*)$/u.exec(line);
    if (result !== null) {
      const [, number, status, stdout = "", stderr = ""] = result;
      outcomes.set(Number(number), {
        stdout: decode(stdout),
        stderr: decode(stderr),
        status: Number(status),
      });
    } else if (line.startsWith("system ")) {
      system.push(line.slice("system ".length));
    } else {
      throw new Error(`the reference script wrote an unexpected line: ${line}`);
    }
  }
  return { system, outcomes };
}

function decode(base64: string): string {
  return Buffer.from(base64, "base64").toString("utf8");
}
