// Which existing files `cp` and `mv` 9.7 replace: `--update[=WHEN]` with `-u`, and `-n`, which counts
// like `--update=none` if no `-i` (or `mv -f`) comes after it.

import type { OptionFailure } from "../command-registry";
import type { ParsedOption } from "../options";
import { matchArgument } from "./text-input";

/**
 * `all`: every one; `older`: only files older than the source; `none`: none, silently; `none-fail`:
 * none, and each one is an error.
 */
export type UpdateMode = "all" | "none" | "none-fail" | "older";

const MODES: readonly (readonly [UpdateMode])[] = [["all"], ["none"], ["none-fail"], ["older"]];

/** The error of an `--update` with an argument that is no mode. */
export function checkUpdateOption({ id, argument }: ParsedOption): OptionFailure | undefined {
  if (id !== "update" || argument === undefined) {
    return undefined;
  }
  const match = matchArgument(argument, "--update", MODES);
  return match.ok ? undefined : match.failure;
}

/** The mode of `options`; `replaces` is the last of the options about replacing, such as `-n`. */
export function updateMode(
  options: readonly ParsedOption[],
  replaces: string | undefined,
): UpdateMode {
  if (replaces === "no-clobber") {
    return "none";
  }
  const update = options.findLast(({ id }) => id === "update");
  if (update === undefined) {
    return "all";
  }
  const match = matchArgument(update.argument ?? "older", "--update", MODES);
  return match.ok ? match.value : "all";
}
