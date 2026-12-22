// The running system of a host: when it booted, its memory, disks, processes, systemd units,
// journal and network. `ps`, `systemctl`, `journalctl`, `ip`, `df` and their relatives all read
// this one model, so a change such as `kill 1234` shows up in every one of them.
//
// `Host.system` is optional. A host without it runs the default system of a small Debian 13
// workstation (`host-system-default.ts`), which `systemOf` derives from the host's name, its
// users and the game time. The first command that changes the system stores it in the host.
//
// Everything here is plain data (numbers, texts, lists), so level content can describe it later.
// Times are milliseconds since the epoch, like the game clock; sizes are KiB unless named
// otherwise.

import { defaultSystem } from "./host-system-default";
import type { Uid } from "./ids";
import type { Session } from "./session";
import { hostOf } from "./fs-tree";
import { type Host, replaceHost, type World } from "./world";

/** The main memory and the swap space, like `/proc/meminfo`, in KiB. */
export interface Memory {
  readonly total: number;
  readonly free: number;
  readonly available: number;
  readonly shared: number;
  readonly buffers: number;
  /** The page cache with the reclaimable slab memory. */
  readonly cached: number;
  readonly swapTotal: number;
  readonly swapUsed: number;
}

/** What `lscpu` says about the processor, line by line: the indented field name and its value. */
export interface Cpu {
  /** The number of logical processors. */
  readonly count: number;
  readonly details: readonly (readonly [field: string, value: string])[];
}

/** A disk or partition, like an entry of `/sys/block`. */
export interface BlockDevice {
  /** The name below `/dev`, such as `sda1`. */
  readonly name: string;
  readonly major: number;
  readonly minor: number;
  readonly type: "disk" | "part" | "rom" | "lvm" | "crypt";
  readonly bytes: number;
  readonly removable: boolean;
  readonly readOnly: boolean;
  readonly model?: string;
  readonly fileSystem?: {
    readonly type: string;
    readonly version?: string;
    readonly label?: string;
    readonly uuid: string;
  };
  /** Mount points, or `[SWAP]`. */
  readonly mountPoints: readonly string[];
  readonly children: readonly BlockDevice[];
}

/** A mounted file system, like a line of `/proc/self/mountinfo` with its statfs(2) numbers. */
export interface Mount {
  readonly source: string;
  readonly target: string;
  readonly type: string;
  /** Size, used and available space in KiB; all 0 for pseudo file systems such as `proc`. */
  readonly total: number;
  readonly used: number;
  readonly available: number;
  readonly inodes: number;
  readonly inodesUsed: number;
}

/** The scheduler state of a process, the first letter of `STAT` in `ps`. */
export type ProcessState = "R" | "S" | "D" | "I" | "T" | "Z";

/** A process, like a directory of `/proc`. */
export interface Process {
  readonly pid: number;
  readonly ppid: number;
  readonly uid: Uid;
  /** The process group; the PID of its leader. */
  readonly group: number;
  /** The session; the PID of its leader. Kernel threads have 0. */
  readonly session: number;
  /** The controlling terminal, such as `pts/0`. */
  readonly tty?: string;
  readonly state: ProcessState;
  readonly nice: number;
  readonly threads: number;
  readonly startTime: number;
  /** The CPU time used so far in milliseconds. */
  readonly cpuTime: number;
  /** Virtual and resident memory in KiB; 0 for kernel threads. */
  readonly virtual: number;
  readonly resident: number;
  /** The name of the program as the kernel keeps it (`comm`, at most 15 characters). */
  readonly name: string;
  /** The command line; empty for kernel threads, which `ps` shows as `[name]`. */
  readonly command: string;
  /** The systemd unit the process belongs to. */
  readonly unit?: string;
  /**
   * The signals the program handles or ignores without ending, such as `HUP` for daemons that
   * read their configuration again. `KILL` and `STOP` always work.
   */
  readonly handles?: readonly string[];
}

export type ActiveState = "active" | "inactive" | "failed" | "reloading" | "activating";

/** What systemd starts for a service, from its unit file. */
export interface ServiceProgram {
  readonly uid: Uid;
  readonly name: string;
  readonly command: string;
  readonly threads: number;
  readonly virtual: number;
  readonly resident: number;
  readonly cpuTime: number;
  readonly tty?: string;
  readonly handles?: readonly string[];
  /** What the program writes to the journal when it starts. */
  readonly startLog?: readonly string[];
}

