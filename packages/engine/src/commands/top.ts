// `top` from procps 4.0.4 in batch mode: `top -bn1` prints one snapshot of the summary and the
// processes. Without `-b`, `top` is a full-screen program that waits for keys, and without `-n`
// it repeats for ever; the game simulates neither.

import type { CommandInvocation } from "../command-registry";
import { hostOf } from "../fs-tree";
import { type Process, systemOf, withForegroundProcess } from "../host-system";
import type { CommandResult } from "../interpreter";
import { findUser } from "../world";
import { ENDLESS } from "./head-tail";
import { commandLine, cpuPercent, memoryPercent, userNameOf } from "./ps-columns";
import { defineUsageCommand, digits, flag, notSimulated, withValue } from "./system-options";
import { uptimeLine } from "./uptime";

const FAILURE = 1;

type TopOption =
  | ("batch" | "iterations" | "pid" | "filter-only-euser" | "sort-override" | "cmdline-toggle")
  | ("delay" | "idle-toggle" | "threads-show" | "secure-mode" | "single-cpu-toggle" | "width")
  | ("filter-any-user" | "scale-summary-mem" | "scale-task-mem" | "accum-time-toggle")
  | ("apply-defaults" | "list-fields" | "help" | "version");

export const top = defineUsageCommand<TopOption>({
  name: "top",
  options: [
    flag("apply-defaults", "A"),
    flag("batch", "b", "batch-mode"),
    flag("cmdline-toggle", "c"),
    withValue("delay", "d"),
    withValue("scale-summary-mem", "E"),
    withValue("scale-task-mem", "e"),
    flag("threads-show", "H"),
    flag("help", "h"),
    flag("idle-toggle", "i"),
    withValue("iterations", "n"),
    flag("list-fields", "O"),
    withValue("sort-override", "o"),
    withValue("pid", "p"),
    flag("accum-time-toggle", "S"),
    flag("secure-mode", "s"),
    withValue("filter-any-user", "U"),
    withValue("filter-only-euser", "u"),
    flag("version", "V"),
    { id: "width", short: "w", long: "width", argument: "optional" },
    flag("single-cpu-toggle", "1"),
  ],
  simulated: [
    ...(["batch", "iterations", "pid", "filter-only-euser", "sort-override"] as const),
    ...(["cmdline-toggle", "delay"] as const),
  ],
  usageErrorStatus: FAILURE,
  usage: () => "",
  run: runTop,
});

/** The fields `-o` can sort by. */
const SORT_KEYS: ReadonlyMap<string, (process: Process, now: number) => number | string> = new Map<
  string,
  (process: Process, now: number) => number | string
>([
  ["PID", (process) => process.pid],
  ["PR", (process) => process.nice],
  ["NI", (process) => process.nice],
  ["VIRT", (process) => process.virtual],
  ["RES", (process) => process.resident],
  ["%CPU", cpuPercent],
  ["%MEM", (process) => process.resident],
  ["TIME+", (process) => process.cpuTime],
  ["COMMAND", (process) => process.name],
]);

