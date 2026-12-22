// The command `find` of findutils 4.10: walks through directory trees and tests an expression for
// every file (`find-parse.ts`). A directory comes before its contents, or after them with `-depth`
// and `-delete`. The entries of a directory come in the order the game stores them; on a real
// system the order depends on the file system, too. Commands of `-exec` run in the world as the walk
// has changed it so far.

import type { RegisteredCommand } from "../command-registry";
import { fileStatus, modeString } from "../file-status";
import { openDirectory } from "../fs-read";
import { removeEntry } from "../fs-remove";
import { hostOf } from "../fs-tree";
import { inodeNumber } from "../inode";
import type { CommandContext, CommandResult } from "../interpreter";
import type { LookupResult } from "../lookup";
import { localeQuote } from "../quote";
import type { Host, World } from "../world";
import { baseName } from "./basename";
import { LOOKUP_ERROR_MESSAGES } from "./directory-names";
import { directoryName } from "./dirname";
import { childPath, groupName, listingTime, lstatPath, ownerName, statPath } from "./file-details";
import { type FindFile, TYPE_LETTERS } from "./find-file";
import {
  type FindCommandLine,
  type FindExec,
  type FindExpression,
  FindFailure,
  FindStop,
  parseFind,
} from "./find-parse";
import { formatFile } from "./find-printf";
import { TERMINAL_INPUT } from "./head-tail";
import { REMOVE_ERROR_MESSAGES } from "./unlink";

/** The exit status after an error. */
const FAILURE = 1;

export const find: RegisteredCommand = {
  name: "find",
  run: (context) => {
    let commandLine: FindCommandLine;
    try {
      commandLine = parseFind(context);
    } catch (failure) {
      if (failure instanceof FindStop) {
        return failure.stop;
      }
      if (failure instanceof FindFailure) {
        context.stderr(failure.messages.map((message) => `find: ${message}\n`).join(""));
        return { exitStatus: FAILURE };
      }
      throw failure;
    }
    context.stderr(commandLine.warnings.map((warning) => `find: ${warning}\n`).join(""));
    return new Walk(context, commandLine).run();
  },
};

/** `-quit` ends the walk. */
class Quit extends Error {
  constructor() {
    super("-quit");
  }
}

/** A directory that the walk is in. */
type OpenDirectory = Pick<FindFile, "path" | "canonicalPath">;

/** The letter of `-xtype` for what lstat(2) or stat(2) found. */
function otherType(found: LookupResult): string {
  if (found.ok) {
    return TYPE_LETTERS[found.node.kind];
  }
  return found.error === "ELOOP" ? "L" : "N";
}

/** One run of `find` over its starting points. */
class Walk {
  private world: World;
  private exitStatus = 0;
  /** The directory that `-prune` keeps the walk out of. */
  private readonly pruned = new Set<FindFile>();
  /** The files that the commands of `-exec ... +` get at the end. */
  private readonly batches = new Map<FindExec, string[]>();

  constructor(
    private readonly context: CommandContext,
    private readonly commandLine: FindCommandLine,
  ) {
    this.world = context.world;
  }

  run(): CommandResult {
    try {
      this.walk();
      for (const [action, files] of this.batches) {
        if (!this.runCommand([...action.command, ...files])) {
          this.exitStatus = FAILURE;
        }
      }
    } catch (failure) {
      if (!(failure instanceof FindStop)) {
        throw failure;
      }
      return { world: this.world, ...failure.stop };
    }
    return { exitStatus: this.exitStatus, world: this.world };
  }

  private walk(): void {
    try {
      for (const start of this.commandLine.starts) {
        this.visit(start, start, 0, []);
      }
    } catch (failure) {
      if (!(failure instanceof Quit)) {
        throw failure;
      }
    }
  }

  private host(): Host {
    return hostOf(this.world, this.context.session);
  }

  /**
   * Visits the file at `path` and everything below it. `above` are the directories the walk is in,
   * by their canonical paths with the names it gave them.
   */
  private visit(path: string, start: string, depth: number, above: readonly OpenDirectory[]): void {
    const { follows, minDepth, maxDepth, depthFirst, expression } = this.commandLine;
    const { session } = this.context;
    const itself = lstatPath(this.world, session, path);
    const follow = follows === "all" || (follows === "starts" && depth === 0);
    const target = statPath(this.world, session, path);
    // A broken link counts as the link itself, also with `-L`.
    const found = follow && target.ok ? target : itself;
    if (!found.ok) {
      this.fail(`${localeQuote(path)}: ${LOOKUP_ERROR_MESSAGES[found.error]}`);
      return;
    }
    const loop = above.find((directory) => directory.canonicalPath === found.path);
    if (loop !== undefined) {
      this.fail(
        "File system loop detected; the following directory is part of the cycle: " +
          localeQuote(path),
      );
      return;
    }
    const file: FindFile = {
      path,
      base: baseName(path),
      start,
      depth,
      node: found.node,
      status: fileStatus(found.node),
      otherType: () => otherType(follow ? itself : target),
      canonicalPath: found.path,
    };
    if (!depthFirst && depth >= minDepth) {
      this.evaluate(expression, file);
    }
    const pruned = this.pruned.delete(file) && !depthFirst;
    if (found.node.kind === "directory" && depth < maxDepth && !pruned) {
      this.visitEntries(path, start, depth + 1, [...above, file]);
    }
    if (depthFirst && depth >= minDepth) {
      this.evaluate(expression, file);
    }
  }

