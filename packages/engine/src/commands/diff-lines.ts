// The comparison of two files by lines for `diff`, following diffutils 3.10: gnulib's
// `diffseq.h` (Myers' algorithm, which searches from both ends for the middle of the shortest
// edit script), `discard_confusing_lines` in its simple part (lines without a partner in the
// other file cannot match), and `shift_boundaries` of `src/analyze.c`, which moves a group of
// changed lines as far down as possible, so the output reads naturally. The heuristics for very
// large files are left out.

/** One change: `deleted` lines from `line0` on became `inserted` lines from `line1` on. */
export interface Change {
  /** The index of the first line that was deleted in the first file, counted from 0. */
  readonly line0: number;
  /** The index of the first line that was inserted in the second file, counted from 0. */
  readonly line1: number;
  readonly deleted: number;
  readonly inserted: number;
}

/** The steps the comparison may take before the game stops it. */
const STEP_LIMIT = 5_000_000;

/** The lines that are changed in both files. */
interface Changed {
  readonly old: Uint8Array;
  readonly new: Uint8Array;
}

/**
 * The shortest list of changes that turns `a` into `b`, two lists of lines (already reduced to
 * what counts for the comparison), or `too-large` if that takes too many steps.
 */
export function compareLines(a: readonly string[], b: readonly string[]): Change[] | "too-large" {
  const classes = new Map<string, number>();
  const classOf = (line: string): number => {
    let number = classes.get(line);
    if (number === undefined) {
      number = classes.size;
      classes.set(line, number);
    }
    return number;
  };
  const x = a.map(classOf);
  const y = b.map(classOf);
  const changed: Changed = { old: new Uint8Array(a.length), new: new Uint8Array(b.length) };
  // Lines without a partner are changed for sure; only the others need the search.
  const inX = new Set(x);
  const inY = new Set(y);
  const keptX = keptIndexes(x, inY, changed.old);
  const keptY = keptIndexes(y, inX, changed.new);
  const search = new SequenceComparison(
    keptX.map((index) => x[index] ?? -1),
    keptY.map((index) => y[index] ?? -1),
    (index) => (changed.old[keptX[index] ?? 0] = 1),
    (index) => (changed.new[keptY[index] ?? 0] = 1),
  );
  if (!search.run()) {
    return "too-large";
  }
  shiftBoundaries(changed.old, changed.new, x);
  shiftBoundaries(changed.new, changed.old, y);
  return buildScript(changed);
}

/**
 * How many lines at the start and at the end of two files are the same, as io.c's
 * `find_identical_ends` finds them. `diff` leaves these lines out of the comparison, except for
 * `horizon` lines next to the rest, so a group of changes never moves into them.
 */
export function identicalEnds(
  a: readonly string[],
  b: readonly string[],
  horizon: number,
): { readonly start: number; readonly end: number } {
  const shorter = Math.min(a.length, b.length);
  let start = 0;
  while (start < shorter && a[start] === b[start]) {
    start++;
  }
  start = Math.max(0, start - horizon);
  let end = 0;
  while (end < shorter - start && a[a.length - 1 - end] === b[b.length - 1 - end]) {
    end++;
  }
  return { start, end: Math.max(0, end - horizon) };
}

/** The indexes of the lines that occur in the other file; marks the others as changed. */
function keptIndexes(
  lines: readonly number[],
  other: ReadonlySet<number>,
  changed: Uint8Array,
): number[] {
  const kept: number[] = [];
  lines.forEach((line, index) => {
    if (other.has(line)) {
      kept.push(index);
    } else {
      changed[index] = 1;
    }
  });
  return kept;
}

/** diffseq.h's `compareseq` and `diag` over two sequences. */
class SequenceComparison {
  private steps = STEP_LIMIT;
  private readonly offset: number;
  private readonly forward: Int32Array;
  private readonly backward: Int32Array;

  constructor(
    private readonly x: readonly number[],
    private readonly y: readonly number[],
    private readonly markX: (index: number) => void,
    private readonly markY: (index: number) => void,
  ) {
    // Diagonals run from -(y.length + 1) to x.length + 1.
    this.offset = y.length + 1;
    this.forward = new Int32Array(x.length + y.length + 3);
    this.backward = new Int32Array(x.length + y.length + 3);
  }

  /** Marks the changed lines; false if it took too many steps. */
  run(): boolean {
    // The parts still to compare: `[xFrom, xTo, yFrom, yTo]`.
    const parts: [number, number, number, number][] = [[0, this.x.length, 0, this.y.length]];
    for (let part = parts.pop(); part !== undefined; part = parts.pop()) {
      let [xFrom, xTo, yFrom, yTo] = part;
      while (xFrom < xTo && yFrom < yTo && this.x[xFrom] === this.y[yFrom]) {
        xFrom++;
        yFrom++;
      }
      while (xFrom < xTo && yFrom < yTo && this.x[xTo - 1] === this.y[yTo - 1]) {
        xTo--;
        yTo--;
      }
      if (xFrom === xTo) {
        for (; yFrom < yTo; yFrom++) {
          this.markY(yFrom);
        }
      } else if (yFrom === yTo) {
        for (; xFrom < xTo; xFrom++) {
          this.markX(xFrom);
        }
      } else {
        const middle = this.middle(xFrom, xTo, yFrom, yTo);
        if (middle === undefined) {
          return false;
        }
        parts.push([middle.x, xTo, middle.y, yTo], [xFrom, middle.x, yFrom, middle.y]);
      }
    }
    return true;
  }

