// The default system of a host (`systemOf`): a small Debian 13 workstation with an Xfce desktop,
// switched on in the morning, on which the user has opened one terminal. Everything follows from
// the host's name, its users and the game time, so the same host always shows the same values.

import { utcCalendarTime } from "./calendar";
import { defaultJournal } from "./host-system-default-journal";
import { DEFAULT_CPU, DEFAULT_DISKS, defaultMounts } from "./host-system-default-hardware";
import { defaultNetwork } from "./host-system-default-network";
import { defaultUnits, type RunningUnit, USER_DAEMONS } from "./host-system-default-units";
import type { HostSystem, Login, Process } from "./host-system";
import { type Uid, toUid } from "./ids";
import type { Host, User } from "./world";

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const DAY = 24 * 60 * MINUTE;

/** The computer is switched on at 07:52:11 every day. */
const BOOT_TIME_OF_DAY = ((7 * 60 + 52) * 60 + 11) * SECOND;

/** The desktop, the terminal and its shell are ready this long after the boot. */
const SHELL_AFTER_BOOT = 5 * MINUTE + 31 * SECOND;

/** UIDs of accounts for people on Debian (`FIRST_UID` and `LAST_UID` of adduser). */
const FIRST_REGULAR_UID = 1000;
const LAST_REGULAR_UID = 59_999;

export const KERNEL_RELEASE = "6.12.57+deb13-amd64";

/** The default system of `host` at the game time `now`. */
export function defaultSystem(host: Host, now: number): HostSystem {
  const bootTime = defaultBootTime(now);
  const user = desktopUser(host);
  const units = defaultUnits(bootTime, user, daemonUids(host));
  const running = units.filter((unit): unit is RunningUnit => unit.mainPid !== undefined);
  const desktop = user === undefined ? consoleSession(bootTime) : desktopSession(bootTime, user);
  const network = defaultNetwork(host.name);
  return {
    bootTime,
    kernelRelease: KERNEL_RELEASE,
    loadAverage: [0.08, 0.03, 0.01],
    cpu: DEFAULT_CPU,
    memory: {
      total: 7_949_312,
      free: 4_731_904,
      available: 6_204_416,
      shared: 41_216,
      buffers: 68_352,
      cached: 1_667_072,
      swapTotal: 8_290_300,
      swapUsed: 0,
    },
    disks: DEFAULT_DISKS,
    mounts: defaultMounts(user?.uid),
    processes: [
      ...kernelThreads(bootTime),
      ...running.map((unit) => serviceProcess(unit)),
      ...desktop.processes,
    ].sort((a, b) => a.pid - b.pid),
    shellPid: desktop.shellPid,
    logins: [desktop.login],
    units,
    journal: defaultJournal({ now, bootTime, units, user, network, release: KERNEL_RELEASE }),
    network,
  };
}

/** The last 07:52:11 that is long enough ago for the user to have logged in and to work. */
function defaultBootTime(now: number): number {
  const time = utcCalendarTime(now);
  const midnight =
    now - (now % SECOND) - ((time.hour * 60 + time.minute) * 60 + time.second) * SECOND;
  const today = midnight + BOOT_TIME_OF_DAY;
  return now >= today + SHELL_AFTER_BOOT ? today : today - DAY;
}

/** The person at the computer: the regular user with the lowest UID. */
function desktopUser(host: Host): User | undefined {
  return host.users
    .filter((user) => user.uid >= FIRST_REGULAR_UID && user.uid <= LAST_REGULAR_UID)
    .reduce<User | undefined>(
      (lowest, user) => (lowest === undefined || user.uid < lowest.uid ? user : lowest),
      undefined,
    );
}

/** The accounts of the daemons; a daemon whose account the host lacks runs as root. */
function daemonUids(host: Host): ReadonlyMap<string, Uid> {
  return new Map(
    USER_DAEMONS.map((name) => [
      name,
      host.users.find((user) => user.name === name)?.uid ?? toUid(0),
    ]),
  );
}

/** The main process of a service that the boot started. */
function serviceProcess(unit: RunningUnit): Process {
  const { program, mainPid } = unit;
  const isInit = mainPid === 1;
  return {
    pid: mainPid,
    ppid: isInit ? 0 : 1,
    uid: program.uid,
    group: mainPid,
    session: mainPid,
    ...(program.tty === undefined ? {} : { tty: program.tty }),
    state: "S",
    nice: 0,
    threads: program.threads,
    startTime: unit.since,
    cpuTime: program.cpuTime,
    virtual: program.virtual,
    resident: program.resident,
    name: program.name,
    command: program.command,
    unit: unit.name,
    ...(program.handles === undefined ? {} : { handles: program.handles }),
  };
}