  private visitEntries(
    path: string,
    start: string,
    depth: number,
    above: readonly OpenDirectory[],
  ): void {
    const opened = openDirectory(this.world, this.context.session, path);
    if (!opened.ok) {
      this.fail(`${localeQuote(path)}: ${LOOKUP_ERROR_MESSAGES[opened.error]}`);
      return;
    }
    for (const entry of opened.entries) {
      if (entry.name !== "." && entry.name !== "..") {
        this.visit(childPath(path, entry.name), start, depth, above);
      }
    }
  }

  private evaluate(expression: FindExpression, file: FindFile): boolean {
    const { stdout } = this.context;
    switch (expression.kind) {
      case "and":
        return this.evaluate(expression.left, file) && this.evaluate(expression.right, file);
      case "or":
        return this.evaluate(expression.left, file) || this.evaluate(expression.right, file);
      case "comma":
        this.evaluate(expression.left, file);
        return this.evaluate(expression.right, file);
      case "not":
        return !this.evaluate(expression.operand, file);
      case "test":
        return expression.test(file);
      case "empty":
        return this.isEmpty(file);
      case "print":
        stdout(file.path + expression.end);
        return true;
      case "printf":
        stdout(formatFile(expression.format, file, this.host()));
        return true;
      case "ls":
        stdout(this.listingLine(file));
        return true;
      case "prune":
        this.pruned.add(file);
        return true;
      case "quit":
        throw new Quit();
      case "delete":
        return this.delete(file);
      case "exec":
        return this.execute(expression, file);
    }
  }

  private isEmpty({ node, path }: FindFile): boolean {
    if (node.kind === "file") {
      return node.content === "";
    }
    if (node.kind !== "directory") {
      return false;
    }
    const opened = openDirectory(this.world, this.context.session, path);
    if (!opened.ok) {
      this.fail(`${localeQuote(path)}: ${LOOKUP_ERROR_MESSAGES[opened.error]}`);
      return false;
    }
    // The entries always include `.` and `..`.
    return opened.entries.length === 2;
  }

  /** The line of `-ls`, like `ls -dils`. */
  private listingLine({ path, node, status, canonicalPath }: FindFile): string {
    const host = this.host();
    const columns = [
      String(inodeNumber(node, canonicalPath)).padStart(9),
      String(status.blocks / 2).padStart(6),
      modeString(status.kind, status.mode),
      String(status.links).padStart(3),
      (ownerName(host, status) ?? String(status.owner)).padEnd(8),
      (groupName(host, status) ?? String(status.group)).padEnd(8),
      status.device === undefined
        ? String(status.size).padStart(8)
        : `${String(status.device.major).padStart(3)}, ${String(status.device.minor).padStart(3)}`,
      listingTime(status.mtime, this.context.clock.now()),
      node.kind === "symlink" ? `${path} -> ${node.target}` : path,
    ];
    return `${columns.join(" ")}\n`;
  }

  /** `-delete`; the starting point `.` stays without a message. */
  private delete({ path, node }: FindFile): boolean {
    if (path === ".") {
      return true;
    }
    const { session, clock } = this.context;
    const kind = node.kind === "directory" ? "directory" : "file";
    const removed = removeEntry(this.world, session, path, kind, clock);
    if (!removed.ok) {
      this.fail(`cannot delete ${localeQuote(path)}: ${REMOVE_ERROR_MESSAGES[removed.error]}`);
      return false;
    }
    this.world = removed.world;
    return true;
  }

  private execute(action: FindExec, file: FindFile): boolean {
    if (action.batch) {
      const files = this.batches.get(action) ?? [];
      files.push(file.path);
      this.batches.set(action, files);
      return true;
    }
    const path = action.inDirectory && file.base !== "/" ? `./${file.base}` : file.path;
    const command = action.command.map((part) => part.replaceAll("{}", () => path));
    if (action.asks) {
      this.context.stderr(`< ${command[0] ?? ""} ... ${file.path} > ? `);
      throw new FindStop(TERMINAL_INPUT);
    }
    const inside = file.base === "." || file.base === "..";
    const directory = inside ? file.canonicalPath : directoryName(file.canonicalPath);
    return this.runCommand(command, action.inDirectory ? directory : undefined);
  }

  /** Runs a command, in `cwd` if given, and returns whether it succeeded. */
  private runCommand(command: readonly string[], cwd?: string): boolean {
    const { session, stdin, runCommand, stderr } = this.context;
    const [name = "", ...args] = command;
    const result = runCommand({
      name,
      args,
      world: this.world,
      session: cwd === undefined ? session : { ...session, cwd },
      stdin,
    });
    switch (result.kind) {
      case "not-found":
        stderr(`find: ${localeQuote(name)}: No such file or directory\n`);
        return false;
      case "stop":
        throw new FindStop(result.stop);
      case "exit":
        this.world = result.world;
        return result.exitStatus === 0;
    }
  }

  private fail(message: string): void {
    this.context.stderr(`find: ${message}\n`);
    this.exitStatus = FAILURE;
  }
}
