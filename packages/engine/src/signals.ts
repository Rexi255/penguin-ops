// The signals of Linux on x86-64: their numbers, names and default actions. `kill`, `pkill` and
// systemd name them alike, with or without the prefix `SIG`.

/** The names without `SIG`; the index is the number minus 1. */
const NAMES = [
  ...["HUP", "INT", "QUIT", "ILL", "TRAP", "ABRT", "BUS", "FPE", "KILL", "USR1", "SEGV"],
  ...["USR2", "PIPE", "ALRM", "TERM", "STKFLT", "CHLD", "CONT", "STOP", "TSTP", "TTIN"],
  ...["TTOU", "URG", "XCPU", "XFSZ", "VTALRM", "PROF", "WINCH", "IO", "PWR", "SYS"],
];

/** The first and last real-time signal; glibc keeps 32 and 33 for itself. */
const FIRST_REAL_TIME = 34;
const LAST_REAL_TIME = 64;
const MIDDLE_REAL_TIME = 49;

/** Other names of the same signals. */
const ALIASES: ReadonlyMap<string, string> = new Map([
  ["IOT", "ABRT"],
  ["CLD", "CHLD"],
  ["POLL", "IO"],
]);

/** The numbers of all signals from 1 to 64, without 32 and 33. */
export const SIGNAL_NUMBERS: readonly number[] = [
  ...NAMES.map((_, index) => index + 1),
  ...Array.from(
    { length: LAST_REAL_TIME - FIRST_REAL_TIME + 1 },
    (_, index) => FIRST_REAL_TIME + index,
  ),
];

/** The name of the signal `number` without `SIG`, such as `KILL` or `RTMIN+3`. */
export function signalName(number: number): string | undefined {
  if (number >= FIRST_REAL_TIME && number <= LAST_REAL_TIME) {
    if (number <= MIDDLE_REAL_TIME) {
      const offset = number - FIRST_REAL_TIME;
      return offset === 0 ? "RTMIN" : `RTMIN+${String(offset)}`;
    }
    const offset = LAST_REAL_TIME - number;
    return offset === 0 ? "RTMAX" : `RTMAX-${String(offset)}`;
  }
  return NAMES[number - 1];
}

/** The number of the signal called `text` (`KILL`, `SIGKILL`, `kill`), or undefined. */
export function signalNumber(text: string): number | undefined {
  const upper = text.toUpperCase();
  const name = upper.startsWith("SIG") ? upper.slice(3) : upper;
  const known = ALIASES.get(name) ?? name;
  return SIGNAL_NUMBERS.find((number) => signalName(number) === known);
}

/** What a signal does to a process that does not handle it. */
export type SignalAction = "ignore" | "continue" | "stop" | "terminate";

export function defaultAction(name: string): SignalAction {
  switch (name) {
    case "CHLD":
    case "URG":
    case "WINCH":
      return "ignore";
    case "CONT":
      return "continue";
    case "STOP":
    case "TSTP":
    case "TTIN":
    case "TTOU":
      return "stop";
    default:
      return "terminate";
  }
}
