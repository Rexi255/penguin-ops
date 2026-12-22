// `systemctl` from systemd 257: shows and changes the units of the running system. Only root may
// change them; everybody else would have to enter a password for polkit, which the game does not
// simulate, so the change is refused as without a password agent. The output has no pager.
//
// Not simulated: `show`, `edit`, `mask`, `isolate`, the lists of timers, sockets, jobs and
// dependencies, user units (`--user`), and switching the computer off.

import type { CommandInvocation } from "../command-registry";
import { utcCalendarTime } from "../calendar";
import { hostOf } from "../fs-tree";
import {
  findProcess,
  findUnit,
  type HostSystem,
  type Process,
  systemOf,
  type Unit,
  withSystem,
} from "../host-system";
import {
  addEntries,
  replaceUnit,
  startUnit,
  stopUnit,
  unitCarriesSession,
} from "../host-system-changes";
import type { CommandResult } from "../interpreter";
import type { OptionSpec } from "../options";
import { canReadSystemJournal, journalLine, matchesUnit, unitName } from "./journalctl";
import { commandLine, weekdayName } from "./ps-columns";
import {
  defineUsageCommand,
  digits,
  flag,
  notSimulated,
  plainTable,
  withValue,
} from "./system-options";

const FAILURE = 1;
/** The exit statuses of LSB init scripts that `systemctl` uses. */
const NOT_RUNNING = 3;
const NO_SUCH_UNIT = 4;
const NOT_LOADED = 5;

type SystemctlOption =
  | ("now" | "type" | "state" | "failed" | "all" | "quiet" | "no-pager" | "no-legend" | "full")
  | ("lines" | "plain" | "unsimulated");

const OPTIONS: readonly OptionSpec<SystemctlOption>[] = [
  withValue("type", "t"),
  withValue("state", undefined),
  flag("failed", undefined),
  flag("all", "a"),
  flag("quiet", "q"),
  flag("no-pager", undefined),
  flag("no-legend", undefined),
  flag("full", "l"),
  flag("now", undefined),
  flag("plain", undefined),
  withValue("lines", "n"),
  flag("unsimulated", "f", "force"),
  flag("unsimulated", "r", "recursive"),
  flag("unsimulated", "i", ""),
  flag("unsimulated", "T", "show-transaction"),
  flag("unsimulated", "h", "help"),
  withValue("unsimulated", "p", "property"),
  withValue("unsimulated", "P", ""),
  withValue("unsimulated", "s", "signal"),
  withValue("unsimulated", "o", "output"),
  withValue("unsimulated", "H", "host"),
  withValue("unsimulated", "M", "machine"),
  withValue("unsimulated", "C", "capsule"),
  ...[
    ...["user", "system", "global", "runtime", "no-block", "wait", "no-reload", "no-wall", "value"],
    ...["no-ask-password", "reverse", "after", "before", "with-dependencies", "show-types"],
    ...["version", "dry-run", "marked", "read-only", "mkdir", "stdin", "no-warn"],
  ].map((long) => flag("unsimulated" as const, undefined, long)),
  ...[
    ...["job-mode", "check-inhibitors", "kill-whom", "kill-value", "what", "root", "image"],
    ...["preset-mode", "message", "firmware-setup", "boot-loader-menu", "boot-loader-entry"],
    ...["reboot-argument", "legend", "timestamp", "when", "drop-in"],
  ].map((long) => withValue("unsimulated" as const, undefined, long)),
];

/** The verbs of systemctl that the game does not simulate. */
const OTHER_VERBS: ReadonlySet<string> = new Set([
  ...["list-automounts", "list-paths", "list-sockets", "list-timers", "list-jobs", "cancel"],
  ...["list-machines", "clean", "freeze", "thaw", "set-property", "bind", "mount-image", "kill"],
  ...["service-log-level", "service-log-target", "whoami", "show", "help", "reset-failed"],
  ...["list-dependencies", "reenable", "preset", "preset-all", "mask", "unmask", "link"],
  ...["revert", "add-wants", "add-requires", "edit", "set-default", "daemon-reexec"],
  ...["log-level", "log-target", "service-watchdogs", "show-environment", "set-environment"],
  ...["unset-environment", "import-environment", "is-system-running", "default", "rescue"],
  ...["emergency", "halt", "poweroff", "reboot", "kexec", "soft-reboot", "exit", "switch-root"],
  ...["sleep", "suspend", "hibernate", "hybrid-sleep", "suspend-then-hibernate", "isolate"],
  ...["force-reload", "condrestart", "try-reload-or-restart", "reload-or-try-restart"],
]);