  /** `diag`: a point on the shortest edit script; `undefined` after too many steps. */
  private middle(
    xFrom: number,
    xTo: number,
    yFrom: number,
    yTo: number,
  ): { readonly x: number; readonly y: number } | undefined {
    const { x, y, offset, forward, backward } = this;
    const at = (diagonals: Int32Array, diagonal: number): number =>
      diagonals[diagonal + offset] ?? 0;
    const lowest = xFrom - yTo;
    const highest = xTo - yFrom;
    const forwardMiddle = xFrom - yFrom;
    const backwardMiddle = xTo - yTo;
    let forwardLow = forwardMiddle;
    let forwardHigh = forwardMiddle;
    let backwardLow = backwardMiddle;
    let backwardHigh = backwardMiddle;
    const odd = ((forwardMiddle - backwardMiddle) & 1) !== 0;
    forward[forwardMiddle + offset] = xFrom;
    backward[backwardMiddle + offset] = xTo;
    for (;;) {
      // Extend the search from the start by one edit step.
      if (forwardLow > lowest) {
        forwardLow--;
        forward[forwardLow - 1 + offset] = -1;
      } else {
        forwardLow++;
      }
      if (forwardHigh < highest) {
        forwardHigh++;
        forward[forwardHigh + 1 + offset] = -1;
      } else {
        forwardHigh--;
      }
      for (let diagonal = forwardHigh; diagonal >= forwardLow; diagonal -= 2) {
        const low = at(forward, diagonal - 1);
        const high = at(forward, diagonal + 1);
        let atX = low < high ? high : low + 1;
        let atY = atX - diagonal;
        while (atX < xTo && atY < yTo && x[atX] === y[atY]) {
          atX++;
          atY++;
          this.steps--;
        }
        this.steps--;
        forward[diagonal + offset] = atX;
        if (
          odd &&
          backwardLow <= diagonal &&
          diagonal <= backwardHigh &&
          at(backward, diagonal) <= atX
        ) {
          return { x: atX, y: atY };
        }
      }
      // Extend the search from the end by one edit step.
      if (backwardLow > lowest) {
        backwardLow--;
        backward[backwardLow - 1 + offset] = 0x7fffffff;
      } else {
        backwardLow++;
      }
      if (backwardHigh < highest) {
        backwardHigh++;
        backward[backwardHigh + 1 + offset] = 0x7fffffff;
      } else {
        backwardHigh--;
      }
      for (let diagonal = backwardHigh; diagonal >= backwardLow; diagonal -= 2) {
        const low = at(backward, diagonal - 1);
        const high = at(backward, diagonal + 1);
        let atX = low < high ? low : high - 1;
        let atY = atX - diagonal;
        while (xFrom < atX && yFrom < atY && x[atX - 1] === y[atY - 1]) {
          atX--;
          atY--;
          this.steps--;
        }
        this.steps--;
        backward[diagonal + offset] = atX;
        if (
          !odd &&
          forwardLow <= diagonal &&
          diagonal <= forwardHigh &&
          atX <= at(forward, diagonal)
        ) {
          return { x: atX, y: atY };
        }
      }
      if (this.steps < 0) {
        return undefined;
      }
    }
  }
}

/**
 * analyze.c's `shift_boundaries` for one file: a run of changed lines moves up to merge with an
 * earlier run and then down as far as the lines allow, or back to a change in the other file.
 */
function shiftBoundaries(changed: Uint8Array, other: Uint8Array, lines: readonly number[]): void {
  const isChanged = (index: number): boolean => changed[index] === 1;
  const isOther = (index: number): boolean => other[index] === 1;
  const end = lines.length;
  let i = 0;
  let j = 0;
  for (;;) {
    // Find the next run of changes and the corresponding place in the other file.
    while (i < end && !isChanged(i)) {
      while (isOther(j)) {
        j++;
      }
      j++;
      i++;
    }
    if (i === end) {
      return;
    }
    let start = i;
    do {
      i++;
    } while (isChanged(i));
    while (isOther(j)) {
      j++;
    }
    let length: number;
    let corresponding: number;
    do {
      length = i - start;
      // Move the run up while the line above it equals its last line.
      while (start > 0 && lines[start - 1] === lines[i - 1]) {
        start--;
        changed[start] = 1;
        i--;
        changed[i] = 0;
        while (isChanged(start - 1)) {
          start--;
        }
        do {
          j--;
        } while (isOther(j));
      }
      corresponding = isOther(j - 1) ? i : end;
      // Move it down while its first line equals the line below it.
      while (i !== end && lines[start] === lines[i]) {
        changed[start] = 0;
        start++;
        changed[i] = 1;
        i++;
        while (isChanged(i)) {
          i++;
        }
        j++;
        while (isOther(j)) {
          corresponding = i;
          j++;
        }
      }
    } while (length !== i - start);
    // Move it back to a change in the other file, if there was one.
    while (corresponding < i) {
      start--;
      changed[start] = 1;
      i--;
      changed[i] = 0;
      do {
        j--;
      } while (isOther(j));
    }
  }
}

/** analyze.c's `build_script`: the runs of changed lines, in the order of the files. */
function buildScript(changed: Changed): Change[] {
  const changes: Change[] = [];
  let i = 0;
  let j = 0;
  while (i < changed.old.length || j < changed.new.length) {
    if (changed.old[i] !== 1 && changed.new[j] !== 1) {
      i++;
      j++;
      continue;
    }
    const line0 = i;
    const line1 = j;
    while (changed.old[i] === 1) {
      i++;
    }
    while (changed.new[j] === 1) {
      j++;
    }
    changes.push({ line0, line1, deleted: i - line0, inserted: j - line1 });
  }
  return changes;
}
