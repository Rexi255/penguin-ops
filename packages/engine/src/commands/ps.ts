// `ps` from procps 4.0.4: lists the processes of the host. It reads its options with a parser of
// its own, because three styles mix: UNIX options with a dash (`-ef`), BSD options without one
// (`aux`) and GNU long options (`--sort=-%mem`).
//
// Not simulated: threads (`-L`, `-T`, `m`, `H`), the register, signal and memory formats (`X`,
// `s`, `v`, `-l`, `-F`), environment variables (`e`) and security labels (`-Z`, `-M`).

import type { RegisteredCommand } from "../command-registry";
import type { CommandContext, CommandResult } from "../interpreter";
import { hostOf } from "../fs-tree";
import { type Process, systemOf, withForegroundProcess } from "../host-system";
import { findGroup, findUser, findUserByUid, type Host } from "../world";
import {
  type FormatColumn,
  forestOrder,
  layOutRow,
  type PlacedProcess,
  type ProcessView,
  PS_COLUMNS,
  userNameOf,
} from "./ps-columns";
import { notSimulated } from "./system-options";

const FAILURE = 1;

/** The columns of the predefined formats, as `name` or `name=HEADER`. */
const FORMATS = {
  default: "pid,tname,time,ucmd",
  full: "user=UID,pid,ppid,c,stime,tname,time,cmd",
  jobs: "pid,pgid,sid,tname,time,ucmd",
  fullJobs: "user=UID,pid,ppid,pgid,sid,c,stime,tname,time,cmd",
  bsd: "pid,tname,stat,bsdtime,args",
  bsdUser: "user,pid,%cpu,%mem,vsz,rss,tname,stat,start_time,bsdtime,command",
  bsdJobs: "ppid,pid,pgid,sid,tname,tpgid,stat,uid,bsdtime,args",
} as const;

const USAGE = `
Usage:
 ps [options]

 Try 'ps --help <simple|list|output|threads|misc|all>'
  or 'ps --help <s|l|o|t|m|a>'
 for additional help text.

For more details see ps(1).
`;

/** The error after which `ps` writes its usage and exits with status 1. */
class PsError extends Error {}

/** The player used an option that the game does not simulate. */
class Unsimulated extends Error {
  constructor(readonly option: string) {
    super(option);
  }
}

type Test = (process: Process) => boolean;

/** A key of `--sort`. */
interface SortKey {
  readonly name: string;
  readonly descending: boolean;
}

/** What the options ask for. */
interface PsRequest {
  /** Tests that select processes; a process that passes one of them is shown. */
  readonly lists: Test[];
  all: boolean;
  /** `-a` and `-d`: processes that are not session leaders. */
  noLeaders: "with-tty" | "all" | undefined;
  /** BSD `a` and `x`: lift the limits to the own user and to processes with a terminal. */
  bsdAll: boolean;
  bsdNoTty: boolean;
  bsd: boolean;
  negate: boolean;
  running: boolean;
  full: boolean;
  jobs: boolean;
  bsdFormat: "bsdUser" | "bsdJobs" | undefined;
  readonly columns: FormatColumn[];
  readonly sort: SortKey[];
  forest: "drawn" | "indented" | undefined;
  headers: boolean;
  wide: number;
  width: number | undefined;
}

export const ps: RegisteredCommand = { name: "ps", run: runPs };

function runPs(context: CommandContext): CommandResult {
  const host = hostOf(context.world, context.session);
  const { uid } = context.session.credentials;
  const now = context.clock.now();
  const system = systemOf(host, now);
  const command = [context.name, ...context.args].join(" ");
  const own = withForegroundProcess(system, now, uid, { name: "ps", command, resident: 4_352 });
  const view: ProcessView = { host, now, system: { ...system, processes: own.processes } };
  let request: PsRequest;
  try {
    request = readArguments(context.args, host);
  } catch (error) {
    if (error instanceof Unsimulated) {
      return notSimulated(error.option);
    }
    if (error instanceof PsError) {
      context.stderr(`error: ${error.message}\n${USAGE}`);
      return { exitStatus: FAILURE };
    }
    throw error;
  }
  const tty = own.processes.find((process) => process.pid === own.pid)?.tty;
  const selected = own.processes.filter((process) => isSelected(process, request, uid, tty));
  const sorted = sortProcesses(selected, request.sort, view);
  const placed: readonly PlacedProcess[] =
    request.forest === undefined
      ? sorted.map((process) => ({ process, prefix: "" }))
      : forestOrder(sorted, view.system, request.forest === "drawn");
  context.stdout(renderTable(placed, formatOf(request), view, request, context));
  return { exitStatus: placed.length === 0 ? FAILURE : 0 };
}

// Reading the options.