export const systemctl = defineUsageCommand<SystemctlOption>({
  name: "systemctl",
  options: OPTIONS,
  simulated: [
    ...(["now", "type", "state", "failed", "all", "quiet", "no-pager", "no-legend"] as const),
    ...(["full", "lines", "plain"] as const),
  ],
  usageErrorStatus: FAILURE,
  usage: () => "",
  run: (invocation) => new Systemctl(invocation).run(),
});

/** A change of the state of units. */
type Job = "start" | "stop" | "restart" | "reload" | "try-restart" | "reload-or-restart";

/** One run of `systemctl` with one verb. */
class Systemctl {
  private readonly now: number;
  private readonly isRoot: boolean;
  private readonly before: HostSystem;
  private system: HostSystem;
  private exitStatus = 0;

  constructor(private readonly invocation: CommandInvocation<SystemctlOption>) {
    const { world, session, clock } = invocation;
    this.now = clock.now();
    this.isRoot = session.credentials.uid === 0;
    this.before = systemOf(hostOf(world, session), this.now);
    this.system = this.before;
  }

  run(): CommandResult {
    const [verb = "list-units", ...names] = this.invocation.operands;
    switch (verb) {
      case "list-units":
        this.listUnits(names);
        break;
      case "list-unit-files":
        this.listUnitFiles(names);
        break;
      case "start":
      case "stop":
      case "restart":
      case "reload":
      case "try-restart":
      case "reload-or-restart":
        return this.forUnits(names, (name) => this.runJob(verb, name));
      case "status":
        return names.length === 0 || names.some((name) => /^\d+$/u.test(name))
          ? notSimulated(names.length === 0 ? "status" : `status ${names.join(" ")}`)
          : this.forUnits(names, (name, index) => {
              this.showStatus(name, index);
              return undefined;
            });
      case "enable":
      case "disable":
        return this.forUnits(names, (name) => this.changeFile(verb, name));
      case "cat":
        return this.forUnits(names, (name, index) => {
          this.showFile(name, index);
          return undefined;
        });
      case "is-active":
      case "is-failed":
      case "is-enabled":
        return this.forUnits(names, undefined, () => {
          this.check(verb, names);
        });
      case "get-default":
        this.write("graphical.target\n");
        break;
      case "daemon-reload":
        if (!this.isRoot) {
          this.fail("Failed to reload daemon: Interactive authentication required.");
        }
        break;
      default:
        if (OTHER_VERBS.has(verb)) {
          return notSimulated(verb);
        }
        this.fail(`Unknown command verb '${verb}'.`);
    }
    return this.finish();
  }

  /** Runs `each` for every unit named, or `all` once; without names systemctl gives an error. */
  private forUnits(
    names: readonly string[],
    each: ((name: string, index: number) => CommandResult | undefined) | undefined,
    all?: () => void,
  ): CommandResult {
    if (names.length === 0) {
      this.fail("Too few arguments.");
      return this.finish();
    }
    all?.();
    for (const [index, name] of names.entries()) {
      const stopped = each?.(unitName(name), index);
      if (stopped !== undefined) {
        return stopped;
      }
    }
    return this.finish();
  }

  private finish(): CommandResult {
    const { world, session } = this.invocation;
    return this.system === this.before
      ? { exitStatus: this.exitStatus }
      : { exitStatus: this.exitStatus, world: withSystem(world, session, this.system) };
  }

  private has(id: SystemctlOption): boolean {
    return this.invocation.options.some((option) => option.id === id);
  }

  private values(id: SystemctlOption): readonly string[] {
    return this.invocation.options
      .filter((option) => option.id === id)
      .flatMap((option) => (option.argument ?? "").split(","));
  }

  private write(text: string): void {
    this.invocation.stdout(text);
  }

  private fail(message: string, exitStatus = FAILURE): void {
    this.invocation.stderr(`${message}\n`);
    this.exitStatus = exitStatus;
  }

  // Changing the state of units.

