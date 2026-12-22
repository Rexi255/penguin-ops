// The command `tree` 2.2.1: a directory and everything below it as a tree, and how many directories
// and files that are. tree reads its options itself: letters may be joined (`-aL 2`), and options may
// follow the directories. Names are sorted like in `ls`; hidden files need `-a`.

import type { RegisteredCommand } from "../command-registry";
import { compareNames } from "../collation";
import { type FileStatus, fileStatus, modeString } from "../file-status";
import type { SymlinkNode } from "../fs-node";
import { openDirectory } from "../fs-read";
import { hostOf } from "../fs-tree";
import type { CommandContext, CommandResult } from "../interpreter";
import { childPath, groupName, listingTime, lstatPath, ownerName, statPath } from "./file-details";
import { compileFnmatch, type NameMatcher } from "./find-fnmatch";

/** The exit status after an error in the options. */
const USAGE_FAILURE = 1;

/** The exit status if a directory could not be opened. */
const FAILURE = 2;

/** The letters the game simulates; `L`, `P` and `I` take an argument. */
const SIMULATED_LETTERS = "adfiLPIpsughDFrtUnN";

/** The other letters of tree 2.2.1. */
const OTHER_LETTERS = "lxRQqACSXJcvTHo";

/** The simulated long options with the letter that does the same, or a name of their own. */
const LONG_OPTIONS: Readonly<Record<string, string>> = {
  "--dirsfirst": "dirsfirst",
  "--filesfirst": "filesfirst",
  "--noreport": "noreport",
  "--prune": "prune",
};

const OTHER_LONG_OPTIONS: ReadonlySet<string> = new Set([
  "--charset",
  "--compress",
  "--device",
  "--du",
  "--filelimit",
  "--fflinks",
  "--fromfile",
  "--fromtabfile",
  "--gitfile",
  "--gitignore",
  "--help",
  "--hintro",
  "--houtro",
  "--hyperlink",
  "--ignore-case",
  "--info",
  "--infofile",
  "--inodes",
  "--matchdirs",
  "--metafirst",
  "--nolinks",
  "--opt-toggle",
  "--si",
  "--sort",
  "--timefmt",
  "--version",
]);

/** The line drawing of tree in a UTF-8 locale; the blanks after `│` are no-break spaces. */
const BRANCH = "├── ";
const LAST_BRANCH = "└── ";
const VERTICAL = "│\u00a0\u00a0 ";
const BLANK = "    ";

interface TreeSettings {
  readonly flags: ReadonlySet<string>;
  readonly maxDepth: number;
  readonly include: readonly NameMatcher[];
  readonly exclude: readonly NameMatcher[];
}

/** Where a symbolic link leads: its text, and the status of the target unless it is broken. */
interface TreeLink {
  readonly target: string;
  readonly status: FileStatus | undefined;
}

/** An entry of the tree with everything below it that is shown. */
interface TreeNode {
  readonly name: string;
  readonly path: string;
  readonly status: FileStatus;
  readonly children: readonly TreeNode[];
  /** Whether the directory could not be opened. */
  readonly failed: boolean;
  /** Set for a symbolic link. */
  readonly link?: TreeLink;
}

/** Whether tree counts `node` as a directory: also a symbolic link to one. */
function isDirectory({ status, link }: TreeNode): boolean {
  return (link === undefined ? status : link.status)?.kind === "directory";
}

export const tree: RegisteredCommand = { name: "tree", run: runTree };

