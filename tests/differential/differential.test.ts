// Compares the simulation with the recordings of real systems (ADR 0189). A case must do exactly
// what the recording says, or `known-differences.ts` must say why it does not.
import { describe, expect, test } from "vitest";

import { readCases } from "./case-files.ts";
import { KNOWN_DIFFERENCES } from "./known-differences.ts";
import { readRecording, recordedOutcome, recordingNames } from "./recording.ts";
import { simulate } from "./simulation.ts";

const CASES = readCases();
const RECORDINGS = recordingNames().map((name) => ({ name, recording: readRecording(name) }));

/** A case as `known-differences.ts` lists it. */
const label = ({ topic, script }: { readonly topic: string; readonly script: string }) =>
  `${topic}: ${script.trimEnd()}`;

test("every case is in a recording", () => {
  // Run `npm run differential:record` after adding or changing cases.
  const missing = CASES.filter((one) =>
    RECORDINGS.every(({ recording }) => recordedOutcome(recording, one) === undefined),
  );
  expect(missing.map(label)).toEqual([]);
});

describe.each(RECORDINGS)("$name", ({ name, recording }) => {
  const groups = KNOWN_DIFFERENCES.filter((group) => group.recording === name);
  const known = new Set(groups.flatMap((group) => group.cases));
  const recorded = CASES.filter((one) => recordedOutcome(recording, one) !== undefined);

  test("the known differences name each case once and only existing ones", () => {
    const listed = groups.flatMap((group) => group.cases);
    expect(listed.filter((one, index) => listed.indexOf(one) !== index)).toEqual([]);
    const existing = new Set(recorded.map(label));
    expect(listed.filter((one) => !existing.has(one))).toEqual([]);
  });

  test.each(recorded.filter((one) => !known.has(label(one))).map((one) => [label(one), one]))(
    "%s",
    (_, one) => {
      expect(simulate(one)).toEqual(recordedOutcome(recording, one));
    },
  );

  test.each(recorded.filter((one) => known.has(label(one))).map((one) => [label(one), one]))(
    "still different: %s",
    (_, one) => {
      const simulated = simulate(one);
      expect(simulated).not.toEqual(recordedOutcome(recording, one));
      const group = groups.find(({ cases }) => cases.includes(label(one)));
      expect("notSimulated" in simulated).toBe(group?.notSimulated ?? false);
    },
  );
});