  private runJob(job: Job, name: string): CommandResult | undefined {
    const unit = findUnit(this.system, name);
    const refuse = (reason: string, exitStatus = FAILURE) => {
      this.fail(`Failed to ${job} ${name}: ${reason}`, exitStatus);
    };
    if (unit === undefined) {
      refuse(`Unit ${name} not ${job === "stop" ? "loaded" : "found"}.`, NOT_LOADED);
      return undefined;
    }
    if (!this.isRoot) {
      refuse(
        `Interactive authentication required.\nSee system logs and 'systemctl status ${name}' for details.`,
      );
      return undefined;
    }
    if (unit.load === "masked" && job !== "stop") {
      refuse(`Unit ${name} is masked.`);
      return undefined;
    }
    if (unit.path === "") {
      refuse(
        `Operation refused, unit ${name} may be requested by dependency only (it is configured to refuse manual start/stop).`,
        NO_SUCH_UNIT,
      );
      return undefined;
    }
    const active = unit.active === "active";
    const reloads = job === "reload" || (job === "reload-or-restart" && unit.reloadable && active);
    if (reloads) {
      this.reload(unit, refuse);
      return undefined;
    }
    const stops = active && job !== "start";
    if (stops && unitCarriesSession(this.system, name)) {
      return {
        stop: { key: "option-not-simulated", option: `${job} ${name}` },
        world: withSystem(this.invocation.world, this.invocation.session, this.system),
      };
    }
    if (stops) {
      if (job === "stop") {
        this.warnAboutTrigger(unit);
      }
      this.system = stopUnit(this.system, name, this.now);
    }
    if (job === "stop" || (job === "try-restart" && !active)) {
      return undefined;
    }
    const started = startUnit(this.system, name, this.now);
    this.system = started.system;
    if (!started.ok) {
      this.fail(
        `Job for ${name} failed because the control process exited with error code.\n` +
          `See "systemctl status ${name}" and "journalctl -xeu ${name}" for details.`,
      );
    }
    return undefined;
  }

  private reload(unit: Unit, refuse: (reason: string) => void): void {
    const { name } = unit;
    if (!unit.reloadable) {
      refuse(
        `Job type reload is not applicable for unit ${name}.\nSee system logs and 'systemctl status ${name}' for details.`,
      );
      return;
    }
    if (unit.active !== "active") {
      this.fail(`${name} is not active, cannot reload.`);
      return;
    }
    const title = `${name} - ${unit.description}`;
    const entry = { time: this.now, identifier: "systemd", pid: 1, priority: 6, unit: name };
    this.system = addEntries(this.system, [
      { ...entry, message: `Reloading ${title}...` },
      { ...entry, message: `Reloaded ${title}.` },
    ]);
  }

  /** A socket that is still open would start its service again. */
  private warnAboutTrigger(unit: Unit): void {
    const socket = findUnit(this.system, unit.name.replace(/\.service$/u, ".socket"));
    if (socket !== undefined && socket.name !== unit.name && socket.active === "active") {
      this.invocation.stderr(
        `Stopping '${unit.name}', but its triggering units are still active:\n${socket.name}\n`,
      );
    }
  }

  /** `enable` and `disable`: links in the `.wants` directory of the unit's target. */
  private changeFile(verb: "enable" | "disable", name: string): CommandResult | undefined {
    const unit = findUnit(this.system, name);
    if (unit === undefined || unit.path === "") {
      this.fail(`Failed to ${verb} unit: Unit ${name} does not exist`);
      return undefined;
    }
    if (!this.isRoot) {
      this.fail(`Failed to ${verb} unit: Interactive authentication required.`);
      return undefined;
    }
    if (unit.wantedBy === undefined) {
      this.invocation.stderr(NO_INSTALL_SECTION);
      return this.has("now") ? this.runJob(verb === "enable" ? "start" : "stop", name) : undefined;
    }
    const link = `/etc/systemd/system/${unit.wantedBy}.wants/${name}`;
    const lines: string[] = [];
    if (unit.sysvScript) {
      const script = "/usr/lib/systemd/systemd-sysv-install";
      lines.push(
        `Synchronizing state of ${name} with SysV service script with ${script}.`,
        `Executing: ${script} ${verb} ${name.replace(/\.service$/u, "")}`,
      );
    }
    if (verb === "enable" && unit.enabled === "disabled") {
      lines.push(`Created symlink '${link}' → '${unit.path}'.`);
    } else if (verb === "disable" && unit.enabled === "enabled") {
      lines.push(`Removed '${link}'.`);
    }
    if (lines.length > 0 && !this.has("quiet")) {
      this.invocation.stderr(`${lines.join("\n")}\n`);
    }
    const enabled = verb === "enable" ? "enabled" : "disabled";
    this.system = replaceUnit(this.system, { ...unit, enabled });
    if (this.has("now")) {
      return this.runJob(verb === "enable" ? "start" : "stop", name);
    }
    if (verb === "disable" && unit.active === "active" && !this.has("quiet")) {
      this.warnAboutTriggeredBy(unit);
    }
    return undefined;
  }

