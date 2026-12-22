// The systemd units of the default system: the services a small Debian 13 desktop runs, some that
// are installed but do not run, and the targets, sockets, timers and mounts around them. The
// unit files are shortened to the lines that matter.

import type { ActiveState, ServiceProgram, Unit } from "./host-system";
import { type Uid, toUid } from "./ids";
import type { User } from "./world";

/** The system accounts the default services run as, if the host has them. */
export const USER_DAEMONS = ["messagebus", "polkitd", "systemd-timesync"];

/** A unit whose main process runs since the boot. */
export type RunningUnit = Unit & {
  readonly mainPid: number;
  readonly since: number;
  readonly program: ServiceProgram;
};

const DIRECTORY = "/usr/lib/systemd/system";

/** What every unit of the default system has unless its description says otherwise. */
const DEFAULTS = {
  load: "loaded",
  active: "active",
  enabled: "static",
  documentation: [],
  restart: "no",
  reloadable: false,
  sysvScript: false,
} as const;

/** A service with a main process, before the boot time and the accounts are known. */
interface ServiceSpec {
  readonly name: string;
  readonly description: string;
  readonly pid: number;
  /** Milliseconds from the boot to the start. */
  readonly start: number;
  readonly account?: string;
  readonly program: Omit<ServiceProgram, "uid">;
  readonly documentation?: readonly string[];
  readonly enabled?: Unit["enabled"];
  readonly wantedBy?: string;
  readonly notify?: true;
  readonly restart?: Unit["restart"];
  readonly reload?: string;
  readonly sysvScript?: true;
  /** `ExecStart=` if it differs from the command line. */
  readonly execStart?: string;
  /** More lines of the `[Service]` section. */
  readonly serviceLines?: readonly string[];
}