/** A systemd unit. */
export interface Unit {
  /** The full name, such as `cron.service`. */
  readonly name: string;
  readonly description: string;
  readonly load: "loaded" | "masked";
  readonly active: ActiveState;
  /** The state of its type, such as `running`, `exited`, `dead`, `listening`. */
  readonly sub: string;
  readonly enabled: "enabled" | "disabled" | "static" | "masked" | "generated" | "alias";
  readonly preset: "enabled" | "disabled" | "ignored";
  /** The path of the unit file. */
  readonly path: string;
  /** The text of the unit file, for `systemctl cat`. */
  readonly file: string;
  /** The target whose `.wants` directory `systemctl enable` links the unit into. */
  readonly wantedBy?: string;
  readonly documentation: readonly string[];
  /** When the unit entered its active state, or left it. Missing: it never ran. */
  readonly since?: number;
  readonly mainPid?: number;
  /** The main process of a service; missing for oneshot services and other unit types. */
  readonly program?: ServiceProgram;
  /** `Type=` of the unit file; systemd waits for a `notify` service to report that it is ready. */
  readonly serviceType?: "simple" | "notify" | "oneshot";
  /** `Restart=` of the unit file. */
  readonly restart: "no" | "on-failure" | "always";
  /** Whether `systemctl reload` works (`ExecReload=`). */
  readonly reloadable: boolean;
  /** Whether Debian's `systemd-sysv-install` also has an init script to keep in step. */
  readonly sysvScript: boolean;
  /** Why a unit failed, such as `signal` or `exit-code`. */
  readonly result?: string | undefined;
  /** How the last main process ended, such as `code=killed, signal=KILL`, and how long it ran. */
  readonly lastExit?: { readonly pid: number; readonly text: string; readonly duration: number };
  /** The message a start fails with, for units that a level breaks. */
  readonly startError?: string;
}

/** A line of the journal. */
export interface JournalEntry {
  readonly time: number;
  /** The syslog identifier, such as `systemd`, `CRON` or `kernel`. */
  readonly identifier: string;
  /** The PID that wrote it; missing for the kernel. */
  readonly pid?: number;
  /** The syslog priority from 0 (emerg) to 7 (debug). */
  readonly priority: number;
  readonly message: string;
  /** The unit the message is about or comes from. */
  readonly unit?: string;
  /** The user whose own journal holds the entry; missing for the system journal. */
  readonly uid?: Uid;
}

/** An address of a network interface. */
export interface InterfaceAddress {
  readonly family: "inet" | "inet6";
  readonly address: string;
  readonly prefix: number;
  readonly broadcast?: string;
  readonly scope: "host" | "link" | "global";
  readonly flags: readonly string[];
  /** Until when a DHCP lease is valid at boot, in seconds; missing means forever. */
  readonly leaseSeconds?: number;
}

/** A network interface. */
export interface NetworkInterface {
  readonly index: number;
  readonly name: string;
  readonly kind: "loopback" | "ether";
  readonly mac: string;
  readonly broadcastMac: string;
  readonly mtu: number;
  readonly queue: string;
  readonly flags: readonly string[];
  readonly state: "UP" | "DOWN" | "UNKNOWN";
  readonly altNames: readonly string[];
  readonly addresses: readonly InterfaceAddress[];
}

/** A route of the main routing table. */
export interface Route {
  readonly family: "inet" | "inet6";
  /** `default` or a network such as `10.20.0.0/16`. */
  readonly destination: string;
  readonly gateway?: string;
  readonly device: string;
  readonly protocol: string;
  readonly scope?: "link";
  readonly source?: string;
  readonly metric?: number;
}

/** An entry of the neighbour (ARP) table. */
export interface Neighbour {
  readonly address: string;
  readonly device: string;
  readonly mac?: string;
  readonly state: "REACHABLE" | "STALE" | "FAILED" | "DELAY";
}

/** An internet socket. A socket of a unit or process exists only while its owner runs. */
export interface Socket {
  readonly protocol: "tcp" | "udp";
  readonly family: "inet" | "inet6";
  readonly state: "LISTEN" | "UNCONN" | "ESTAB";
  readonly receiveQueue: number;
  readonly sendQueue: number;
  readonly address: string;
  /** The interface a socket is bound to, shown as `address%interface`. */
  readonly device?: string;
  readonly port: number;
  readonly peerAddress?: string;
  readonly peerPort?: number;
  readonly descriptor: number;
  /** Who holds the socket: the main process of a unit, or a process. */
  readonly owner: { readonly unit: string } | { readonly pid: number };
}