  private warnAboutTriggeredBy(unit: Unit): void {
    const socket = findUnit(this.system, unit.name.replace(/\.service$/u, ".socket"));
    if (socket?.active === "active" && socket.name !== unit.name) {
      this.invocation.stderr(
        `Disabling '${unit.name}', but its triggering units are still active:\n${socket.name}\n`,
      );
    }
  }

  // Asking about units.

  private check(verb: "is-active" | "is-failed" | "is-enabled", names: readonly string[]): void {
    let matched = false;
    let known = false;
    for (const name of names) {
      const unit = findUnit(this.system, unitName(name));
      known ||= unit !== undefined;
      let state: string;
      switch (verb) {
        case "is-active":
          state = unit?.active ?? "inactive";
          matched ||= state === "active";
          break;
        case "is-failed":
          state = unit?.active ?? "inactive";
          matched ||= state === "failed";
          break;
        case "is-enabled":
          state = unit?.enabled ?? "not-found";
          matched ||= ["enabled", "static", "alias", "generated"].includes(state);
          break;
      }
      if (!this.has("quiet")) {
        this.write(`${state}\n`);
      }
    }
    const missing = known ? (verb === "is-active" ? NOT_RUNNING : FAILURE) : NO_SUCH_UNIT;
    this.exitStatus = matched ? 0 : missing;
  }

  private showFile(name: string, index: number): void {
    const unit = findUnit(this.system, name);
    if (unit === undefined || unit.path === "") {
      this.fail(`No files found for ${name}.`);
      return;
    }
    this.write(`${index === 0 ? "" : "\n"}# ${unit.path}\n${unit.file}`);
  }

  private showStatus(name: string, index: number): void {
    const unit = findUnit(this.system, name);
    if (unit === undefined) {
      this.fail(`Unit ${name} could not be found.`, NO_SUCH_UNIT);
      return;
    }
    const lines = statusLines(unit, this.system, this.now);
    const { world, session } = this.invocation;
    const host = hostOf(world, session);
    const count = Number(this.values("lines")[0] ?? "10");
    const readable = canReadSystemJournal(host, session);
    const entries =
      readable && count > 0
        ? this.system.journal
            .filter((entry) => entry.unit === name && (unit.since ?? 0) - 1000 <= entry.time)
            .slice(-count)
        : [];
    const log = entries.map((entry) => journalLine(entry, host.name)).join("");
    this.write(`${index === 0 ? "" : "\n"}${lines.join("\n")}\n${log === "" ? "" : `\n${log}`}`);
    if (!readable && count > 0) {
      this.write("\n");
      this.invocation.stderr(
        "Warning: some journal files were not opened due to insufficient permissions.\n",
      );
    }
    if (unit.active !== "active") {
      this.exitStatus = NOT_RUNNING;
    }
  }

  // Lists.

  private listUnits(patterns: readonly string[]): void {
    const types = this.values("type");
    const states = [...this.values("state"), ...(this.has("failed") ? ["failed"] : [])];
    const units = this.system.units.filter(
      (unit) =>
        hasType(unit, types) &&
        matchesAny(unit, patterns) &&
        (states.length > 0
          ? [unit.active, unit.sub, unit.load].some((state) => states.includes(state))
          : this.has("all") || unit.active !== "inactive"),
    );
    const mark = !this.has("plain");
    const rows = units.map((unit) => [
      (mark ? (unit.active === "failed" ? "● " : "  ") : "") + unit.name,
      ...[unit.load, unit.active, unit.sub, unit.description],
    ]);
    const legend = !this.has("no-legend") && !this.has("quiet");
    const header = [`${mark ? "  " : ""}UNIT`, "LOAD", "ACTIVE", "SUB", "DESCRIPTION"];
    this.write(plainTable(legend ? [header, ...rows] : rows));
    if (!legend) {
      return;
    }
    const files = "To show all installed unit files use 'systemctl list-unit-files'.";
    const meaning =
      units.length === 0
        ? ""
        : "Legend: LOAD   → Reflects whether the unit definition was properly loaded.\n" +
          "        ACTIVE → The high-level unit activation state, i.e. generalization of SUB.\n" +
          "        SUB    → The low-level unit activation state, values depend on unit type.\n\n";
    const count = `${String(units.length)} loaded units listed.`;
    const hint =
      states.length > 0
        ? ""
        : this.has("all")
          ? `\n${files}`
          : ` Pass --all to see loaded but inactive units, too.\n${files}`;
    this.write(`\n${meaning}${count}${hint}\n`);
  }

