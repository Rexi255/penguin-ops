// The regular expression matcher of `grep` and of the pager of `less` (ADR 0171). The pattern
// translator (`grep-pattern.ts`) turns GNU's basic and extended expressions into a tree of
// `RegexNode`s; this module compiles a tree into a small program and runs it on a line. Unlike
// JavaScript's own RegExp, which backtracks and can take exponential time on patterns such as
// `([a-z]+ ?)+:`, the matcher's time is bounded:
//
// - A program without back-references runs on a Pike VM, which follows every path through the
//   program at once, one character after the other. Its time grows with the length of the
//   program times the length of the line, like GNU grep's DFA. It finds the leftmost match with
//   JavaScript's priorities (the earlier alternative and the longer repetition win), so it finds
//   the matches a RegExp of the same pattern finds.
// - A program with back-references describes no regular language and runs on a backtracking
//   matcher, as glibc's regexec does for them.
// - Both count their steps against a `MatchBudget` that the caller sets. A search that would need
//   more steps, or a pattern whose program is longer than `MAX_PROGRAM_SIZE`, is `too-complex`:
//   the caller stops with a game notice instead of freezing the game.
//
// `sed` and `awk` need more than `grep`: the longest of the leftmost matches, as POSIX asks for,
// and what the groups matched. `compilePosixRegex` builds a matcher for that on the same VM. It
// finds the longest match first and then follows the captures of the path with the highest
// priority that ends there.
//
// Single characters are tested with JavaScript regular expressions of one character, so classes
// such as `\p{L}` and case folding under `-i` behave as JavaScript's `u` and `i` flags define them.

/** The characters that make up words for `\w`, `\<`, `\>`, `\b`, `\B` and `grep -w`. */
export const WORD_CHARACTER = "[\\p{L}\\p{N}_]";

/**
 * A position test between two characters: the start or end of the text, the edges of words
 * (`\<`, `\>`, `\b`, `\B`), and the edges `grep -w` needs (no word character before or after).
 */
export type AssertionKind =
  | "line-start"
  | "line-end"
  /** After or before a newline inside the text too (`^` and `$` with sed's flag `M`). */
  | "newline-start"
  | "newline-end"
  | "word-start"
  | "word-end"
  | "word-boundary"
  | "not-word-boundary"
  | "no-word-before"
  | "no-word-after";

/** A regular expression as a tree. */
export type RegexNode =
  /** The items one after the other; no items match the empty string. */
  | { readonly kind: "sequence"; readonly items: readonly RegexNode[] }
  /** One of the branches; the earlier branch has priority. */
  | { readonly kind: "alternation"; readonly branches: readonly RegexNode[] }
  /** `body` from `min` to `max` times (no `max`: without limit), as often as possible. */
  | {
      readonly kind: "repeat";
      readonly body: RegexNode;
      readonly min: number;
      readonly max: number | undefined;
    }
  /** A capturing group, numbered from 1 in the order of its opening parenthesis. */
  | { readonly kind: "group"; readonly number: number; readonly body: RegexNode }
  /**
   * One character that the JavaScript pattern `source` matches with the flag `u`: a literal
   * character with a backslash where it needs one, or a class such as `[^a-z]` or `\p{L}`.
   */
  | { readonly kind: "character"; readonly source: string }
  /** The text that the group `number` matched (`\1` to `\9`). */
  | { readonly kind: "backreference"; readonly number: number }
  | { readonly kind: "assertion"; readonly assertion: AssertionKind };

/**
 * The longest program the matcher runs. A repetition repeats its body in the program
 * (`a{3}` is `aaa`), so nested intervals such as `(a{1,1000}){1,1000}` would need millions of
 * instructions; they are `too-complex`.
 */
export const MAX_PROGRAM_SIZE = 100_000;

/**
 * The steps a command may spend on matching before it stops with a game notice, counted over
 * every line it searches. A search of a whole level world needs a few hundred thousand.
 */