function runTree(context: CommandContext): CommandResult {
  const { args, stderr } = context;
  const flags = new Set<string>();
  const operands: string[] = [];
  const include: NameMatcher[] = [];
  const exclude: NameMatcher[] = [];
  let maxDepth = Infinity;
  const fail = (message: string): CommandResult => {
    stderr(`tree: ${message}\n`);
    return { exitStatus: USAGE_FAILURE };
  };
  let optionsEnd = false;
  for (let index = 0; index < args.length; index++) {
    const arg = args[index] ?? "";
    if (optionsEnd || !arg.startsWith("-") || arg === "-") {
      operands.push(arg);
    } else if (arg === "--") {
      optionsEnd = true;
    } else if (arg.startsWith("--")) {
      const name = arg.replace(/=.*$/su, "");
      const flag = LONG_OPTIONS[arg];
      if (OTHER_LONG_OPTIONS.has(name)) {
        return { stop: { key: "option-not-simulated", option: name } };
      }
      if (flag === undefined) {
        return fail(`Invalid argument \`${arg}'.`);
      }
      flags.add(flag);
    } else {
      const letters = Array.from(arg.slice(1));
      for (const [position, letter] of letters.entries()) {
        if (OTHER_LETTERS.includes(letter)) {
          return { stop: { key: "option-not-simulated", option: `-${letter}` } };
        }
        if (!SIMULATED_LETTERS.includes(letter)) {
          return fail(`Invalid argument -\`${letter}'.`);
        }
        flags.add(letter);
        if (!"LPI".includes(letter)) {
          continue;
        }
        // Only the level may stand in the same argument as its letter.
        const attached = letters.slice(position + 1).join("");
        const inPlace = letter === "L" && /^\d/u.test(attached);
        const value = inPlace ? attached : args[++index];
        if (value === undefined) {
          return fail(`Missing argument to -${letter} option.`);
        }
        if (letter === "L") {
          maxDepth = /^\d+/u.test(value) ? Number.parseInt(value, 10) : 0;
          if (maxDepth < 1) {
            return fail("Invalid level, must be greater than 0.");
          }
        } else {
          (letter === "P" ? include : exclude).push(...compilePatterns(value));
        }
        if (inPlace) {
          break;
        }
      }
    }
  }
  const settings = { flags, maxDepth, include, exclude };
  return new TreeListing(context, settings).run(operands.length === 0 ? ["."] : operands);
}

/** The patterns of `-P` and `-I`, separated by `|`. */
function compilePatterns(text: string): readonly NameMatcher[] {
  return text.split("|").map((pattern) => compileFnmatch(pattern));
}

/** One run of `tree` over its directories. */
class TreeListing {
  private directories = 0;
  private files = 0;
  private failed = false;

  constructor(
    private readonly context: CommandContext,
    private readonly settings: TreeSettings,
  ) {}

  run(operands: readonly string[]): CommandResult {
    const { world, session, stdout } = this.context;
    for (const operand of operands) {
      const found = statPath(world, session, operand);
      if (!found.ok) {
        stdout(`${operand}  [error opening dir]\n`);
        this.failed = true;
        continue;
      }
      const root = this.read(operand, operand, fileStatus(found.node), 1);
      this.writeLine("", root);
      this.writeChildren(root, "");
      if (root.status.kind !== "directory") {
        this.files++;
      } else if (root.children.length > 0) {
        // tree counts the directory itself unless it is empty.
        this.directories++;
      }
    }
    if (!this.has("noreport")) {
      const plural = this.directories === 1 ? "directory" : "directories";
      const files = `, ${String(this.files)} ${this.files === 1 ? "file" : "files"}`;
      stdout(`\n${String(this.directories)} ${plural}${this.has("d") ? "" : files}\n`);
    }
    return { exitStatus: this.failed ? FAILURE : 0 };
  }

  private has(flag: string): boolean {
    return this.settings.flags.has(flag);
  }

  /** Reads the entry `name` at `path` and what is shown below it; its children are at `depth`. */
  private read(name: string, path: string, status: FileStatus, depth: number): TreeNode {
    const leaf: TreeNode = { name, path, status, children: [], failed: false };
    if (status.kind !== "directory" || depth > this.settings.maxDepth) {
      return leaf;
    }
    const { world, session } = this.context;
    const opened = openDirectory(world, session, path);
    if (!opened.ok) {
      this.failed = true;
      return { ...leaf, failed: true };
    }
    const children: TreeNode[] = [];
    for (const entry of opened.entries) {
      if (
        entry.name === "." ||
        entry.name === ".." ||
        !this.isShown(entry.name, childPath(path, entry.name), entry.kind)
      ) {
        continue;
      }
      const childName = childPath(path, entry.name);
      const found = lstatPath(world, session, childName);
      if (!found.ok) {
        continue;
      }
      const { node } = found;
      const entryNode = this.read(entry.name, childName, fileStatus(node), depth + 1);
      const child =
        node.kind === "symlink" ? { ...entryNode, link: this.link(childName, node) } : entryNode;
      if (!this.has("prune") || !isDirectory(child) || child.children.length > 0) {
        children.push(child);
      }
    }
    return { ...leaf, children: this.sort(children) };
  }

