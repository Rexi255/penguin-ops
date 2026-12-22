// `df` from coreutils 9.7: the space or inodes of the mounted file systems, or of the ones that
// hold the files named. The sizes come from the model of the running system, not from the files
// of the world. Block sizes (`-B`), `--output` and `--sync` are not simulated.

import { type CommandInvocation, defineCommand } from "../command-registry";
import { hostOf } from "../fs-tree";
import { type Mount, systemOf } from "../host-system";
import type { CommandResult } from "../interpreter";
import { lookup } from "../lookup";
import { shellQuote } from "../quote";
import { LOOKUP_ERROR_MESSAGES } from "./directory-names";

const FAILURE = 1;

type DfOption =
  | ("all" | "block-size" | "inodes" | "human-readable" | "si" | "local" | "output")
  | ("portability" | "print-type" | "sync" | "no-sync" | "total" | "type" | "exclude-type")
  | ("kilobytes" | "megabytes" | "help" | "version" | "ignored");

export const df = defineCommand<DfOption>({
  name: "df",
  options: [
    { id: "all", short: "a", long: "all", argument: "none" },
    { id: "block-size", short: "B", long: "block-size", argument: "required" },
    { id: "inodes", short: "i", long: "inodes", argument: "none" },
    { id: "human-readable", short: "h", long: "human-readable", argument: "none" },
    { id: "si", short: "H", long: "si", argument: "none" },
    { id: "local", short: "l", long: "local", argument: "none" },
    { id: "output", long: "output", argument: "optional" },
    { id: "portability", short: "P", long: "portability", argument: "none" },
    { id: "print-type", short: "T", long: "print-type", argument: "none" },
    { id: "sync", long: "sync", argument: "none" },
    { id: "no-sync", long: "no-sync", argument: "none" },
    { id: "total", long: "total", argument: "none" },
    { id: "type", short: "t", long: "type", argument: "required" },
    { id: "exclude-type", short: "x", long: "exclude-type", argument: "required" },
    { id: "kilobytes", short: "k", argument: "none" },
    { id: "megabytes", short: "m", argument: "none" },
    { id: "ignored", short: "v", argument: "none" },
    { id: "help", long: "help", argument: "none" },
    { id: "version", long: "version", argument: "none" },
  ],
  simulated: [
    ...(["all", "inodes", "human-readable", "si", "local", "portability", "print-type"] as const),
    ...(["no-sync", "total", "type", "exclude-type", "kilobytes", "megabytes", "ignored"] as const),
  ],
  usageErrorStatus: FAILURE,
  run: runDf,
});

/** How sizes are written: the header of the size column and the text of a number of KiB. */
interface SizeStyle {
  readonly header: string;
  readonly show: (value: number) => string;
}

function runDf(invocation: CommandInvocation<DfOption>): CommandResult {
  const { world, session, clock, name, options, operands, stdout, stderr } = invocation;
  const has = (id: DfOption) => options.some((option) => option.id === id);
  const typesOf = (id: DfOption) =>
    options.filter((option) => option.id === id).map((option) => option.argument ?? "");
  const included = typesOf("type");
  const excluded = typesOf("exclude-type");
  const both = included.find((type) => excluded.includes(type));
  if (both !== undefined) {
    stderr(`${name}: file system type '${both}' both selected and excluded\n`);
    return { exitStatus: FAILURE };
  }
  const host = hostOf(world, session);
  const { mounts } = systemOf(host, clock.now());
  let exitStatus = 0;

  const chosen: Mount[] = [];
  if (operands.length === 0) {
    chosen.push(...mounts.filter((mount) => has("all") || mount.total > 0));
  }
  for (const operand of operands) {
    const device = mounts.find((mount) => mount.source === operand && operand.startsWith("/"));
    const target = mounts.find((mount) => mount.target === operand);
    const found = lookup(host.root, session.credentials, session.cwd, operand);
    if (device === undefined && target === undefined && !found.ok) {
      stderr(`${name}: ${shellQuote(operand)}: ${LOOKUP_ERROR_MESSAGES[found.error]}\n`);
      exitStatus = FAILURE;
      continue;
    }
    const mount = device ?? target ?? (found.ok ? mountOf(mounts, found.path) : undefined);
    if (mount !== undefined) {
      chosen.push(mount);
    }
  }
  const shown = chosen.filter(
    ({ type }) => (included.length === 0 || included.includes(type)) && !excluded.includes(type),
  );
  if (shown.length === 0) {
    if (exitStatus === 0) {
      stderr(`${name}: no file systems processed\n`);
    }
    return { exitStatus: FAILURE };
  }

  const inodes = has("inodes");
  const style = sizeStyle(invocation, inodes);
  const total: Mount = {
    ...{ source: "total", target: "-", type: "-" },
    ...sumOf(shown),
  };
  const rows = [...shown, ...(has("total") ? [total] : [])].map((mount) => {
    const [size, used, available] = inodes
      ? [mount.inodes, mount.inodesUsed, mount.inodes - mount.inodesUsed]
      : [mount.total, mount.used, mount.available];
    return [
      mount.source,
      ...(has("print-type") ? [mount.type] : []),
      ...[style.show(size), style.show(used), style.show(available)],
      usePercent(used, available),
      mount.target,
    ];
  });
  const human = has("human-readable") || has("si");
  const portable = has("portability") && !inodes;
  const headers = [
    "Filesystem",
    ...(has("print-type") ? ["Type"] : []),
    ...(inodes
      ? ["Inodes", "IUsed", "IFree", "IUse%"]
      : [
          style.header,
          "Used",
          human && !portable ? "Avail" : "Available",
          portable ? "Capacity" : "Use%",
        ]),
    "Mounted on",
  ];
  stdout(table([headers, ...rows], has("print-type") ? 2 : 1));
  return { exitStatus };
}