/** Another computer on the network, or on the internet, as the host sees it. */
export interface NetworkHost {
  /** The names the DNS server knows, the canonical one first; it may have none. */
  readonly names: readonly string[];
  readonly address: string;
  readonly address6?: string;
  /** What a reverse lookup of the address gives, if not the first name. */
  readonly reverseName?: string;
  /** The mail servers of the domain, such as `10 mail.debian.org`. */
  readonly mailServers?: readonly string[];
  /** The round-trip time in milliseconds; missing if the host does not answer a ping. */
  readonly roundTrip?: number;
  /** The TTL of its answers. */
  readonly ttl: number;
  /** The routers on the way to it, in order. */
  readonly hops: readonly RouterHop[];
}

/** A router on the way to a host; one without an address does not answer (`* * *`). */
export interface RouterHop {
  readonly address?: string;
  readonly name?: string;
  readonly roundTrip: number;
}

export interface Network {
  readonly interfaces: readonly NetworkInterface[];
  readonly routes: readonly Route[];
  readonly neighbours: readonly Neighbour[];
  readonly sockets: readonly Socket[];
  /** The DNS server of `/etc/resolv.conf`; missing if there is none. */
  readonly nameServer?: string;
  readonly searchDomain?: string;
  readonly hosts: readonly NetworkHost[];
}

/** A login that logind knows, like a line of `w`. */
export interface Login {
  readonly user: string;
  readonly tty: string;
  readonly from: string;
  readonly time: number;
  /** The process that `w` shows as what the user does. */
  readonly pid: number;
}

/** Everything about a host that lives in its memory instead of its file system. */
export interface HostSystem {
  readonly bootTime: number;
  readonly kernelRelease: string;
  readonly loadAverage: readonly [number, number, number];
  readonly cpu: Cpu;
  readonly memory: Memory;
  readonly disks: readonly BlockDevice[];
  readonly mounts: readonly Mount[];
  readonly processes: readonly Process[];
  /** The shell the player types into. */
  readonly shellPid: number;
  readonly logins: readonly Login[];
  readonly units: readonly Unit[];
  readonly journal: readonly JournalEntry[];
  readonly network: Network;
}

/** The system of `host` at the game time `now`: its own, or the default one. */
export function systemOf(host: Host, now: number): HostSystem {
  return host.system ?? defaultSystem(host, now);
}

/** The system of the host that `session` runs on. */
export function sessionSystem(world: World, session: Session, now: number): HostSystem {
  return systemOf(hostOf(world, session), now);
}

/** A new world in which the host of `session` has the system `system`. */
export function withSystem(world: World, session: Session, system: HostSystem): World {
  return replaceHost(world, { ...hostOf(world, session), system });
}

export function findProcess(system: HostSystem, pid: number): Process | undefined {
  return system.processes.find((process) => process.pid === pid);
}

export function findUnit(system: HostSystem, name: string): Unit | undefined {
  return system.units.find((unit) => unit.name === name);
}

/** The PIDs right after the boot; every later second starts about one more process. */
const FIRST_LATE_PID = 1800;

/** The PID a process that starts at `now` gets: PIDs grow with the time and are never reused. */
export function nextPid(system: HostSystem, now: number): number {
  const used = new Set(system.processes.map((process) => process.pid));
  let pid = FIRST_LATE_PID + Math.max(0, Math.floor((now - system.bootTime) / 1000));
  while (used.has(pid)) {
    pid++;
  }
  return pid;
}

/** The process that holds `socket`, or undefined if it does not run, so the socket is closed. */
export function socketOwner(system: HostSystem, socket: Socket): Process | undefined {
  const { owner } = socket;
  const pid = "pid" in owner ? owner.pid : findUnit(system, owner.unit)?.mainPid;
  return pid === undefined ? undefined : findProcess(system, pid);
}

/** The sockets that are open: those whose owner runs. */
export function openSockets(system: HostSystem): readonly Socket[] {
  return system.network.sockets.filter((socket) => socketOwner(system, socket) !== undefined);
}

/**
 * The processes of the session: `process` runs as a new program in the foreground of the
 * player's terminal, like `ps` and `top`, which show themselves. Its parent is the shell.
 */
export function withForegroundProcess(
  system: HostSystem,
  now: number,
  uid: Uid,
  program: { readonly name: string; readonly command: string; readonly resident: number },
): { readonly processes: readonly Process[]; readonly pid: number } {
  const pid = nextPid(system, now);
  const shell = findProcess(system, system.shellPid);
  const process: Process = {
    pid,
    ppid: system.shellPid,
    uid,
    group: pid,
    session: system.shellPid,
    ...(shell?.tty === undefined ? {} : { tty: shell.tty }),
    state: "R",
    nice: 0,
    threads: 1,
    startTime: now,
    cpuTime: 0,
    virtual: program.resident + 5120,
    resident: program.resident,
    name: program.name,
    command: program.command,
  };
  return { processes: [...system.processes, process], pid };
}
