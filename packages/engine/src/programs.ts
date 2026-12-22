// Where the programs of the simulated system are (ADR 0187). The game's file system does not hold
// the programs of Debian, so their directories come from here: everything the shell knows is in
// `/usr/bin` unless one of the lists below names it. `/bin` and `/sbin` are links to `/usr/bin`
// and `/usr/sbin` on Debian 13. Executable files of the game's file system are programs too: the
// shell runs them as scripts.

import type { FileNode } from "./fs-node";
import { hostOf } from "./fs-tree";
import { lookup, type LookupError } from "./lookup";
import { hasPermission } from "./permissions";
import type { Session } from "./session";
import type { World } from "./world";

/** The programs of `/usr/sbin`, which only root has in `PATH`. */
const ADMIN_PROGRAMS: ReadonlySet<string> = new Set(
  (
    "addgroup adduser agetty arp blkid blockdev cfdisk chpasswd chroot cron ctrlaltdel deluser " +
    "delgroup depmod dhclient dmidecode dpkg-reconfigure e2fsck ethtool fdisk findfs fsck " +
    "fsfreeze fstrim getcap groupadd groupdel groupmod grpck grub-install grub-mkconfig halt " +
    "hdparm ifconfig ifdown ifup insmod invoke-rc.d iptables iptables-save ldconfig locale-gen " +
    "logrotate losetup lvcreate lvextend lvs mkfs mkfs.ext4 mkfs.vfat mkfs.xfs mkswap modinfo " +
    "modprobe newusers nft nologin parted partprobe pivot_root poweroff pvcreate pvs pwck " +
    "reboot resize2fs rmmod route rsyslogd runuser service setcap sfdisk shutdown smartctl " +
    "sshd start-stop-daemon sulogin swapoff swapon switch_root sysctl tune2fs ufw " +
    "update-grub update-rc.d useradd userdel usermod vgcreate vgs vigr vipw visudo wipefs zramctl"
  ).split(" "),
);

/** Whether Debian has the program `name` in `/usr/sbin`. */
export function isAdminProgram(name: string): boolean {
  return ADMIN_PROGRAMS.has(name);
}

/** Whether the shell finds Debian's program `name`; those of `/usr/sbin` need it in `PATH`. */
export function isReachable({ variables }: Session, name: string): boolean {
  const directories = (variables.get("PATH") ?? "").split(":");
  return !isAdminProgram(name) || directories.some((path) => /^\/(?:usr\/)?sbin$/u.test(path));
}

/** The programs of `/usr/games`. */
const GAMES: ReadonlySet<string> = new Set(["cowsay", "cowthink", "fortune", "lolcat", "sl"]);

/** The directories that are links to others on Debian 13, by their name in `PATH`. */
const LINKED_DIRECTORIES: ReadonlyMap<string, string> = new Map([
  ["/bin", "/usr/bin"],
  ["/sbin", "/usr/sbin"],
]);

/** What the search for a program needs to know: the files, the shell and the simulated commands. */
export interface ProgramSearch {
  readonly world: World;
  readonly session: Session;
  /** Whether Debian has a program called `name`, simulated or not. */
  readonly isProgram: (name: string) => boolean;
}

/** What a path stands for when it is run. */
export type ProgramFile =
  /** A program of Debian, which the game's commands simulate. */
  | { readonly kind: "command"; readonly name: string }
  /** An executable file of the game's file system. */
  | { readonly kind: "file"; readonly node: FileNode }
  | { readonly kind: "error"; readonly error: LookupError | "EISDIR" };

/** The directory of the program `name`, or `undefined` if there is no such program. */
function programDirectory(search: ProgramSearch, name: string): string | undefined {
  if (!search.isProgram(name)) {
    return undefined;
  }
  return ADMIN_PROGRAMS.has(name) ? "/usr/sbin" : GAMES.has(name) ? "/usr/games" : "/usr/bin";
}

/** What running `path` starts, like execve(2) for the session's user. */
export function programAt(search: ProgramSearch, path: string): ProgramFile {
  const slash = path.lastIndexOf("/");
  const directory = path.slice(0, slash);
  const name = path.slice(slash + 1);
  const program = programDirectory(search, name);
  if (program !== undefined && program === (LINKED_DIRECTORIES.get(directory) ?? directory)) {
    return { kind: "command", name };
  }
  const { world, session } = search;
  const found = lookup(hostOf(world, session).root, session.credentials, session.cwd, path);
  if (!found.ok) {
    return { kind: "error", error: found.error };
  }
  if (found.node.kind === "directory") {
    return { kind: "error", error: "EISDIR" };
  }
  return found.node.kind === "file" && hasPermission(found.node, session.credentials, "execute")
    ? { kind: "file", node: found.node }
    : { kind: "error", error: "EACCES" };
}

/** The paths of the program `name` in the directories of `PATH` that have it, in order. */
export function searchPath(search: ProgramSearch, name: string): readonly string[] {
  if (name === "") {
    return [];
  }
  return (search.session.variables.get("PATH") ?? "")
    .split(":")
    .map((directory) => `${directory === "" ? "." : directory}/${name}`)
    .filter((path) => programAt(search, path).kind !== "error");
}