/** The file system that holds the canonical `path`: the mount with the longest target. */
function mountOf(mounts: readonly Mount[], path: string): Mount | undefined {
  return mounts
    .filter(({ target }) => target === "/" || path === target || path.startsWith(`${target}/`))
    .reduce<Mount | undefined>(
      (best, mount) =>
        best === undefined || mount.target.length >= best.target.length ? mount : best,
      undefined,
    );
}

function sumOf(mounts: readonly Mount[]) {
  const sum = (key: "total" | "used" | "available" | "inodes" | "inodesUsed") =>
    mounts.reduce((result, mount) => result + mount[key], 0);
  return {
    ...{ total: sum("total"), used: sum("used"), available: sum("available") },
    ...{ inodes: sum("inodes"), inodesUsed: sum("inodesUsed") },
  };
}

function sizeStyle(invocation: CommandInvocation<DfOption>, inodes: boolean): SizeStyle {
  const last = invocation.options.findLast((option) =>
    ["human-readable", "si", "kilobytes", "megabytes"].includes(option.id),
  )?.id;
  const portable = invocation.options.some((option) => option.id === "portability");
  if (last === "human-readable" || last === "si") {
    const base = last === "si" ? 1000 : 1024;
    return { header: "Size", show: (value) => humanSize(inodes ? value : value * 1024, base) };
  }
  if (last === "megabytes") {
    return {
      header: "1M-blocks",
      show: (value) => String(inodes ? value : Math.ceil(value / 1024)),
    };
  }
  return { header: portable ? "1024-blocks" : "1K-blocks", show: String };
}

/** Sizes rounded up like gnulib's `human_readable`: `9.5G`, `226G`, `0`. */
export function humanSize(bytes: number, base: 1000 | 1024): string {
  let value = bytes;
  let unit = "";
  for (const letter of [base === 1024 ? "K" : "k", "M", "G", "T", "P"]) {
    if (value < base) {
      break;
    }
    value /= base;
    unit = letter;
  }
  if (unit === "") {
    return String(value);
  }
  const tenths = Math.ceil(value * 10 - 1e-9);
  return tenths < 100
    ? `${String(Math.floor(tenths / 10))}.${String(tenths % 10)}${unit}`
    : `${String(Math.ceil(value - 1e-9))}${unit}`;
}

/** The share of the space for users that is in use, rounded up; `-` without any space. */
export function usePercent(used: number, available: number): string {
  const space = used + available;
  return space === 0 ? "-" : `${String(Math.ceil((used / space) * 100))}%`;
}

/** Texts on the left, numbers on the right, with the smallest widths of df.c's field table. */
function table(rows: readonly (readonly string[])[], textColumns: number): string {
  const last = (rows[0]?.length ?? 0) - 1;
  const widths = Array.from({ length: last }, (_, column) =>
    Math.max(
      column === 0 ? 14 : column < textColumns ? 4 : column === last - 1 ? 4 : 5,
      ...rows.map((row) => row[column]?.length ?? 0),
    ),
  );
  return rows
    .map((row) => {
      const cells = row.map((cell, column) => {
        const width = widths[column] ?? 0;
        return column < textColumns ? cell.padEnd(width) : cell.padStart(width);
      });
      return `${cells.join(" ")}\n`;
    })
    .join("");
}