const SERVICES: readonly ServiceSpec[] = [
  {
    name: "systemd-journald.service",
    description: "Journal Service",
    ...{ pid: 238, start: 1_730, notify: true, restart: "always" },
    documentation: ["man:systemd-journald.service(8)", "man:journald.conf(5)"],
    program: {
      ...{ name: "systemd-journal", command: "/usr/lib/systemd/systemd-journald", threads: 1 },
      ...{ virtual: 42_352, resident: 16_640, cpuTime: 230, handles: ["USR1", "USR2"] },
    },
  },
  {
    name: "systemd-udevd.service",
    description: "Rule-based Manager for Device Events and Files",
    ...{ pid: 271, start: 1_910, notify: true, restart: "always" },
    documentation: ["man:systemd-udevd.service(8)", "man:udev(7)"],
    program: {
      ...{ name: "systemd-udevd", command: "/usr/lib/systemd/systemd-udevd", threads: 1 },
      ...{ virtual: 34_628, resident: 10_752, cpuTime: 340, handles: ["HUP"] },
    },
  },
  {
    name: "systemd-timesyncd.service",
    description: "Network Time Synchronization",
    ...{ pid: 598, start: 3_120, notify: true, restart: "always" },
    ...{ account: "systemd-timesync", enabled: "enabled", wantedBy: "sysinit.target" },
    documentation: ["man:systemd-timesyncd.service(8)"],
    program: {
      ...{ name: "systemd-timesyn", command: "/usr/lib/systemd/systemd-timesyncd", threads: 2 },
      ...{ virtual: 91_056, resident: 7_808, cpuTime: 90 },
    },
  },
  {
    name: "cron.service",
    description: "Regular background program processing daemon",
    ...{ pid: 661, start: 3_840, restart: "on-failure", sysvScript: true },
    ...{ enabled: "enabled", wantedBy: "multi-user.target" },
    documentation: ["man:cron(8)"],
    program: {
      ...{ name: "cron", command: "/usr/sbin/cron -f", threads: 1 },
      ...{ virtual: 6_696, resident: 2_944, cpuTime: 20, handles: ["HUP"] },
      startLog: ["(CRON) INFO (pidfile fd = 3)", "(CRON) INFO (Running @reboot jobs)"],
    },
    execStart: "/usr/sbin/cron -f $EXTRA_OPTS",
    serviceLines: ["EnvironmentFile=-/etc/default/cron", "IgnoreSIGPIPE=false", "KillMode=process"],
  },
  {
    name: "dbus.service",
    description: "D-Bus System Message Bus",
    ...{ pid: 662, start: 3_850, notify: true, account: "messagebus" },
    documentation: ["man:dbus-daemon(1)"],
    program: {
      name: "dbus-daemon",
      command:
        "/usr/bin/dbus-daemon --system --address=systemd: --nofork --nopidfile --systemd-activation --syslog-only",
      ...{ virtual: 9_364, resident: 5_376, cpuTime: 410, threads: 1, handles: ["HUP"] },
    },
    reload: "/usr/bin/busctl call org.freedesktop.DBus /org/freedesktop/DBus",
  },
  {
    name: "NetworkManager.service",
    description: "Network Manager",
    ...{ pid: 668, start: 3_900, notify: true, restart: "on-failure" },
    ...{ enabled: "enabled", wantedBy: "multi-user.target" },
    documentation: ["man:NetworkManager(8)"],
    program: {
      ...{ name: "NetworkManager", command: "/usr/sbin/NetworkManager --no-daemon", threads: 4 },
      ...{ virtual: 336_160, resident: 20_864, cpuTime: 480, handles: ["HUP", "USR1"] },
    },
    reload: "/usr/bin/busctl call org.freedesktop.NetworkManager",
  },
  {
    name: "polkit.service",
    description: "Authorization Manager",
    ...{ pid: 671, start: 3_930, notify: true, account: "polkitd" },
    documentation: ["man:polkit(8)"],
    program: {
      name: "polkitd",
      command: "/usr/lib/polkit-1/polkitd --no-debug --log-level=notice",
      ...{ virtual: 382_076, resident: 9_728, cpuTime: 130, threads: 4 },
    },
  },
  {
    name: "systemd-logind.service",
    description: "User Login Management",
    ...{ pid: 676, start: 3_960, notify: true, restart: "always" },
    documentation: ["man:sd-login(3)", "man:systemd-logind.service(8)", "man:logind.conf(5)"],
    program: {
      ...{ name: "systemd-logind", command: "/usr/lib/systemd/systemd-logind", threads: 1 },
      ...{ virtual: 18_752, resident: 9_088, cpuTime: 120 },
    },
  },
  {
    name: "lightdm.service",
    description: "Light Display Manager",
    ...{ pid: 731, start: 4_760, restart: "always", sysvScript: true, notify: true },
    ...{ enabled: "enabled", wantedBy: "graphical.target" },
    documentation: ["man:lightdm(1)"],
    program: {
      ...{ name: "lightdm", command: "/usr/sbin/lightdm", threads: 3 },
      ...{ virtual: 308_964, resident: 8_192, cpuTime: 70 },
    },
  },
  {
    name: "getty@tty1.service",
    description: "Getty on tty1",
    ...{ pid: 733, start: 4_790, restart: "always" },
    ...{ enabled: "enabled", wantedBy: "getty.target" },
    documentation: ["man:agetty(8)", "man:systemd-getty-generator(8)"],
    program: {
      name: "agetty",
      command: "/sbin/agetty -o -- \\u --noreset --noclear - linux",
      ...{ virtual: 5_796, resident: 2_048, cpuTime: 10, threads: 1, tty: "tty1" },
    },
  },
  {
    name: "ssh.service",
    description: "OpenBSD Secure Shell server",
    ...{ pid: 735, start: 4_830, notify: true, restart: "on-failure", sysvScript: true },
    ...{ enabled: "enabled", wantedBy: "multi-user.target" },
    documentation: ["man:sshd(8)", "man:sshd_config(5)"],
    program: {
      name: "sshd",
      command: "sshd: /usr/sbin/sshd -D [listener] 0 of 10-100 startups",
      ...{ virtual: 11_772, resident: 7_936, cpuTime: 30, threads: 1, handles: ["HUP"] },
      startLog: ["Server listening on 0.0.0.0 port 22.", "Server listening on :: port 22."],
    },
    execStart: "/usr/sbin/sshd -D $SSHD_OPTS",
    serviceLines: [
      "EnvironmentFile=-/etc/default/ssh",
      "ExecStartPre=/usr/sbin/sshd -t",
      "KillMode=process",
      "RestartPreventExitStatus=255",
    ],
    reload: "/bin/kill -HUP $MAINPID",
  },
  {
    name: "cups.service",
    description: "CUPS Scheduler",
    ...{ pid: 737, start: 4_850, notify: true, restart: "on-failure", sysvScript: true },
    ...{ enabled: "enabled", wantedBy: "printer.target" },
    documentation: ["man:cupsd(8)"],
    program: {
      ...{ name: "cupsd", command: "/usr/sbin/cupsd -l", threads: 1 },
      ...{ virtual: 39_520, resident: 11_904, cpuTime: 40, handles: ["HUP"] },
    },
  },
];

