// The tab stops of `expand` and `unexpand` 9.7, following `src/expand-common.c`: one size
// (`-t 4`), a list of columns (`-t 4,10`) and a last value that goes on, `/N` for every multiple
// of N and `+N` for every N columns after the last stop.

import type { ParsedOption } from "../options";
import { localeQuote } from "../quote";
import { UINTMAX_MAX } from "../xstrtol";

const DEFAULT_SIZE = 8;

export const DIGITS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"];

/** Finds the column of the tab stop after `column`, or `undefined` after the last one. */
export type NextTabStop = (column: number) => number | undefined;

class TabError extends Error {}

/** Reads the lists of all `-t` options, or returns the message for an invalid one. */
export function readTabStops(lists: readonly string[]): NextTabStop | string {
  try {
    const stops = new TabStops();
    for (const list of lists) {
      stops.add(list);
    }
    return stops.build();
  } catch (error) {
    if (error instanceof TabError) {
      return error.message;
    }
    throw error;
  }
}

/** The lists of `-t` options and of the obsolete form `-4,8`. */
export function tabLists(options: readonly ParsedOption[]): readonly string[] {
  return options.flatMap(({ id, name, argument }) => {
    if (id === "digits") {
      return [name.slice(1) + (argument ?? "")];
    }
    return id === "tabs" ? [argument ?? ""] : [];
  });
}

class TabStops {
  private readonly columns: number[] = [];
  /** The value of `/N` or `+N`, once one was read. */
  private readonly rest = new Map<"/" | "+", number>();

  add(list: string): void {
    let specifier: "/" | "+" | undefined;
    let position = 0;
    while (position < list.length) {
      const character = list[position] ?? "";
      if (character === "," || character === " " || character === "\t") {
        position++;
      } else if (character === "/" || character === "+") {
        specifier = character;
        position++;
      } else {
        const text = list.slice(position);
        const digits = /^\d+/u.exec(text)?.[0];
        if (digits === undefined) {
          throw new TabError(`tab size contains invalid character(s): ${localeQuote(text)}`);
        }
        position += digits.length;
        const following = list[position];
        if (following === "/" || following === "+") {
          const rest = localeQuote(list.slice(position));
          throw new TabError(`'${following}' specifier not at start of number: ${rest}`);
        }
        if (BigInt(digits) > UINTMAX_MAX) {
          throw new TabError(`tab stop is too large ${localeQuote(digits)}`);
        }
        this.addValue(specifier, Number(digits));
      }
    }
  }

  private addValue(specifier: "/" | "+" | undefined, value: number): void {
    if (specifier === undefined) {
      this.columns.push(value);
      return;
    }
    if ((this.rest.get(specifier) ?? 0) !== 0) {
      throw new TabError(`'${specifier}' specifier only allowed with the last value`);
    }
    this.rest.set(specifier, value);
  }

  build(): NextTabStop {
    const { columns } = this;
    for (const [index, column] of columns.entries()) {
      if (column === 0) {
        throw new TabError("tab size cannot be 0");
      }
      if (column <= (columns[index - 1] ?? 0)) {
        throw new TabError("tab sizes must be ascending");
      }
    }
    const multiple = this.rest.get("/") ?? 0;
    const increment = this.rest.get("+") ?? 0;
    if (multiple !== 0 && increment !== 0) {
      throw new TabError("'/' specifier is mutually exclusive with '+'");
    }
    const [only] = columns;
    if (only === undefined || (columns.length === 1 && multiple === 0 && increment === 0)) {
      const size = only ?? (multiple || increment || DEFAULT_SIZE);
      return (column) => column + size - (column % size);
    }
    const last = columns.at(-1) ?? 0;
    return (column) => {
      const listed = columns.find((stop) => column < stop);
      if (listed !== undefined) {
        return listed;
      }
      if (multiple !== 0) {
        return column + multiple - (column % multiple);
      }
      return increment === 0 ? undefined : column + increment - ((column - last) % increment);
    };
  }
}