export const MATCH_STEP_LIMIT = 20_000_000;

/** The steps left for the searches of one command; every search takes its steps from it. */
export interface MatchBudget {
  steps: number;
}

/** A new budget of `MATCH_STEP_LIMIT` steps. */
export function matchBudget(): MatchBudget {
  return { steps: MATCH_STEP_LIMIT };
}

/** A match: the indexes of its first character and of the character after it. */
export interface RegexMatch {
  readonly start: number;
  readonly end: number;
}

/** What a search found: the match, nothing, or that it needed more steps than its budget. */
export type SearchResult = RegexMatch | "none" | "too-complex";

/**
 * A compiled pattern. `search` looks for the leftmost match in `characters` (the code points of
 * a line, as `Array.from` splits it) that starts at `from` or later. With `anyMatch`, it may
 * return any match instead, as soon as it finds one, which is enough for "does the line match".
 * A matcher keeps buffers between searches and is used by one command at a time.
 */
export interface Matcher {
  readonly search: (
    characters: readonly string[],
    from: number,
    budget: MatchBudget,
    anyMatch?: boolean,
  ) => SearchResult;
}

/** A match with what its groups matched: `groups[0]` belongs to group 1. */
export interface GroupMatch extends RegexMatch {
  readonly groups: readonly (RegexMatch | undefined)[];
}

/**
 * A compiled pattern of `sed` or `awk`. `search` finds the longest of the leftmost matches that
 * start at `from` or later (with back-references, the leftmost match with the highest
 * priority). `groups` of the result is empty unless `withGroups` is true.
 */
export interface PosixMatcher {
  readonly search: (
    characters: readonly string[],
    from: number,
    budget: MatchBudget,
    withGroups?: boolean,
  ) => GroupMatch | "none" | "too-complex";
}

/** Compiles `node` like `compileRegex`, into a matcher with POSIX's rules for `sed` and `awk`. */
export function compilePosixRegex(
  node: RegexNode,
  ignoreCase: boolean,
): PosixMatcher | "too-complex" {
  const compiled = compileProgram(node, ignoreCase, containsBackreference(node));
  if (compiled === "too-complex") {
    return compiled;
  }
  if (compiled.backtracking) {
    return backtrackingMatcher(compiled.program, compiled.options);
  }
  const { program, options } = compiled;
  const longest = pikeMatcher(program, true);
  // Most searches need no groups, so the program with captures is compiled when one does.
  let capturing: readonly Instruction[] | undefined;
  return {
    search: (characters, from, budget, withGroups = false) => {
      const found = longest.search(characters, from, budget);
      if (found === "none" || found === "too-complex") {
        return found;
      }
      if (!withGroups || options.slots === 2) {
        return { ...found, groups: [] };
      }
      if (capturing === undefined) {
        const again = compileProgram(node, ignoreCase, false, true);
        if (again === "too-complex") {
          return again;
        }
        capturing = again.program;
      }
      const captures = captureGroups(capturing, options.slots, characters, found, budget);
      return captures === "too-complex"
        ? captures
        : { ...found, groups: groupsOf(captures, options.slots) };
    },
  };
}

/**
 * Compiles `node` into a matcher; with `ignoreCase`, characters and back-references match
 * without regard to case, like JavaScript's flag `i`. Returns `too-complex` if the program would
 * be longer than `MAX_PROGRAM_SIZE`.
 */
export function compileRegex(node: RegexNode, ignoreCase: boolean): Matcher | "too-complex" {
  const compiled = compileProgram(node, ignoreCase, containsBackreference(node));
  if (compiled === "too-complex") {
    return compiled;
  }
  if (!compiled.backtracking) {
    return pikeMatcher(compiled.program);
  }
  const matcher = backtrackingMatcher(compiled.program, compiled.options);
  return {
    search: (characters, from, budget) => {
      const found = matcher.search(characters, from, budget);
      return typeof found === "string" ? found : { start: found.start, end: found.end };
    },
  };
}