function readArguments(args: readonly string[], host: Host): PsRequest {
  const first = args[0] ?? "";
  // `ps -aux` means `ps aux` unless a user `x` exists; procps falls back to the BSD style.
  const bsdFallback = /^-a?ux[a-zA-Z]*$/u.test(first) && findUser(host, "x") === undefined;
  const words = bsdFallback ? [first.slice(1), ...args.slice(1)] : args;
  const reader = new ArgumentReader(words, host);
  return reader.read();
}

class ArgumentReader {
  private readonly request: PsRequest = {
    ...{ lists: [], all: false, noLeaders: undefined, bsdAll: false, bsdNoTty: false },
    ...{ bsd: false, negate: false, running: false, full: false, jobs: false },
    ...{ bsdFormat: undefined, columns: [], sort: [], forest: undefined, headers: true },
    ...{ wide: 0, width: undefined },
  };
  private index = 0;

  constructor(
    private readonly args: readonly string[],
    private readonly host: Host,
  ) {}

  read(): PsRequest {
    while (this.index < this.args.length) {
      const word = this.args[this.index] ?? "";
      this.index++;
      if (word.startsWith("--")) {
        this.readLong(word);
      } else if (word.startsWith("-") && word !== "-") {
        this.readUnix(Array.from(word.slice(1)));
      } else if (/^\d/u.test(word)) {
        this.request.lists.push(this.pidList(word, (process) => process.pid));
      } else {
        this.request.bsd = true;
        this.readBsd(Array.from(word));
      }
    }
    return this.request;
  }

  /** The value of an option: the rest of its word, else the next word. */
  private value(rest: readonly string[], missing: string): string {
    if (rest.length > 0) {
      return rest.join("");
    }
    const next = this.args[this.index];
    if (next === undefined) {
      throw new PsError(missing);
    }
    this.index++;
    return next;
  }

  private readUnix(letters: readonly string[]): void {
    const { request } = this;
    for (const [position, letter] of letters.entries()) {
      const value = (missing: string) => this.value(letters.slice(position + 1), missing);
      switch (letter) {
        case "A":
        case "e":
          request.all = true;
          break;
        case "a":
          request.noLeaders = "with-tty";
          break;
        case "d":
          request.noLeaders = "all";
          break;
        case "N":
          request.negate = true;
          break;
        case "f":
          request.full = true;
          break;
        case "j":
          request.jobs = true;
          break;
        case "H":
          request.forest = "indented";
          break;
        case "w":
          request.wide++;
          break;
        case "o":
          this.addColumns(value("format specification must follow -o"));
          return;
        case "p":
        case "q":
          this.addPids(value(`list of process IDs must follow -${letter}`));
          return;
        case "u":
        case "U":
          this.addUsers(
            value(`list of ${letter === "U" ? "real " : ""}users must follow -${letter}`),
          );
          return;
        case "C":
          this.addNames(value("list of command names must follow -C"));
          return;
        case "t":
          this.addTerminals(value("list of terminals (pty, tty...) must follow -t"));
          return;
        case "G":
        case "g":
          this.addGroups(value("list of real groups must follow -G"), letter);
          return;
        case "s":
          request.lists.push(
            this.pidList(value("list of session IDs must follow -s"), ({ session }) => session),
          );
          return;
        case "c":
        case "F":
        case "l":
        case "L":
        case "m":
        case "M":
        case "n":
        case "O":
        case "P":
        case "T":
        case "V":
        case "y":
        case "Z":
          throw new Unsimulated(`-${letter}`);
        default:
          throw new PsError("unsupported SysV option");
      }
    }
  }

  private readBsd(letters: readonly string[]): void {
    const { request } = this;
    for (const [position, letter] of letters.entries()) {
      const value = (missing: string) => this.value(letters.slice(position + 1), missing);
      switch (letter) {
        case "a":
          request.bsdAll = true;
          break;
        case "x":
          request.bsdNoTty = true;
          break;
        case "u":
          request.bsdFormat = "bsdUser";
          break;
        case "j":
          request.bsdFormat = "bsdJobs";
          break;
        case "f":
          request.forest = "drawn";
          break;
        case "h":
          request.headers = false;
          break;
        case "r":
          request.running = true;
          break;
        case "w":
          request.wide++;
          break;
        case "o":
          this.addColumns(value("format specification must follow o"));
          return;
        case "k":
          this.addSortKeys(value("long sort specification must follow 'k'"));
          return;
        case "p":
          this.addPids(value("list of process IDs must follow p"));
          return;
        case "U":
          this.addUsers(value("list of users must follow U"));
          return;
        case "t":
          this.addTerminals(value("list of terminals (pty, tty...) must follow t"));
          return;
        case "c":
        case "e":
        case "g":
        case "H":
        case "l":
        case "L":
        case "m":
        case "M":
        case "n":
        case "N":
        case "O":
        case "s":
        case "S":
        case "T":
        case "v":
        case "V":
        case "X":
        case "Z":
          throw new Unsimulated(letter);
        default:
          throw new PsError("unsupported option (BSD syntax)");
      }
    }
  }