  /** What tree says about the symbolic link `node` at `path`; it does not go into directories. */
  private link(path: string, node: SymlinkNode): TreeLink {
    const { world, session } = this.context;
    const target = statPath(world, session, path);
    return { target: node.target, status: target.ok ? fileStatus(target.node) : undefined };
  }

  private isShown(name: string, path: string, kind: FileStatus["kind"]): boolean {
    const { include, exclude } = this.settings;
    if (name.startsWith(".") && !this.has("a")) {
      return false;
    }
    const { world, session } = this.context;
    const target = kind === "symlink" ? statPath(world, session, path) : undefined;
    if (kind !== "directory" && !(target?.ok === true && target.node.kind === "directory")) {
      const included = include.length === 0 || include.some((matches) => matches(name));
      if (this.has("d") || !included) {
        return false;
      }
    }
    return !exclude.some((matches) => matches(name));
  }

  private sort(children: readonly TreeNode[]): readonly TreeNode[] {
    if (this.has("U")) {
      return children;
    }
    const direction = this.has("r") ? -1 : 1;
    const kindOrder = this.has("dirsfirst") ? -1 : this.has("filesfirst") ? 1 : 0;
    return [...children].sort((a, b) => {
      if (kindOrder !== 0 && isDirectory(a) !== isDirectory(b)) {
        return isDirectory(a) ? kindOrder : -kindOrder;
      }
      const byTime = this.has("t") ? a.status.mtime - b.status.mtime : 0;
      return direction * (byTime || compareNames(a.name, b.name));
    });
  }

  private writeChildren(node: TreeNode, indent: string): void {
    for (const [index, child] of node.children.entries()) {
      const last = index === node.children.length - 1;
      const plain = this.has("i");
      this.writeLine(plain ? "" : indent + (last ? LAST_BRANCH : BRANCH), child);
      if (isDirectory(child)) {
        this.directories++;
      } else {
        this.files++;
      }
      this.writeChildren(child, indent + (last ? BLANK : VERTICAL));
    }
  }

  private writeLine(prefix: string, node: TreeNode): void {
    const { status } = node;
    let line = prefix + this.details(status) + (this.has("f") ? node.path : node.name);
    const { link } = node;
    if (link !== undefined) {
      line += ` -> ${link.target}`;
    }
    const shown = link === undefined ? status : link.status;
    if (this.has("F") && shown !== undefined && !line.endsWith("/")) {
      if (shown.kind === "directory") {
        line += "/";
      } else if (shown.kind === "file" && (shown.mode & 0o111) !== 0) {
        line += "*";
      }
    }
    this.context.stdout(`${line}${node.failed ? "  [error opening dir]" : ""}\n`);
  }

  /** The details in brackets, such as `[-rw-r--r--  120]  `, or nothing (`fillinfo`). */
  private details(status: FileStatus): string {
    const { world, session, clock } = this.context;
    const host = hostOf(world, session);
    const parts: string[] = [];
    if (this.has("p")) {
      parts.push(modeString(status.kind, status.mode));
    }
    if (this.has("u")) {
      parts.push((ownerName(host, status) ?? String(status.owner)).slice(0, 32).padEnd(8));
    }
    if (this.has("g")) {
      parts.push((groupName(host, status) ?? String(status.group)).slice(0, 32).padEnd(8));
    }
    if (this.has("h")) {
      parts.push(shortSize(status.size));
    } else if (this.has("s")) {
      parts.push(String(status.size).padStart(11));
    }
    if (this.has("D")) {
      parts.push(listingTime(status.mtime, clock.now()));
    }
    return parts.length === 0 ? "" : `[${parts.join(" ")}]  `;
  }
}

/** The size of `-h` in four characters, such as ` 512` or `4.0K` (`psize`). */
function shortSize(size: number): string {
  if (size < 1024) {
    return String(size).padStart(4);
  }
  const units = ["K", "M", "G", "T"];
  let value = size / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value >= 10 ? value.toFixed(0).padStart(3) : value.toFixed(1)}${units[unit] ?? ""}`;
}