/** A program and what its matcher needs to know. */
interface CompiledProgram {
  readonly program: readonly Instruction[];
  readonly backtracking: boolean;
  readonly options: BacktrackingOptions;
}

/** Compiles `node`; `saves` stores the captures of groups, also without `backtracking`. */
function compileProgram(
  node: RegexNode,
  ignoreCase: boolean,
  backtracking: boolean,
  saves = backtracking,
): CompiledProgram | "too-complex" {
  const compiler = new Compiler(ignoreCase, backtracking, saves);
  try {
    compiler.node(node);
    compiler.emit({ op: "match" });
  } catch (failure) {
    if (failure instanceof ProgramTooLarge) {
      return "too-complex";
    }
    throw failure;
  }
  return {
    program: compiler.instructions,
    backtracking,
    options: {
      slots: 2 * (compiler.groups + 1),
      registers: compiler.registers,
      equal: ignoreCase ? caseInsensitiveEqual() : (a, b) => a === b,
    },
  };
}

/** One instruction of a program; `pc` counts instructions from 0. */
type Instruction =
  /** Matches one character that `test` accepts. */
  | { readonly op: "character"; readonly test: (character: string) => boolean }
  /** Goes on at `first` and, with lower priority, at `second`. */
  | { readonly op: "split"; first: number; second: number }
  | { readonly op: "jump"; to: number }
  | { readonly op: "assert"; readonly assertion: AssertionKind }
  /** Stores the position in capture slot `slot` (backtracking and `captureGroups` only). */
  | { readonly op: "save"; readonly slot: number }
  | { readonly op: "backreference"; readonly number: number }
  /** Stores the position in `register`, where an iteration of a loop starts (backtracking only). */
  | { readonly op: "mark"; readonly register: number }
  /** Fails if the position is still that of `register`: a loop's iteration matched nothing. */
  | { readonly op: "progress"; readonly register: number }
  | { readonly op: "match" };

/** The program grew beyond `MAX_PROGRAM_SIZE`. */
class ProgramTooLarge extends Error {
  constructor() {
    super("the program is too large");
  }
}

/** Compiles a tree into instructions; the programs of both matchers share one shape. */
class Compiler {
  readonly instructions: Instruction[] = [];
  /** The highest group number. */
  groups = 0;
  /** The number of loop registers. */
  registers = 0;
  private readonly tests = new Map<string, (character: string) => boolean>();

  constructor(
    private readonly ignoreCase: boolean,
    /** Whether the program runs on the backtracking matcher, which needs loop registers. */
    private readonly backtracking: boolean,
    /** Whether the program stores the captures of its groups. */
    private readonly saves: boolean,
  ) {}

  emit(instruction: Instruction): number {
    if (this.instructions.length >= MAX_PROGRAM_SIZE) {
      throw new ProgramTooLarge();
    }
    this.instructions.push(instruction);
    return this.instructions.length - 1;
  }

  private get next(): number {
    return this.instructions.length;
  }

  node(node: RegexNode): void {
    switch (node.kind) {
      case "sequence":
        for (const item of node.items) {
          this.node(item);
        }
        return;
      case "alternation":
        this.alternation(node.branches);
        return;
      case "repeat":
        this.repeat(node.body, node.min, node.max);
        return;
      case "group":
        this.groups = Math.max(this.groups, node.number);
        if (this.saves) {
          this.emit({ op: "save", slot: 2 * node.number });
        }
        this.node(node.body);
        if (this.saves) {
          this.emit({ op: "save", slot: 2 * node.number + 1 });
        }
        return;
      case "character":
        this.emit({ op: "character", test: this.test(node.source) });
        return;
      case "backreference":
        this.emit({ op: "backreference", number: node.number });
        return;
      case "assertion":
        this.emit({ op: "assert", assertion: node.assertion });
        return;
    }
  }

