// Reads the case files of the differential tests (ADR 0189). A case file is a Bash file whose
// paragraphs, separated by empty lines, are the cases. Its first paragraph is the setup, which
// prepares the working directory for each of them.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** A script that runs in the simulation and on a real system. */
export interface DifferentialCase {
  /** The name of the case file without its extension, such as `sort`. */
  readonly topic: string;
  /** The script that prepares the working directory. It must succeed without a message. */
  readonly setup: string;
  readonly script: string;
}

export const CASES_DIRECTORY = join(import.meta.dirname, "cases");

const EXTENSION = ".sh";

/** The cases in the case file `topic` with the content `text`. */
export function parseCaseFile(topic: string, text: string): readonly DifferentialCase[] {
  const [setup, ...scripts] = text
    .split(/\n{2,}/u)
    .map((paragraph) => paragraph.replace(/^\n+|\n+$/gu, ""))
    .filter((paragraph) => paragraph !== "");
  if (setup === undefined || scripts.length === 0) {
    throw new Error(`the case file "${topic}" needs a setup and at least one case`);
  }
  const twice = scripts.find((script, index) => scripts.indexOf(script) !== index);
  if (twice !== undefined) {
    throw new Error(`the case file "${topic}" has this case twice: ${twice}`);
  }
  return scripts.map((script) => ({ topic, setup: `${setup}\n`, script: `${script}\n` }));
}

/** The cases of every case file in `directory`, in the order of the file names. */
export function readCases(directory: string = CASES_DIRECTORY): readonly DifferentialCase[] {
  return readdirSync(directory)
    .filter((name) => name.endsWith(EXTENSION))
    .sort()
    .flatMap((name) =>
      parseCaseFile(
        name.slice(0, -EXTENSION.length),
        readFileSync(join(directory, name), "utf8").replaceAll("\r\n", "\n"),
      ),
    );
}