  private listUnitFiles(patterns: readonly string[]): void {
    const types = this.values("type");
    const states = this.values("state");
    const files = new Map<string, Unit>();
    for (const unit of this.system.units) {
      const file = unit.path.slice(unit.path.lastIndexOf("/") + 1);
      if (
        file !== "" &&
        hasType(unit, types) &&
        matchesAny({ ...unit, name: file }, patterns) &&
        (states.length === 0 || states.includes(unit.enabled))
      ) {
        files.set(file, unit);
      }
    }
    const rows = [...files].map(([file, unit]) => [
      file,
      unit.enabled,
      unit.enabled === "static" || unit.enabled === "generated" ? "-" : unit.preset,
    ]);
    if (this.has("no-legend") || this.has("quiet")) {
      this.write(plainTable(rows));
      return;
    }
    this.write(plainTable([["UNIT FILE", "STATE", "PRESET"], ...rows]));
    this.write(`\n${String(rows.length)} unit files listed.\n`);
  }
}

const NO_INSTALL_SECTION = `The unit files have no installation config (WantedBy=, RequiredBy=, UpheldBy=,
Also=, or Alias= settings in the [Install] section, and DefaultInstance= for
template units). This means they are not meant to be enabled or disabled using systemctl.
 
Possible reasons for having these kinds of units are:
• A unit may be statically enabled by being symlinked from another unit's
  .wants/, .requires/, or .upholds/ directory.
• A unit's purpose may be to act as a helper for some other unit which has
  a requirement dependency on it.
• A unit may be started when needed via activation (socket, path, timer,
  D-Bus, udev, scripted systemctl call, ...).
• In case of template units, the unit is meant to be enabled with some
  instance name specified.
`;

function hasType(unit: Unit, types: readonly string[]): boolean {
  const type = unit.name.slice(unit.name.lastIndexOf(".") + 1);
  return types.length === 0 || types.includes(type) || types.includes(unit.load);
}

function matchesAny(unit: Unit, patterns: readonly string[]): boolean {
  return (
    patterns.length === 0 || patterns.some((pattern) => matchesUnit(unit.name, unitName(pattern)))
  );
}

/** The lines of `systemctl status` before the journal. */
function statusLines(unit: Unit, system: HostSystem, now: number): readonly string[] {
  const line = (label: string, text: string) => `${label.padStart(11)}: ${text}`;
  const glyph = unit.active === "active" ? "●" : unit.active === "failed" ? "×" : "○";
  const lines = [`${glyph} ${unit.name} - ${unit.description}`];
  const preset =
    unit.enabled === "static" || unit.enabled === "generated" ? "" : `; preset: ${unit.preset}`;
  const file = unit.path === "" ? "" : ` (${unit.path}; ${unit.enabled}${preset})`;
  lines.push(line("Loaded", `${unit.load}${file}`));

  const { since } = unit;
  const detail =
    unit.active === "failed" && unit.result !== undefined ? `Result: ${unit.result}` : unit.sub;
  const when = since === undefined ? "" : ` since ${timestamp(since)}; ${ago(now - since)}`;
  lines.push(line("Active", `${unit.active} (${detail})${when}`));
  if (unit.lastExit !== undefined && unit.mainPid === undefined) {
    lines.push(line("Duration", timeSpan(unit.lastExit.duration, 3)));
  }
  if (since !== undefined && unit.path !== "") {
    lines.push(line("Invocation", invocationId(unit.name, since)));
  }
  for (const [index, page] of unit.documentation.entries()) {
    lines.push(index === 0 ? line("Docs", page) : `${" ".repeat(13)}${page}`);
  }

  const main = unit.mainPid === undefined ? undefined : findProcess(system, unit.mainPid);
  if (main === undefined && unit.lastExit !== undefined) {
    const { pid, text } = unit.lastExit;
    const start = /^ExecStart=(.*)$/mu.exec(unit.file)?.[1];
    if (start !== undefined) {
      lines.push(line("Process", `${String(pid)} ExecStart=${start} (${text})`));
    }
    lines.push(line("Main PID", `${String(pid)} (${text})`));
  }
  if (main !== undefined) {
    lines.push(line("Main PID", `${String(main.pid)} (${main.name})`));
  }
  const members = system.processes.filter((process) => process.unit === unit.name);
  if (members.length > 0) {
    lines.push(...resourceLines(unit, members, line));
  }
  return lines;
}