  /** `a|b|c`: split to each branch in order, every branch but the last jumps to the end. */
  private alternation(branches: readonly RegexNode[]): void {
    const jumps: Extract<Instruction, { op: "jump" }>[] = [];
    branches.forEach((branch, index) => {
      if (index === branches.length - 1) {
        this.node(branch);
        return;
      }
      const split: Extract<Instruction, { op: "split" }> = { op: "split", first: 0, second: 0 };
      this.emit(split);
      split.first = this.next;
      this.node(branch);
      const jump: Extract<Instruction, { op: "jump" }> = { op: "jump", to: 0 };
      this.emit(jump);
      jumps.push(jump);
      split.second = this.next;
    });
    for (const jump of jumps) {
      jump.to = this.next;
    }
  }

  /**
   * `body{min,max}`: the body `min` times, then a loop without `max`, or `max - min` optional
   * copies, each one tried before it is skipped.
   */
  private repeat(body: RegexNode, min: number, max: number | undefined): void {
    for (let count = 0; count < min; count++) {
      this.node(body);
    }
    if (max === undefined) {
      const loop: Extract<Instruction, { op: "split" }> = { op: "split", first: 0, second: 0 };
      const start = this.emit(loop);
      loop.first = this.next;
      const register = this.registers;
      if (this.backtracking) {
        this.registers++;
        this.emit({ op: "mark", register });
      }
      this.node(body);
      if (this.backtracking) {
        this.emit({ op: "progress", register });
      }
      this.emit({ op: "jump", to: start });
      loop.second = this.next;
      return;
    }
    const skips: Extract<Instruction, { op: "split" }>[] = [];
    for (let count = min; count < max; count++) {
      const split: Extract<Instruction, { op: "split" }> = { op: "split", first: 0, second: 0 };
      this.emit(split);
      split.first = this.next;
      skips.push(split);
      this.node(body);
    }
    for (const skip of skips) {
      skip.second = this.next;
    }
  }

  /** The test of the character class `source`, compiled once per program. */
  private test(source: string): (character: string) => boolean {
    let test = this.tests.get(source);
    if (test === undefined) {
      const expression = new RegExp(`^(?:${source})$`, this.ignoreCase ? "iu" : "u");
      test = (character) => expression.test(character);
      this.tests.set(source, test);
    }
    return test;
  }
}

function containsBackreference(node: RegexNode): boolean {
  switch (node.kind) {
    case "sequence":
      return node.items.some(containsBackreference);
    case "alternation":
      return node.branches.some(containsBackreference);
    case "repeat":
    case "group":
      return containsBackreference(node.body);
    case "backreference":
      return true;
    case "character":
    case "assertion":
      return false;
  }
}

const WORD = new RegExp(`^${WORD_CHARACTER}$`, "u");

/** Whether the character at `index` exists and is a word character. */
function isWordAt(characters: readonly string[], index: number): boolean {
  const character = characters[index];
  return character !== undefined && WORD.test(character);
}

/** Whether `assertion` holds between the characters at `position - 1` and `position`. */
function holds(assertion: AssertionKind, characters: readonly string[], position: number): boolean {
  const before = (): boolean => isWordAt(characters, position - 1);
  const after = (): boolean => isWordAt(characters, position);
  switch (assertion) {
    case "line-start":
      return position === 0;
    case "line-end":
      return position === characters.length;
    case "newline-start":
      return position === 0 || characters[position - 1] === "\n";
    case "newline-end":
      return position === characters.length || characters[position] === "\n";
    case "word-start":
      return !before() && after();
    case "word-end":
      return before() && !after();
    case "word-boundary":
      return before() !== after();
    case "not-word-boundary":
      return before() === after();
    case "no-word-before":
      return !before();
    case "no-word-after":
      return !after();
  }
}

/** The threads of the Pike VM at one position, in the order of their priority. */
class ThreadList {
  readonly pcs: Int32Array;
  readonly starts: Int32Array;
  count = 0;
  /** The generation in which each instruction was last added; a new generation empties the list. */
  private readonly seen: Int32Array;
  private generation = 1;