function runTop(invocation: CommandInvocation<TopOption>): CommandResult {
  const { world, session, clock, name, options, operands, args, stdout, stderr } = invocation;
  const fail = (message: string): CommandResult => {
    stderr(`${name}: ${message}\n`);
    return { exitStatus: FAILURE };
  };
  const argument = (id: TopOption) => options.findLast((option) => option.id === id)?.argument;
  const has = (id: TopOption) => options.some((option) => option.id === id);
  if (operands.length > 0) {
    return fail(`unknown option '${operands[0] ?? ""}'`);
  }
  const iterations = argument("iterations");
  if (iterations !== undefined && !/^[1-9]\d*$/u.test(iterations)) {
    return fail(`bad iterations argument '${iterations}'`);
  }
  if (!has("batch")) {
    return ENDLESS;
  }
  if (iterations === undefined) {
    // It would go on until Ctrl+C.
    return ENDLESS;
  }
  if (iterations !== "1") {
    return notSimulated(`-n ${iterations}`);
  }

  const host = hostOf(world, session);
  const now = clock.now();
  const system = systemOf(host, now);
  const { processes } = withForegroundProcess(system, now, session.credentials.uid, {
    ...{ name: "top", command: [name, ...args].join(" "), resident: 5_760 },
  });

  const user = argument("filter-only-euser");
  const uid = user === undefined ? undefined : (findUser(host, user)?.uid ?? Number(user));
  if (Number.isNaN(uid)) {
    return fail("Invalid user");
  }
  const pids = options
    .filter((option) => option.id === "pid")
    .flatMap((option) => (option.argument ?? "").split(","));
  const badPid = pids.find((pid) => !/^\d+$/u.test(pid));
  if (badPid !== undefined) {
    return fail(`bad pid '${badPid}'`);
  }
  const sortField = argument("sort-override") ?? "%CPU";
  const ascending = sortField.startsWith("-");
  const key = SORT_KEYS.get(sortField.replace(/^[+-]/u, "").toUpperCase());
  if (key === undefined) {
    return fail(`unrecognized field name '${sortField}'`);
  }

  const shown = processes
    .filter((process) => uid === undefined || process.uid === uid)
    .filter((process) => pids.length === 0 || pids.includes(String(process.pid)))
    .toSorted((a, b) => {
      const [first, second] = [key(a, now), key(b, now)];
      const order = first < second ? 1 : first > second ? -1 : 0;
      return (ascending ? -order : order) || a.pid - b.pid;
    });
  const inState = (states: string) =>
    String(processes.filter((process) => states.includes(process.state)).length).padStart(3);
  const { memory } = system;
  const mebibytes = (kibibytes: number) => (kibibytes / 1024).toFixed(1).padStart(8);
  const lines = [
    `${name} -${uptimeLine(system, now)}`,
    `Tasks: ${String(processes.length).padStart(3)} total, ${inState("R")} running, ` +
      `${inState("SDI")} sleeping, ${inState("T")} stopped, ${inState("Z")} zombie`,
    "%Cpu(s):  1.2 us,  0.6 sy,  0.0 ni, 98.1 id,  0.1 wa,  0.0 hi,  0.0 si,  0.0 st ",
    `MiB Mem : ${mebibytes(memory.total)} total, ${mebibytes(memory.free)} free, ` +
      `${mebibytes(memory.total - memory.available)} used, ` +
      `${mebibytes(memory.buffers + memory.cached)} buff/cache     `,
    `MiB Swap: ${mebibytes(memory.swapTotal)} total, ` +
      `${mebibytes(memory.swapTotal - memory.swapUsed)} free, ` +
      `${mebibytes(memory.swapUsed)} used. ${mebibytes(memory.available)} avail Mem `,
    "",
    "    PID USER      PR  NI    VIRT    RES    SHR S  %CPU  %MEM     TIME+ COMMAND",
    ...shown.map((process) => {
      const owner = userNameOf(host, process.uid);
      const cells = [
        String(process.pid).padStart(7),
        (owner.length > 8 ? `${owner.slice(0, 7)}+` : owner).padEnd(8),
        String(20 + process.nice).padStart(3),
        String(process.nice).padStart(3),
        String(process.virtual).padStart(7),
        String(process.resident).padStart(6),
        // The model has no shared memory per process: about 70 % is typical for small programs.
        String(Math.floor(process.resident * 0.18) * 4).padStart(6),
        process.state,
        cpuPercent(process, now).toFixed(1).padStart(5),
        memoryPercent(process, system).toFixed(1).padStart(5),
        cpuTimeText(process.cpuTime).padStart(9),
        has("cmdline-toggle") ? commandLine(process) : process.name,
      ];
      return cells.join(" ");
    }),
  ];
  const limit = invocation.terminal?.columns;
  stdout(lines.map((line) => `${limit === undefined ? line : line.slice(0, limit)}\n`).join(""));
  return { exitStatus: 0 };
}

/** `TIME+`: minutes, seconds and hundredths. */
function cpuTimeText(milliseconds: number): string {
  const hundredths = Math.floor(milliseconds / 10);
  const seconds = Math.floor(hundredths / 100);
  return `${String(Math.floor(seconds / 60))}:${digits(seconds % 60)}.${digits(hundredths % 100)}`;
}