/** The tasks, memory, CPU time and control group of a unit with processes. */
function resourceLines(
  unit: Unit,
  members: readonly Process[],
  line: (label: string, text: string) => string,
): readonly string[] {
  const sum = (key: "threads" | "resident" | "cpuTime") =>
    members.reduce((total, process) => total + process[key], 0);
  const memory = sum("resident") / 1024;
  const slice =
    unit.name === "init.scope"
      ? ""
      : /^(?:user@|session-)/u.test(unit.name)
        ? `/user.slice/user-${String(members.at(-1)?.uid ?? 0)}.slice`
        : "/system.slice";
  const width = Math.max(...members.map((process) => String(process.pid).length));
  return [
    line("Tasks", `${String(sum("threads"))} (limit: 9278)`),
    line("Memory", `${memory.toFixed(1)}M (peak: ${(memory * 1.25).toFixed(1)}M)`),
    line("CPU", timeSpan(sum("cpuTime"), 3)),
    line("CGroup", `${slice}/${unit.name}`),
    ...members.map((process, index) => {
      const branch = index === members.length - 1 ? "└─" : "├─";
      const command = commandLine(process);
      // Command lines with characters such as `:` and `[` are quoted, like `sshd: ... [listener]`.
      const shown = /^\S+: /u.test(command) ? `"${command}"` : command;
      return `${" ".repeat(13)}${branch}${String(process.pid).padStart(width)} ${shown}`;
    }),
  ];
}

/** `Mon 2026-01-05 07:52:14 UTC`. */
function timestamp(time: number): string {
  const { year, month, day, hour, minute, second } = utcCalendarTime(time);
  const date = `${String(year)}-${digits(month)}-${digits(day)}`;
  return `${weekdayName(time)} ${date} ${digits(hour)}:${digits(minute)}:${digits(second)} UTC`;
}

/** systemd's `format_timestamp_relative`: `38min ago`, `1h 2min ago`, `2 days ago`. */
export function ago(milliseconds: number): string {
  const seconds = Math.floor(milliseconds / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  if (days >= 7) {
    const weeks = Math.floor(days / 7);
    const rest = days % 7;
    const weekText = `${String(weeks)} week${weeks === 1 ? "" : "s"}`;
    return `${weekText} ${String(rest)} day${rest === 1 ? "" : "s"} ago`;
  }
  if (days >= 2) {
    return `${String(days)} days ago`;
  }
  if (days === 1) {
    return `1 day ${String(hours - 24)}h ago`;
  }
  if (minutes >= 60) {
    return `${String(hours)}h ${String(minutes % 60)}min ago`;
  }
  if (minutes >= 5) {
    return `${String(minutes)}min ago`;
  }
  if (minutes >= 1) {
    return `${String(minutes)}min ${String(seconds % 60)}s ago`;
  }
  if (seconds >= 1) {
    return `${String(seconds)}s ago`;
  }
  return milliseconds > 0 ? `${String(milliseconds)}ms ago` : "now";
}

/** systemd's `format_timespan`: `38min 45.160s`, `20ms`. */
function timeSpan(milliseconds: number, decimals: number): string {
  if (milliseconds < 1000) {
    return milliseconds === 0 ? "0" : `${String(milliseconds)}ms`;
  }
  const seconds = Math.floor(milliseconds / 1000);
  const parts = [
    [Math.floor(seconds / 86_400), "d"],
    [Math.floor(seconds / 3600) % 24, "h"],
    [Math.floor(seconds / 60) % 60, "min"],
  ] as const;
  const large = parts.filter(([value]) => value > 0).map(([value, unit]) => String(value) + unit);
  const rest = ((milliseconds % 60_000) / 1000).toFixed(decimals);
  return [...large, `${rest}s`].join(" ");
}

/** A stable 128-bit ID for one run of a unit. */
function invocationId(name: string, since: number): string {
  let id = "";
  let hash = since % 0x7fffffff;
  for (let round = 0; round < 4; round++) {
    for (const character of name) {
      hash = (hash * 33 + (character.codePointAt(0) ?? 0) + round) % 0xffffffff;
    }
    id += hash.toString(16).padStart(8, "0");
  }
  return id;
}