/** PID, name, state and nice value of some of the kernel's threads. */
const KERNEL_THREADS: readonly (readonly [number, string, "S" | "I", number])[] = [
  [2, "kthreadd", "S", 0],
  [3, "pool_workqueue_release", "S", 0],
  [4, "kworker/R-rcu_gp", "I", -20],
  [5, "kworker/R-sync_wq", "I", -20],
  [6, "kworker/R-slub_flushwq", "I", -20],
  [7, "kworker/R-netns", "I", -20],
  [10, "kworker/0:0H-events_highpri", "I", -20],
  [12, "kworker/R-mm_percpu_wq", "I", -20],
  [16, "ksoftirqd/0", "S", 0],
  [17, "rcu_preempt", "I", 0],
  [20, "migration/0", "S", 0],
  [22, "cpuhp/0", "S", 0],
  [40, "kdevtmpfs", "S", 0],
  [43, "kauditd", "S", 0],
  [44, "khungtaskd", "S", 0],
  [46, "kcompactd0", "S", 0],
  [62, "kswapd0", "S", 0],
  [148, "scsi_eh_0", "S", 0],
  [206, "jbd2/sda2-8", "S", 0],
  [207, "kworker/R-ext4-rsv-conversion", "I", -20],
];

const KTHREADD = 2;

function kernelThreads(bootTime: number): readonly Process[] {
  return KERNEL_THREADS.map(([pid, name, state, nice]) => ({
    pid,
    ppid: pid === KTHREADD ? 0 : KTHREADD,
    uid: toUid(0),
    group: 0,
    session: 0,
    state,
    nice,
    threads: 1,
    startTime: bootTime,
    cpuTime: pid === 17 ? 310 : 0,
    virtual: 0,
    resident: 0,
    name,
    command: "",
  }));
}

/** What the person at the computer runs, and how the login shows up in `w`. */
interface UserSession {
  readonly processes: readonly Process[];
  readonly shellPid: number;
  readonly login: Login;
}

/** One program of the desktop: PID, parent, seconds after the boot, name, command and numbers. */
interface DesktopProgram {
  readonly pid: number;
  readonly ppid: number;
  readonly second: number;
  readonly name: string;
  readonly command: string;
  readonly threads: number;
  readonly cpuTime: number;
  readonly virtual: number;
  readonly resident: number;
  readonly unit: string;
  readonly session?: number;
  readonly tty?: string;
  readonly handles?: readonly string[];
  readonly root?: true;
}

/** The PID of lightdm's process for the login of the user, which starts the desktop. */
const LOGIN_PID = 1062;
const DESKTOP_PID = 1104;
const USER_MANAGER_PID = 1071;
const SHELL_PID = 1318;

/** The signals that end other programs but that an interactive bash ignores or handles. */
const SHELL_HANDLES = ["TERM", "QUIT", "TTIN", "TTOU", "TSTP", "INT", "ALRM", "WINCH"];