/** The units without a process: state, description and when they became active, if they did. */
interface PlainSpec {
  readonly name: string;
  readonly description: string;
  readonly active: ActiveState;
  readonly sub: string;
  readonly start?: number;
  readonly enabled?: Unit["enabled"];
  readonly wantedBy?: string;
}

const active = (name: string, description: string, sub: string, start: number): PlainSpec => ({
  ...{ name, description, active: "active", sub, start },
});
const inactive = (
  name: string,
  description: string,
  more: Pick<PlainSpec, "enabled" | "wantedBy"> = {},
): PlainSpec => ({ name, description, active: "inactive", sub: "dead", ...more });

const PLAIN_UNITS: readonly PlainSpec[] = [
  active("-.mount", "Root Mount", "mounted", 0),
  { ...active("boot-efi.mount", "/boot/efi", "mounted", 2_870), enabled: "generated" },
  { ...active("tmp.mount", "Temporary Directory /tmp", "mounted", 1_700) },
  active("basic.target", "Basic System", "active", 3_800),
  active("graphical.target", "Graphical Interface", "active", 5_310),
  active("local-fs.target", "Local File Systems", "active", 2_900),
  active("multi-user.target", "Multi-User System", "active", 5_300),
  active("network.target", "Network", "active", 4_700),
  active("sockets.target", "Socket Units", "active", 3_790),
  active("sysinit.target", "System Initialization", "active", 3_740),
  active("timers.target", "Timer Units", "active", 3_795),
  active("cups.socket", "CUPS Scheduler", "running", 3_770),
  active("dbus.socket", "D-Bus System Message Bus Socket", "running", 3_780),
  active("systemd-journald.socket", "Journal Sockets", "running", 1_650),
  {
    ...active("apt-daily.timer", "Daily apt download activities", "waiting", 3_790),
    ...{ enabled: "enabled", wantedBy: "timers.target" },
  },
  {
    ...active("fstrim.timer", "Discard unused filesystem blocks once a week", "waiting", 3_790),
    ...{ enabled: "enabled", wantedBy: "timers.target" },
  },
  {
    ...active("logrotate.timer", "Daily rotation of log files", "waiting", 3_790),
    ...{ enabled: "enabled", wantedBy: "timers.target" },
  },
  {
    ...active("keyboard-setup.service", "Set the console keyboard layout", "exited", 1_980),
    ...{ enabled: "enabled", wantedBy: "sysinit.target" },
  },
  active("systemd-modules-load.service", "Load Kernel Modules", "exited", 1_760),
  active("systemd-tmpfiles-setup.service", "Create System Files and Directories", "exited", 3_050),
  inactive("apt-daily.service", "Daily apt download activities"),
  inactive("fstrim.service", "Discard unused blocks on filesystems from /etc/fstab"),
  inactive("logrotate.service", "Rotate log files"),
  inactive("rescue.service", "Rescue Shell"),
  inactive("ssh.socket", "OpenBSD Secure Shell server socket", {
    enabled: "disabled",
    wantedBy: "sockets.target",
  }),
  inactive("systemd-networkd.service", "Network Configuration", {
    enabled: "disabled",
    wantedBy: "multi-user.target",
  }),
];

/** The units of a host that booted at `bootTime` and whose desktop `user` logged in to. */
export function defaultUnits(
  bootTime: number,
  user: User | undefined,
  uids: ReadonlyMap<string, Uid>,
): readonly Unit[] {
  const units: Unit[] = [
    initScope(bootTime),
    ...SERVICES.map((spec) =>
      serviceUnit(spec, bootTime, uids.get(spec.account ?? "") ?? toUid(0)),
    ),
    ...PLAIN_UNITS.map((spec) => plainUnit(spec, bootTime)),
    ...(user === undefined ? [] : userUnits(user, bootTime)),
  ];
  return units.sort((a, b) => (a.name < b.name ? -1 : 1));
}

/** PID 1, whose unit has no file. */
function initScope(bootTime: number): Unit {
  return {
    ...DEFAULTS,
    name: "init.scope",
    description: "System and Service Manager",
    sub: "running",
    preset: "ignored",
    path: "",
    file: "",
    documentation: ["man:systemd(1)"],
    since: bootTime,
    mainPid: 1,
    program: {
      ...{ uid: toUid(0), name: "systemd", command: "/sbin/init", threads: 1, cpuTime: 1_140 },
      ...{ virtual: 24_004, resident: 14_208 },
    },
  };
}

