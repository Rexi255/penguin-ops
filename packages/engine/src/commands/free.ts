// `free` from procps 4.0.4: the main memory and swap space in use, in one of many units.
// Repeating the output (`-s`, `-c`) and the lines `-l`, `-L` and `-v` are not simulated.

import type { CommandInvocation } from "../command-registry";
import { sessionSystem } from "../host-system";
import type { CommandResult } from "../interpreter";
import type { OptionSpec } from "../options";
import { defineUsageCommand, flag, withValue } from "./system-options";

const FAILURE = 1;

type FreeOption =
  | ("bytes" | "kilo" | "mega" | "giga" | "tera" | "peta" | "kibi" | "mebi" | "gibi" | "tebi")
  | ("pebi" | "human" | "si" | "lohi" | "line" | "total" | "committed" | "seconds" | "count")
  | ("wide" | "help" | "version");

const OPTIONS: readonly OptionSpec<FreeOption>[] = [
  flag("bytes", "b"),
  flag("kilo", undefined),
  flag("mega", undefined),
  flag("giga", undefined),
  flag("tera", undefined),
  flag("peta", undefined),
  flag("kibi", "k"),
  flag("mebi", "m"),
  flag("gibi", "g"),
  flag("tebi", undefined),
  flag("pebi", undefined),
  flag("human", "h"),
  flag("si", undefined),
  flag("lohi", "l"),
  flag("line", "L"),
  flag("total", "t"),
  flag("committed", "v"),
  withValue("seconds", "s"),
  withValue("count", "c"),
  flag("wide", "w"),
  flag("help", undefined),
  flag("version", "V"),
];

const usage = (name: string): string => `
Usage:
 ${name} [options]

Options:
 -b, --bytes         show output in bytes
     --kilo          show output in kilobytes
     --mega          show output in megabytes
     --giga          show output in gigabytes
     --tera          show output in terabytes
     --peta          show output in petabytes
 -k, --kibi          show output in kibibytes
 -m, --mebi          show output in mebibytes
 -g, --gibi          show output in gibibytes
     --tebi          show output in tebibytes
     --pebi          show output in pebibytes
 -h, --human         show human-readable output
     --si            use powers of 1000 not 1024
 -l, --lohi          show detailed low and high memory statistics
 -L, --line          show output on a single line
 -t, --total         show total for RAM + swap
 -v, --committed     show committed memory and commit limit
 -s N, --seconds N   repeat printing every N seconds
 -c N, --count N     repeat printing N times, then exit
 -w, --wide          wide output

     --help     display this help and exit
 -V, --version  output version information and exit

For more details see free(1).
`;

/** The power of 1000 or 1024 of each unit; `-k`, `-m` and `-g` follow `--si`. */
const UNITS: ReadonlyMap<FreeOption, readonly [base: number | undefined, exponent: number]> =
  new Map<FreeOption, readonly [number | undefined, number]>([
    ["bytes", [1024, 0]],
    ["kilo", [1000, 1]],
    ["mega", [1000, 2]],
    ["giga", [1000, 3]],
    ["tera", [1000, 4]],
    ["peta", [1000, 5]],
    ["kibi", [undefined, 1]],
    ["mebi", [undefined, 2]],
    ["gibi", [undefined, 3]],
    ["tebi", [undefined, 4]],
    ["pebi", [undefined, 5]],
  ]);

export const free = defineUsageCommand<FreeOption>({
  name: "free",
  options: OPTIONS,
  simulated: [...UNITS.keys(), "human", "si", "total", "wide"],
  usageErrorStatus: FAILURE,
  usage,
  run: runFree,
});

function runFree(invocation: CommandInvocation<FreeOption>): CommandResult {
  const { world, session, clock, name, options, stdout, stderr } = invocation;
  const has = (id: FreeOption) => options.some((option) => option.id === id);
  const units = options.filter((option) => UNITS.has(option.id));
  if (new Set(units.map((option) => option.id)).size > 1) {
    stderr(`${name}: Multiple unit options doesn't make sense.\n`);
    return { exitStatus: FAILURE };
  }
  const base = has("si") ? 1000 : 1024;
  const [unitBase, exponent] = UNITS.get(units[0]?.id ?? "kibi") ?? [undefined, 1];
  const show = (kibibytes: number): string =>
    has("human")
      ? humanSize(kibibytes, base)
      : String(Math.floor((kibibytes * 1024) / (unitBase ?? base) ** exponent));

  const { memory } = sessionSystem(world, session, clock.now());
  const used = memory.total - memory.available;
  const swapFree = memory.swapTotal - memory.swapUsed;
  const cache = has("wide") ? [memory.buffers, memory.cached] : [memory.buffers + memory.cached];
  const row = (label: string, cells: readonly string[]) =>
    `${label.padEnd(8)}${cells.map((cell) => cell.padStart(12)).join("")}`;
  const headers = ["total", "used", "free", "shared"];
  const cacheHeaders = has("wide") ? ["buffers", "cache"] : ["buff/cache"];
  const lines = [
    row("", [...headers, ...cacheHeaders, "available"]),
    row(
      "Mem:",
      [memory.total, used, memory.free, memory.shared, ...cache, memory.available].map(show),
    ),
    row("Swap:", [memory.swapTotal, memory.swapUsed, swapFree].map(show)),
  ];
  if (has("total")) {
    const sums = [memory.total + memory.swapTotal, used + memory.swapUsed, memory.free + swapFree];
    lines.push(row("Total:", sums.map(show)));
  }
  stdout(`${lines.join("\n")}\n`);
  return { exitStatus: 0 };
}

/** `-h`: the largest unit in which the number stays short, with a decimal below 10: `7.6Gi`. */
function humanSize(kibibytes: number, base: 1000 | 1024): string {
  let value = kibibytes * 1024;
  if (value < base) {
    return `${String(value)}B`;
  }
  for (const letter of ["K", "M", "G", "T"]) {
    value /= base;
    const suffix = base === 1024 ? `${letter}i` : letter;
    if (value < 9.95) {
      return value.toFixed(1) + suffix;
    }
    if (Math.floor(value) < 1000) {
      return String(Math.floor(value)) + suffix;
    }
  }
  return `${value.toFixed(0)}${base === 1024 ? "Pi" : "P"}`;
}