  constructor(size: number) {
    this.pcs = new Int32Array(size);
    this.starts = new Int32Array(size);
    this.seen = new Int32Array(size);
  }

  clear(): void {
    this.count = 0;
    this.generation++;
  }

  /** Marks `pc` as visited at this position; false if it was visited already. */
  visit(pc: number): boolean {
    if (this.seen[pc] === this.generation) {
      return false;
    }
    this.seen[pc] = this.generation;
    return true;
  }

  push(pc: number, start: number): void {
    this.pcs[this.count] = pc;
    this.starts[this.count] = start;
    this.count++;
  }
}

/**
 * The matcher of programs without back-references (see the file's comment). With `longest`, it
 * finds the longest of the leftmost matches instead of the one with the highest priority.
 */
function pikeMatcher(program: readonly Instruction[], longest = false): Matcher {
  let current = new ThreadList(program.length);
  let next = new ThreadList(program.length);
  const stack: number[] = [];

  /**
   * Adds the thread at `pc` that started at `start` to `list`, following jumps, splits (the
   * first branch first) and assertions at `position` until it reaches a character or the match.
   * Returns false once the budget runs out.
   */
  function add(
    list: ThreadList,
    pc: number,
    start: number,
    characters: readonly string[],
    position: number,
    budget: MatchBudget,
  ): boolean {
    stack.length = 0;
    stack.push(pc);
    for (let top = stack.pop(); top !== undefined; top = stack.pop()) {
      if (!list.visit(top)) {
        continue;
      }
      budget.steps--;
      if (budget.steps < 0) {
        return false;
      }
      const instruction = program[top];
      switch (instruction?.op) {
        case "character":
        case "match":
          list.push(top, start);
          break;
        case "split":
          stack.push(instruction.second, instruction.first);
          break;
        case "jump":
          stack.push(instruction.to);
          break;
        case "assert":
          if (holds(instruction.assertion, characters, position)) {
            stack.push(top + 1);
          }
          break;
        // Captures, loop registers and back-references are only compiled for the backtracking
        // matcher.
        case "save":
        case "mark":
        case "progress":
        case "backreference":
        case undefined:
          throw new Error(`the Pike VM cannot run the instruction at ${String(top)}`);
      }
    }
    return true;
  }

  return {
    search: (characters, from, budget, anyMatch = false) => {
      let found: RegexMatch | undefined;
      current.clear();
      for (let position = from; position <= characters.length; position++) {
        // A new thread starts at every position until a match is found; it has the lowest
        // priority, because a match that starts earlier wins.
        if (found === undefined && !add(current, 0, position, characters, position, budget)) {
          return "too-complex";
        }
        if (current.count === 0) {
          if (found !== undefined) {
            break;
          }
          // The next position starts an empty list of its own.
          current.clear();
          continue;
        }
        next.clear();
        const character = characters[position];
        for (let index = 0; index < current.count; index++) {
          const pc = current.pcs[index] ?? 0;
          const start = current.starts[index] ?? 0;
          const instruction = program[pc];
          if (longest && found !== undefined && start > found.start) {
            // Threads stand in the order of their starts; a match that starts earlier wins.
            break;
          }
          if (instruction?.op === "match") {
            found = { start, end: position };
            if (longest) {
              continue;
            }
            if (anyMatch) {
              return found;
            }
            // The threads after this one have a lower priority.
            break;
          }
          if (
            instruction?.op === "character" &&
            character !== undefined &&
            instruction.test(character) &&
            !add(next, pc + 1, start, characters, position + 1, budget)
          ) {
            return "too-complex";
          }
        }
        [current, next] = [next, current];
      }
      return found ?? "none";
    },
  };
}

/** A thread of `captureGroups`: where it goes on and the captures of its path. */
interface CaptureThread {
  readonly pc: number;
  readonly captures: Int32Array;
}

