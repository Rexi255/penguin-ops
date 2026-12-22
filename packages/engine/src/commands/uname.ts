// The coreutils commands `uname` and `arch` 9.7: names of the running system. The kernel release
// comes from the host's system; its version string is that of Debian's package for it.

import { defineCommand, type CommandInvocation } from "../command-registry";
import { sessionSystem } from "../host-system";
import type { CommandResult } from "../interpreter";
import { tryHelpMessage } from "../options";
import { localeQuote } from "../quote";

const FAILURE = 1;
const MACHINE = "x86_64";

/** When Debian built the kernel, as the version string of its package says. */
const KERNEL_BUILD_DATE = "2025-11-05";

/** Writes the error for the first operand of a command that takes none, or `undefined`. */
export function rejectOperands(
  { name, operands, stderr }: CommandInvocation,
  allowed = 0,
  exitStatus = FAILURE,
): CommandResult | undefined {
  const extra = operands[allowed];
  if (extra === undefined) {
    return undefined;
  }
  stderr(`${name}: extra operand ${localeQuote(extra)}\n${tryHelpMessage(name)}`);
  return { exitStatus };
}

export const uname = defineCommand({
  name: "uname",
  options: [
    { id: "all", short: "a", long: "all", argument: "none" },
    { id: "kernel-name", short: "s", long: "kernel-name", argument: "none" },
    { id: "kernel-name", long: "sysname", argument: "none" },
    { id: "nodename", short: "n", long: "nodename", argument: "none" },
    { id: "kernel-release", short: "r", long: "kernel-release", argument: "none" },
    { id: "kernel-release", long: "release", argument: "none" },
    { id: "kernel-version", short: "v", long: "kernel-version", argument: "none" },
    { id: "machine", short: "m", long: "machine", argument: "none" },
    { id: "processor", short: "p", long: "processor", argument: "none" },
    { id: "hardware-platform", short: "i", long: "hardware-platform", argument: "none" },
    { id: "operating-system", short: "o", long: "operating-system", argument: "none" },
    { id: "help", long: "help", argument: "none" },
    { id: "version", long: "version", argument: "none" },
  ],
  simulated: [
    "all",
    "kernel-name",
    "nodename",
    "kernel-release",
    "kernel-version",
    "machine",
    "processor",
    "hardware-platform",
    "operating-system",
  ],
  usageErrorStatus: FAILURE,
  run: (invocation) => {
    const { world, session, clock, options, stdout } = invocation;
    const rejected = rejectOperands(invocation);
    if (rejected !== undefined) {
      return rejected;
    }
    const release = sessionSystem(world, session, clock.now()).kernelRelease;
    const debianVersion = release.replace(/\+.*$/u, "");
    const fields = [
      ["kernel-name", "Linux"],
      ["nodename", session.host],
      ["kernel-release", release],
      ["kernel-version", `#1 SMP PREEMPT_DYNAMIC Debian ${debianVersion}-1 (${KERNEL_BUILD_DATE})`],
      ["machine", MACHINE],
      // Debian's kernel does not know these two; `-a` leaves them out.
      ["processor", "unknown"],
      ["hardware-platform", "unknown"],
      ["operating-system", "GNU/Linux"],
    ] as const;
    const wanted = new Set<string>(options.map((option) => option.id));
    const shown = fields.filter(([id, value]) =>
      wanted.has("all")
        ? value !== "unknown"
        : wanted.has(id) || (wanted.size === 0 && id === "kernel-name"),
    );
    stdout(`${shown.map(([, value]) => value).join(" ")}\n`);
    return { exitStatus: 0 };
  },
});

export const arch = defineCommand({
  name: "arch",
  options: [
    { id: "help", long: "help", argument: "none" },
    { id: "version", long: "version", argument: "none" },
  ],
  simulated: [],
  usageErrorStatus: FAILURE,
  run: (invocation) => {
    const rejected = rejectOperands(invocation);
    if (rejected === undefined) {
      invocation.stdout(`${MACHINE}\n`);
    }
    return rejected ?? { exitStatus: 0 };
  },
});