  private readLong(word: string): void {
    const { request } = this;
    const equals = word.indexOf("=");
    const name = equals < 0 ? word.slice(2) : word.slice(2, equals);
    const value = (missing: string) =>
      equals < 0 ? this.value([], missing) : word.slice(equals + 1);
    switch (name) {
      case "forest":
        request.forest = "drawn";
        return;
      case "deselect":
        request.negate = true;
        return;
      case "headers":
      case "header":
        request.headers = true;
        return;
      case "no-headers":
      case "no-header":
      case "noheaders":
      case "noheader":
      case "no-heading":
      case "noheading":
        request.headers = false;
        return;
      case "sort":
        this.addSortKeys(value("long sort specification must follow '--sort'"));
        return;
      case "format":
        this.addColumns(value("format specification must follow --format"));
        return;
      case "pid":
      case "quick-pid":
        this.addPids(value(`list of process IDs must follow --${name}`));
        return;
      case "ppid":
        request.lists.push(
          this.pidList(value("list of process IDs must follow --ppid"), ({ ppid }) => ppid),
        );
        return;
      case "user":
      case "User":
        this.addUsers(value(`list of users must follow --${name}`));
        return;
      case "tty":
        this.addTerminals(value("list of terminals must follow --tty"));
        return;
      case "group":
      case "Group":
        this.addGroups(value(`list of groups must follow --${name}`), name);
        return;
      case "sid":
        request.lists.push(
          this.pidList(value("some sid thing(s) must follow --sid"), ({ session }) => session),
        );
        return;
      case "cols":
      case "columns":
      case "width": {
        const width = Number(value(`number of columns must follow --${name}`));
        if (!Number.isInteger(width) || width < 1) {
          throw new PsError(`number of columns must follow --${name}, --width, or --columns`);
        }
        request.width = width;
        return;
      }
      case "context":
      case "cumulative":
      case "date-format":
      case "delimiter":
      case "help":
      case "info":
      case "lines":
      case "rows":
      case "signames":
      case "version":
        throw new Unsimulated(`--${name}`);
      default:
        throw new PsError("unknown gnu long option");
    }
  }

  private addPids(text: string): void {
    this.request.lists.push(this.pidList(text, (process) => process.pid));
  }

  private pidList(text: string, key: (process: Process) => number): Test {
    const ids = splitList(text).map((item) => {
      if (!/^\d+$/u.test(item) || Number(item) < 1 || Number(item) > 0x7fffffff) {
        throw new PsError("process ID list syntax error");
      }
      return Number(item);
    });
    return (process) => ids.includes(key(process));
  }

  private addUsers(text: string): void {
    const uids = splitList(text).map((item): number => {
      const user = findUser(this.host, item);
      if (user === undefined && !/^\d+$/u.test(item)) {
        throw new PsError("user name does not exist");
      }
      return user?.uid ?? Number(item);
    });
    this.request.lists.push((process) => uids.includes(process.uid));
  }

  private addGroups(text: string, option: string): void {
    const items = splitList(text);
    if (option === "g" && items.every((item) => /^\d+$/u.test(item))) {
      // `-g` with numbers selects sessions.
      this.request.lists.push((process) => items.includes(String(process.session)));
      return;
    }
    const gids = items.map((item): number => {
      const group = findGroup(this.host, item);
      if (group === undefined && !/^\d+$/u.test(item)) {
        throw new PsError("group name does not exist");
      }
      return group?.gid ?? Number(item);
    });
    this.request.lists.push((process) => {
      const gid = findUserByUid(this.host, process.uid)?.gid;
      return gid !== undefined && gids.includes(gid);
    });
  }

  private addNames(text: string): void {
    const names = splitList(text).map((name) => name.slice(0, 15));
    this.request.lists.push((process) => names.includes(process.name.slice(0, 15)));
  }