/**
 * The captures of the path through `program` with the highest priority that matches exactly
 * `match`, which the Pike VM found before. Its threads carry their captures; an instruction
 * takes the first thread that reaches it at a position, as in the Pike VM.
 */
function captureGroups(
  program: readonly Instruction[],
  slots: number,
  characters: readonly string[],
  match: RegexMatch,
  budget: MatchBudget,
): Int32Array | "too-complex" {
  /** The threads that wait for a character (or the match) at `position`, from `starts` on. */
  const follow = (
    starts: readonly CaptureThread[],
    position: number,
  ): CaptureThread[] | "too-complex" => {
    const threads: CaptureThread[] = [];
    const seen = new Set<number>();
    for (const start of starts) {
      const stack = [start];
      for (let top = stack.pop(); top !== undefined; top = stack.pop()) {
        const { pc, captures } = top;
        if (seen.has(pc)) {
          continue;
        }
        seen.add(pc);
        budget.steps--;
        if (budget.steps < 0) {
          return "too-complex";
        }
        const instruction = program[pc];
        switch (instruction?.op) {
          case "character":
          case "match":
            threads.push(top);
            break;
          case "split":
            stack.push({ pc: instruction.second, captures }, { pc: instruction.first, captures });
            break;
          case "jump":
            stack.push({ pc: instruction.to, captures });
            break;
          case "assert":
            if (holds(instruction.assertion, characters, position)) {
              stack.push({ pc: pc + 1, captures });
            }
            break;
          case "save": {
            const saved = captures.slice();
            saved[instruction.slot] = position;
            stack.push({ pc: pc + 1, captures: saved });
            break;
          }
          case "mark":
          case "progress":
          case "backreference":
          case undefined:
            throw new Error(`the capture VM cannot run the instruction at ${String(pc)}`);
        }
      }
    }
    return threads;
  };
  let starts: CaptureThread[] = [{ pc: 0, captures: new Int32Array(slots).fill(-1) }];
  for (let position = match.start; ; position++) {
    const threads = follow(starts, position);
    if (threads === "too-complex") {
      return threads;
    }
    if (position === match.end) {
      const matched = threads.find((thread) => program[thread.pc]?.op === "match");
      if (matched === undefined) {
        throw new Error("the captures end somewhere else than the match");
      }
      return matched.captures;
    }
    const character = characters[position] ?? "";
    starts = threads.flatMap((thread) => {
      const instruction = program[thread.pc];
      return instruction?.op === "character" && instruction.test(character)
        ? [{ pc: thread.pc + 1, captures: thread.captures }]
        : [];
    });
  }
}

/** The groups from 1 on in the capture slots `captures`. */
function groupsOf(captures: Int32Array, slots: number): (RegexMatch | undefined)[] {
  const groups: (RegexMatch | undefined)[] = [];
  for (let slot = 2; slot < slots; slot += 2) {
    const start = captures[slot] ?? -1;
    const end = captures[slot + 1] ?? -1;
    groups.push(start < 0 || end < 0 ? undefined : { start, end });
  }
  return groups;
}

/** What the backtracking matcher needs besides its program. */
interface BacktrackingOptions {
  /** The number of capture slots: two per group, counting the whole match as group 0. */
  readonly slots: number;
  /** The number of loop registers. */
  readonly registers: number;
  /** Whether two characters are equal for a back-reference. */
  readonly equal: (a: string, b: string) => boolean;
}

/** A place where the backtracking matcher can go on after a failure. */
interface ChoicePoint {
  readonly pc: number;
  readonly position: number;
  readonly captures: Int32Array;
  readonly registers: Int32Array;
}

/**
 * The matcher of programs with back-references: it tries the paths of the program one after the
 * other in the order of their priority, from every start position, like JavaScript's RegExp. A
 * back-reference to a group that has not matched matches the empty string, as in JavaScript.
 */