function desktopSession(bootTime: number, user: User): UserSession {
  const manager = `user@${String(user.uid)}.service`;
  const scope = "session-2.scope";
  const programs: readonly DesktopProgram[] = [
    {
      ...{ pid: 744, ppid: 731, second: 6, name: "Xorg", threads: 12, root: true, tty: "tty7" },
      command:
        "/usr/lib/xorg/Xorg :0 -seat seat0 -auth /var/run/lightdm/root/:0 -nolisten tcp vt7 -novtswitch",
      ...{ virtual: 408_212, resident: 104_448, cpuTime: 21_700, unit: "lightdm.service" },
    },
    {
      ...{ pid: LOGIN_PID, ppid: 731, second: 291, name: "lightdm", threads: 1, root: true },
      ...{ command: "lightdm --session-child 13 20", cpuTime: 40, unit: scope },
      ...{ virtual: 162_880, resident: 10_112, session: 731 },
    },
    {
      ...{ pid: DESKTOP_PID, ppid: LOGIN_PID, second: 292, name: "xfce4-session", threads: 4 },
      ...{ command: "xfce4-session", cpuTime: 520, unit: scope },
      ...{ virtual: 382_604, resident: 42_240 },
    },
    {
      ...{ pid: 1163, ppid: DESKTOP_PID, second: 293, name: "ssh-agent", threads: 1 },
      ...{ command: "/usr/bin/ssh-agent x-session-manager", cpuTime: 10, unit: scope },
      ...{ virtual: 9_216, resident: 2_508 },
    },
    {
      ...{ pid: 1187, ppid: DESKTOP_PID, second: 294, name: "xfwm4", threads: 10 },
      ...{ command: "xfwm4", cpuTime: 6_410, unit: scope, session: DESKTOP_PID },
      ...{ virtual: 723_616, resident: 98_816 },
    },
    {
      ...{ pid: 1211, ppid: DESKTOP_PID, second: 296, name: "xfce4-panel", threads: 4 },
      ...{ command: "xfce4-panel", cpuTime: 1_870, unit: scope, session: DESKTOP_PID },
      ...{ virtual: 405_964, resident: 46_592 },
    },
    {
      ...{ pid: 1220, ppid: DESKTOP_PID, second: 297, name: "xfdesktop", threads: 4 },
      ...{ command: "xfdesktop", cpuTime: 1_240, unit: scope, session: DESKTOP_PID },
      ...{ virtual: 428_380, resident: 57_600 },
    },
    {
      ...{ pid: 1246, ppid: DESKTOP_PID, second: 312, name: "firefox-esr", threads: 78 },
      ...{ command: "/usr/lib/firefox-esr/firefox-esr", cpuTime: 48_300, unit: scope },
      ...{ virtual: 3_143_808, resident: 412_672, session: DESKTOP_PID },
    },
    {
      ...{ pid: 1309, ppid: DESKTOP_PID, second: 330, name: "xfce4-terminal", threads: 4 },
      ...{ command: "/usr/bin/xfce4-terminal", cpuTime: 1_930, unit: scope },
      ...{ virtual: 481_532, resident: 51_328, session: DESKTOP_PID },
    },
    {
      ...{ pid: SHELL_PID, ppid: 1309, second: 331, name: "bash", threads: 1, tty: "pts/0" },
      ...{ command: "bash", cpuTime: 60, unit: scope, handles: SHELL_HANDLES },
      ...{ virtual: 8_340, resident: 5_248 },
    },
    {
      ...{ pid: 1073, ppid: USER_MANAGER_PID, second: 291, name: "(sd-pam)", threads: 1 },
      ...{ command: "(sd-pam)", cpuTime: 0, unit: manager, session: USER_MANAGER_PID },
      ...{ virtual: 22_196, resident: 3_512 },
    },
    {
      ...{ pid: 1082, ppid: USER_MANAGER_PID, second: 291, name: "dbus-daemon", threads: 1 },
      command:
        "/usr/bin/dbus-daemon --session --address=systemd: --nofork --nopidfile --systemd-activation --syslog-only",
      ...{ virtual: 8_516, resident: 5_376, cpuTime: 210, unit: manager },
    },
  ];
  return {
    processes: programs.map((program) => ({
      pid: program.pid,
      ppid: program.ppid,
      uid: program.root === true ? toUid(0) : user.uid,
      group: program.pid,
      session: program.session ?? program.pid,
      ...(program.tty === undefined ? {} : { tty: program.tty }),
      state: "S",
      nice: 0,
      threads: program.threads,
      startTime: bootTime + program.second * SECOND,
      cpuTime: program.cpuTime,
      virtual: program.virtual,
      resident: program.resident,
      name: program.name,
      command: program.command,
      unit: program.unit,
      ...(program.handles === undefined ? {} : { handles: program.handles }),
    })),
    shellPid: SHELL_PID,
    login: {
      user: user.name,
      tty: "tty7",
      from: ":0",
      time: bootTime + 291 * SECOND,
      pid: DESKTOP_PID,
    },
  };
}

/** On a host without regular users, root has logged in on the first virtual console. */
function consoleSession(bootTime: number): UserSession {
  const startTime = bootTime + SHELL_AFTER_BOOT;
  return {
    processes: [
      {
        pid: SHELL_PID,
        ppid: 1,
        uid: toUid(0),
        group: SHELL_PID,
        session: SHELL_PID,
        tty: "tty1",
        state: "S",
        nice: 0,
        threads: 1,
        startTime,
        cpuTime: 60,
        virtual: 8_340,
        resident: 5_248,
        name: "bash",
        command: "-bash",
        unit: "session-1.scope",
        handles: SHELL_HANDLES,
      },
    ],
    shellPid: SHELL_PID,
    login: { user: "root", tty: "tty1", from: "-", time: startTime, pid: SHELL_PID },
  };
}