function serviceUnit(spec: ServiceSpec, bootTime: number, uid: Uid): Unit {
  const type = spec.notify === true ? "notify" : "simple";
  const restart = spec.restart ?? "no";
  const enabled = spec.enabled ?? "static";
  return {
    ...DEFAULTS,
    name: spec.name,
    description: spec.description,
    sub: "running",
    enabled,
    preset: "enabled",
    path: unitPath(spec.name),
    file: unitFile(spec.description, spec.documentation ?? [], spec.wantedBy, "Service", [
      ...(type === "notify" ? ["Type=notify"] : []),
      ...(spec.serviceLines ?? []),
      `ExecStart=${spec.execStart ?? spec.program.command}`,
      ...(spec.reload === undefined ? [] : [`ExecReload=${spec.reload}`]),
      ...(spec.account === undefined ? [] : [`User=${spec.account}`]),
      ...(restart === "no" ? [] : [`Restart=${restart}`]),
    ]),
    ...(spec.wantedBy === undefined ? {} : { wantedBy: spec.wantedBy }),
    documentation: spec.documentation ?? [],
    since: bootTime + spec.start,
    mainPid: spec.pid,
    program: { ...spec.program, uid },
    serviceType: type,
    restart,
    reloadable: spec.reload !== undefined,
    sysvScript: spec.sysvScript ?? false,
  };
}

function plainUnit(spec: PlainSpec, bootTime: number): Unit {
  const suffix = spec.name.slice(spec.name.lastIndexOf(".") + 1);
  const section = suffix.charAt(0).toUpperCase() + suffix.slice(1);
  const isService = suffix === "service";
  return {
    ...DEFAULTS,
    name: spec.name,
    description: spec.description,
    active: spec.active,
    sub: spec.sub,
    enabled: spec.enabled ?? "static",
    preset: spec.enabled === "disabled" ? "disabled" : "enabled",
    path:
      spec.enabled === "generated" ? `/run/systemd/generator/${spec.name}` : unitPath(spec.name),
    file: unitFile(
      spec.description,
      [],
      spec.wantedBy,
      suffix === "target" ? undefined : section,
      isService ? ["Type=oneshot"] : [],
    ),
    ...(spec.wantedBy === undefined ? {} : { wantedBy: spec.wantedBy }),
    ...(spec.start === undefined ? {} : { since: bootTime + spec.start }),
    ...(isService ? { serviceType: "oneshot" as const } : {}),
  };
}

/** The user's own systemd and the login session. */
function userUnits(user: User, bootTime: number): readonly Unit[] {
  const uid = String(user.uid);
  const since = bootTime + 291_000;
  const scope = {
    ...{ ...DEFAULTS, preset: "ignored" as const, path: "", file: "", since },
  };
  return [
    {
      ...{ ...scope, name: `user@${uid}.service`, sub: "running", serviceType: "notify" },
      description: `User Manager for UID ${uid}`,
      documentation: ["man:user@.service(5)"],
      path: unitPath("user@.service"),
      file: unitFile("User Manager for UID %i", ["man:user@.service(5)"], undefined, "Service", [
        "User=%i",
        "Type=notify-reload",
        "ExecStart=/usr/lib/systemd/systemd --user",
      ]),
      mainPid: 1071,
      program: {
        ...{ uid: user.uid, name: "systemd", command: "/usr/lib/systemd/systemd --user" },
        ...{ virtual: 21_964, resident: 12_416, cpuTime: 240, threads: 1 },
        handles: ["HUP", "INT", "TERM", "USR1", "USR2"],
      },
    },
    {
      ...{ ...scope, name: "session-2.scope", sub: "running" },
      description: `Session 2 of User ${user.name}`,
    },
  ];
}

function unitPath(name: string): string {
  return `${DIRECTORY}/${name.replace(/@.+\./u, "@.")}`;
}

function unitFile(
  description: string,
  documentation: readonly string[],
  wantedBy: string | undefined,
  section: string | undefined,
  lines: readonly string[],
): string {
  const parts = [
    ["[Unit]", `Description=${description}`],
    section === undefined || lines.length === 0 ? [] : [`[${section}]`, ...lines],
    wantedBy === undefined ? [] : ["[Install]", `WantedBy=${wantedBy}`],
  ];
  if (documentation.length > 0) {
    parts[0]?.push(`Documentation=${documentation.join(" ")}`);
  }
  return parts
    .filter((part) => part.length > 0)
    .map((part) => `${part.join("\n")}\n`)
    .join("\n");
}