  private addTerminals(text: string): void {
    const names = splitList(text).map((name) => name.replace(/^\/dev\//u, ""));
    this.request.lists.push((process) => {
      const { tty } = process;
      return tty === undefined
        ? names.includes("?") || names.includes("-")
        : names.some((name) => name === tty || `tty${name}` === tty || `pts/${name}` === tty);
    });
  }

  /** `pid,user=NAME,args`: only the last column of an argument may have a header with commas. */
  private addColumns(text: string): void {
    let rest = text;
    while (rest !== "") {
      const match = /^[\s,]*([^\s,=]+)(=.*)?/su.exec(rest);
      if (match === null) {
        throw new PsError("improper list");
      }
      const [whole, name = "", header] = match;
      this.request.columns.push(formatColumn(name, header?.slice(1)));
      rest = rest.slice(whole.length);
    }
  }

  private addSortKeys(text: string): void {
    for (const item of splitList(text)) {
      const name = item.replace(/^[+-]/u, "");
      if (!PS_COLUMNS.has(name)) {
        throw new PsError("unknown sort specifier");
      }
      this.request.sort.push({ name, descending: item.startsWith("-") });
    }
  }
}

function splitList(text: string): readonly string[] {
  const items = text.split(/[\s,]+/u).filter((item) => item !== "");
  if (items.length === 0) {
    throw new PsError("improper list");
  }
  return items;
}

function formatColumn(name: string, header: string | undefined): FormatColumn {
  const column = PS_COLUMNS.get(name);
  if (column === undefined) {
    throw new PsError(`unknown user-defined format specifier "${name}"`);
  }
  const isCommand = ["args", "cmd", "command", "comm", "ucmd", "ucomm"].includes(name);
  return { column, header: header ?? column.header, isCommand };
}

// Selecting and sorting.

function isSelected(
  process: Process,
  request: PsRequest,
  uid: number,
  tty: string | undefined,
): boolean {
  return (
    matches(process, request, uid, tty) !== request.negate &&
    (!request.running || process.state === "R" || process.state === "D")
  );
}

function matches(
  process: Process,
  request: PsRequest,
  uid: number,
  tty: string | undefined,
): boolean {
  if (request.all || request.lists.some((test) => test(process))) {
    return true;
  }
  if (request.noLeaders !== undefined) {
    const hasTty = process.tty !== undefined || request.noLeaders === "all";
    if (hasTty && process.session !== process.pid) {
      return true;
    }
  }
  if (request.bsdAll || request.bsdNoTty) {
    return (
      (request.bsdAll || process.uid === uid) && (request.bsdNoTty || process.tty !== undefined)
    );
  }
  if (request.lists.length > 0 || request.noLeaders !== undefined) {
    return false;
  }
  return process.uid === uid && process.tty !== undefined && process.tty === tty;
}

function sortProcesses(
  processes: readonly Process[],
  keys: readonly SortKey[],
  view: ProcessView,
): readonly Process[] {
  const compare = (a: Process, b: Process): number => {
    for (const { name, descending } of keys) {
      const column = PS_COLUMNS.get(name);
      if (column === undefined) {
        continue;
      }
      const order = column.sortKey
        ? column.sortKey(a, view) - column.sortKey(b, view)
        : compareTexts(sortText(name, a, view), sortText(name, b, view));
      if (order !== 0) {
        return descending ? -order : order;
      }
    }
    return a.pid - b.pid;
  };
  return processes.toSorted(compare);
}

/** Users sort by their full name; the column may have shortened it. */
function sortText(name: string, process: Process, view: ProcessView): string {
  return ["user", "euser", "ruser", "uname"].includes(name)
    ? userNameOf(view.host, process.uid)
    : (PS_COLUMNS.get(name)?.value(process, view) ?? "");
}

function compareTexts(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

// Writing the table.

function formatOf(request: PsRequest): readonly FormatColumn[] {
  if (request.columns.length > 0) {
    return request.columns;
  }
  const name =
    request.bsdFormat ??
    (request.full
      ? request.jobs
        ? "fullJobs"
        : "full"
      : request.jobs
        ? "jobs"
        : request.bsd
          ? "bsd"
          : "default");
  return FORMATS[name].split(",").map((item) => {
    const [column = "", header] = item.split("=");
    return formatColumn(column, header);
  });
}

function renderTable(
  placed: readonly PlacedProcess[],
  columns: readonly FormatColumn[],
  view: ProcessView,
  request: PsRequest,
  context: CommandContext,
): string {
  const lines: string[] = [];
  if (request.headers && columns.some(({ header }) => header !== "")) {
    lines.push(
      layOutRow(
        columns.map(({ header }) => header),
        columns,
      ),
    );
  }
  for (const { process, prefix } of placed) {
    const cells = columns.map(({ column, isCommand }) => {
      const value = column.value(process, view);
      return isCommand ? prefix + value : value;
    });
    lines.push(layOutRow(cells, columns));
  }
  const limit = lineWidth(request, context);
  return lines
    .map((line) => `${limit === undefined ? line : Array.from(line).slice(0, limit).join("")}\n`)
    .join("");
}

/** The longest line: the terminal's width, 132 with one `w`, and no limit for `ww` or a pipe. */
function lineWidth(request: PsRequest, context: CommandContext): number | undefined {
  if (request.wide > 1) {
    return undefined;
  }
  const width = request.width ?? context.terminal?.columns;
  if (width === undefined) {
    return undefined;
  }
  return request.wide === 1 ? Math.max(132, width) : width;
}