function backtrackingMatcher(
  program: readonly Instruction[],
  options: BacktrackingOptions,
): PosixMatcher {
  /** The first match from `start`, `undefined` if there is none, or `too-complex`. */
  function matchFrom(
    characters: readonly string[],
    start: number,
    budget: MatchBudget,
  ): GroupMatch | undefined | "too-complex" {
    const choices: ChoicePoint[] = [];
    let pc = 0;
    let position = start;
    let captures: Int32Array = new Int32Array(options.slots).fill(-1);
    let registers: Int32Array = new Int32Array(options.registers).fill(-1);
    for (;;) {
      budget.steps--;
      if (budget.steps < 0) {
        return "too-complex";
      }
      const instruction = program[pc];
      let failed = false;
      switch (instruction?.op) {
        case "character": {
          const character = characters[position];
          if (character !== undefined && instruction.test(character)) {
            pc++;
            position++;
          } else {
            failed = true;
          }
          break;
        }
        case "split":
          choices.push({
            pc: instruction.second,
            position,
            captures: captures.slice(),
            registers: registers.slice(),
          });
          pc = instruction.first;
          break;
        case "jump":
          pc = instruction.to;
          break;
        case "assert":
          if (holds(instruction.assertion, characters, position)) {
            pc++;
          } else {
            failed = true;
          }
          break;
        case "save":
          captures[instruction.slot] = position;
          pc++;
          break;
        case "mark":
          registers[instruction.register] = position;
          pc++;
          break;
        case "progress":
          if (registers[instruction.register] === position) {
            failed = true;
          } else {
            pc++;
          }
          break;
        case "backreference": {
          const end = backreferenceEnd(characters, position, captures, instruction.number);
          if (end === undefined) {
            failed = true;
          } else {
            pc++;
            position = end;
          }
          break;
        }
        case "match":
          return { start, end: position, groups: groupsOf(captures, options.slots) };
        case undefined:
          throw new Error(`the program has no instruction at ${String(pc)}`);
      }
      if (failed) {
        const choice = choices.pop();
        if (choice === undefined) {
          return undefined;
        }
        ({ pc, position, captures, registers } = choice);
      }
    }
  }

  /** The position after the text of group `number` at `position`, or undefined if it differs. */
  function backreferenceEnd(
    characters: readonly string[],
    position: number,
    captures: Int32Array,
    number: number,
  ): number | undefined {
    const from = captures[2 * number] ?? -1;
    const to = captures[2 * number + 1] ?? -1;
    if (from < 0 || to < 0) {
      return position;
    }
    const length = to - from;
    if (position + length > characters.length) {
      return undefined;
    }
    for (let offset = 0; offset < length; offset++) {
      if (!options.equal(characters[from + offset] ?? "", characters[position + offset] ?? "")) {
        return undefined;
      }
    }
    return position + length;
  }

  return {
    search: (characters, from, budget) => {
      for (let start = from; start <= characters.length; start++) {
        const found = matchFrom(characters, start, budget);
        if (found !== undefined) {
          return found;
        }
      }
      return "none";
    },
  };
}

/** Compares two characters like a back-reference under JavaScript's flags `iu`. */
function caseInsensitiveEqual(): (a: string, b: string) => boolean {
  const expressions = new Map<string, RegExp>();
  return (a, b) => {
    if (a === b) {
      return true;
    }
    let expression = expressions.get(a);
    if (expression === undefined) {
      expression = new RegExp(`^${escapeCharacter(a)}$`, "iu");
      expressions.set(a, expression);
    }
    return expression.test(b);
  };
}

/** The characters that need a backslash in a JavaScript pattern with the flag `u`. */
const SYNTAX_CHARACTERS = new Set("^$\\.*+?()[]{}|/");

/** `character` as a literal in a JavaScript pattern with the flag `u`, outside a class. */
export function escapeCharacter(character: string): string {
  return SYNTAX_CHARACTERS.has(character) ? `\\${character}` : character;
}
