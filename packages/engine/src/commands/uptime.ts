// `uptime` and `w` from procps 4.0.4: how long the host has been running, how many users are
// logged in and how busy it was. `w` also lists the logins with what each user does.

import type { CommandInvocation } from "../command-registry";
import { utcCalendarTime } from "../calendar";
import { findProcess, type HostSystem, type Login, sessionSystem } from "../host-system";
import type { CommandResult } from "../interpreter";
import { commandLine, monthName, weekdayName } from "./ps-columns";
import { defineUsageCommand, digits, flag } from "./system-options";

const FAILURE = 1;
const DAY = 86_400;

/** The first line of `uptime`, `w` and `top`. */
export function uptimeLine(system: HostSystem, now: number): string {
  const { hour, minute, second } = utcCalendarTime(now);
  const total = Math.floor((now - system.bootTime) / 1000);
  const days = Math.floor(total / DAY);
  const hours = Math.floor(total / 3600) % 24;
  const minutes = Math.floor(total / 60) % 60;
  const dayText = days === 0 ? "" : `${String(days)} ${days === 1 ? "day" : "days"}, `;
  const time =
    hours === 0 ? `${String(minutes)} min, ` : `${String(hours).padStart(2)}:${digits(minutes)}, `;
  const users = system.logins.length;
  const load = system.loadAverage.map((value) => value.toFixed(2)).join(", ");
  return (
    ` ${digits(hour)}:${digits(minute)}:${digits(second)} up ${dayText}${time}` +
    `${String(users).padStart(2)} ${users === 1 ? "user" : "users"},  load average: ${load}`
  );
}

type UptimeOption = "pretty" | "help" | "raw" | "since" | "version" | "container";

const uptimeUsage = (name: string): string => `
Usage:
 ${name} [options]

Options:
 -p, --pretty   show uptime in pretty format
 -h, --help     display this help and exit
 -s, --since    system up since
 -V, --version  output version information and exit

For more details see uptime(1).
`;

export const uptime = defineUsageCommand<UptimeOption>({
  name: "uptime",
  options: [
    flag("container", "c"),
    flag("pretty", "p"),
    flag("help", "h"),
    flag("raw", "r"),
    flag("since", "s"),
    flag("version", "V"),
  ],
  simulated: ["pretty", "since"],
  usageErrorStatus: FAILURE,
  usage: uptimeUsage,
  run: ({ world, session, clock, name, options, operands, stdout, stderr }) => {
    if (operands.length > 0) {
      stderr(uptimeUsage(name));
      return { exitStatus: FAILURE };
    }
    const now = clock.now();
    const system = sessionSystem(world, session, now);
    const [option] = options;
    if (option?.id === "pretty") {
      stdout(`${prettyUptime(system, now)}\n`);
    } else if (option?.id === "since") {
      const boot = utcCalendarTime(system.bootTime);
      const date = `${String(boot.year)}-${digits(boot.month)}-${digits(boot.day)}`;
      stdout(`${date} ${digits(boot.hour)}:${digits(boot.minute)}:${digits(boot.second)}\n`);
    } else {
      stdout(`${uptimeLine(system, now)}\n`);
    }
    return { exitStatus: 0 };
  },
});

/** `up 1 week, 2 days, 3 hours, 5 minutes`. */
function prettyUptime(system: HostSystem, now: number): string {
  const total = Math.floor((now - system.bootTime) / 1000);
  const days = Math.floor(total / DAY);
  const units: readonly (readonly [number, string])[] = [
    [Math.floor(days / 7), "week"],
    [days % 7, "day"],
    [Math.floor(total / 3600) % 24, "hour"],
    [Math.floor(total / 60) % 60, "minute"],
  ];
  const parts = units
    .filter(([value, unit]) => value > 0 || (unit === "minute" && total < 60))
    .map(([value, unit]) => `${String(value)} ${unit}${value === 1 ? "" : "s"}`);
  return `up ${parts.join(", ")}`;
}

type WOption =
  | ("container" | "no-header" | "no-current" | "short" | "from" | "old-style" | "ip-addr")
  | ("pids" | "terminal" | "help" | "version");

