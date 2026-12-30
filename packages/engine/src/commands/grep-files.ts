// Which files `grep` leaves out: `--include`, `--exclude` and `--exclude-dir`, following
// `skipped_file` of grep 3.11 and gnulib's `exclude.c`.

import { compileFnmatch, type NameMatcher } from "./find-fnmatch";

interface FilePattern {
  readonly matches: NameMatcher;
  readonly includes: boolean;
}

/** A list of patterns, of which the last one that matches a name decides. */
class PatternList {
  constructor(private readonly patterns: readonly FilePattern[]) {}

  /**
   * Whether the patterns leave out `name`. `anywhere`: a pattern may also match what follows one of
   * the slashes. A name that no pattern matches is left out if the first option was `--include`.
   */
  excludes(name: string, anywhere: boolean): boolean {
    const candidates = [name];
    for (let index = 0; anywhere && index < name.length; index++) {
      if (name[index] === "/" && name[index + 1] !== "/") {
        candidates.push(name.slice(index + 1));
      }
    }
    const last = this.patterns.findLast(({ matches }) => candidates.some(matches));
    return last === undefined ? (this.patterns[0]?.includes ?? false) : !last.includes;
  }
}

/** The files and directories that one run of grep searches. */
export class FileSelection {
  private readonly files: PatternList;
  private readonly directories: PatternList;

  constructor(options: readonly { readonly id: string; readonly argument: string | undefined }[]) {
    const pattern = (text: string, includes = false): FilePattern => ({
      matches: compileFnmatch(text),
      includes,
    });
    this.files = new PatternList(
      options
        .filter(({ id }) => id === "include" || id === "exclude")
        .map(({ id, argument }) => pattern(argument ?? "", id === "include")),
    );
    this.directories = new PatternList(
      options
        .filter(({ id }) => id === "exclude-dir")
        // Slashes at the end do not count, but "/" stays.
        .map(({ argument }) => pattern((argument ?? "").replace(/(?<=[^])\/+$/u, ""))),
    );
  }

  /** Whether grep leaves out an operand. */
  excludesOperand(path: string, kind: "file" | "directory"): boolean {
    return (kind === "file" ? this.files : this.directories).excludes(path, true);
  }

  /** Whether `-r` leaves out an entry of a directory. */
  excludesEntry(name: string, kind: "file" | "directory"): boolean {
    return (kind === "file" ? this.files : this.directories).excludes(name, false);
  }
}