const wUsage = (name: string): string => `
Usage:
 ${name} [options] [user]

Options:
 -c, --container     show container uptime
 -h, --no-header     do not print header
 -u, --no-current    ignore current process username
 -s, --short         short format
 -f, --from          show remote hostname field
 -o, --old-style     old style output
 -i, --ip-addr       display IP address instead of hostname (if possible)
 -p, --pids          show the PID(s) of processes in WHAT

     --help     display this help and exit
 -V, --version  output version information and exit

For more details see w(1).
`;

export const w = defineUsageCommand<WOption>({
  name: "w",
  options: [
    flag("container", "c"),
    flag("no-header", "h"),
    flag("no-current", "u"),
    flag("short", "s"),
    flag("from", "f"),
    flag("old-style", "o"),
    flag("ip-addr", "i"),
    flag("pids", "p"),
    flag("terminal", "t"),
    flag("help", undefined),
    flag("version", "V"),
  ],
  simulated: ["no-header", "no-current", "short", "from", "ip-addr"],
  usageErrorStatus: FAILURE,
  usage: wUsage,
  run: runW,
});

function runW(invocation: CommandInvocation<WOption>): CommandResult {
  const { world, session, clock, options, operands, stdout, terminal } = invocation;
  const now = clock.now();
  const system = sessionSystem(world, session, now);
  const has = (id: WOption) => options.some((option) => option.id === id);
  const short = has("short");
  // `-f` switches the FROM column, which Debian shows by default.
  const from = !has("from");
  const [user] = operands;
  const limit = terminal?.columns ?? 512;
  const lines: string[] = [];
  if (!has("no-header")) {
    lines.push(uptimeLine(system, now));
    lines.push(
      "USER     TTY      " +
        (from ? "FROM             " : "") +
        (short ? "  IDLE WHAT" : " LOGIN@   IDLE   JCPU   PCPU  WHAT"),
    );
  }
  for (const login of system.logins) {
    if (user !== undefined && login.user !== user) {
      continue;
    }
    const start = `${login.user.slice(0, 8).padEnd(9)}${login.tty.padEnd(9)}${
      from ? login.from.slice(0, 16).padEnd(17) : ""
    }`;
    lines.push(start + loginColumns(system, login, now, short));
  }
  stdout(lines.map((line) => `${line.slice(0, limit)}\n`).join(""));
  return { exitStatus: 0 };
}

function loginColumns(system: HostSystem, login: Login, now: number, short: boolean): string {
  const process = findProcess(system, login.pid);
  const what = process === undefined ? "-" : commandLine(process);
  const idle = interval(now - login.time);
  if (short) {
    return `${idle} ${what}`;
  }
  // JCPU is the time of every process on the login's terminal, PCPU that of the current one.
  const onTerminal = system.processes
    .filter((other) => other.tty === login.tty)
    .reduce((sum, other) => sum + other.cpuTime, 0);
  const jobs = interval(onTerminal);
  const current = interval(process?.cpuTime ?? 0);
  return `${loginTime(login.time, now)} ${idle} ${jobs} ${current} ${what}`;
}

/** `LOGIN@` in 7 columns: the time today, weekday and hour this week, else the date. */
function loginTime(time: number, now: number): string {
  const { year, month, day, hour, minute } = utcCalendarTime(time);
  const age = (now - time) / 1000;
  if (age <= 12 * 3600) {
    return ` ${digits(hour)}:${digits(minute)} `;
  }
  if (age <= 7 * DAY) {
    return ` ${weekdayName(time)}${digits(hour)} `;
  }
  return `${digits(day)}${monthName(month)}${digits(year % 100)}`;
}

/** A duration in 7 columns: `2days`, `3:24m`, `5:07` or `0.11s`. */
function interval(milliseconds: number): string {
  const total = Math.floor(milliseconds / 1000);
  const minutes = Math.floor(total / 60);
  if (total >= 2 * DAY) {
    return `${String(Math.floor(total / DAY)).padStart(2)}days`.padStart(6);
  }
  if (total >= 3600) {
    return `${String(Math.floor(total / 3600)).padStart(2)}:${digits(minutes % 60)}m`;
  }
  if (total > 60) {
    return `${String(minutes).padStart(3)}:${digits(total % 60)}`;
  }
  const hundredths = Math.floor((milliseconds % 1000) / 10);
  return `${String(total).padStart(2)}.${digits(hundredths)}s`;
}
