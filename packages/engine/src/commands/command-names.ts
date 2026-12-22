// Where the shell finds a command name, for `type`, `command -v` and `which`: keywords and
// builtins of bash, and programs in the directories of `PATH`. The game's file system does not
// hold the programs of Debian, so their directories come from here: everything the shell knows
// is in `/usr/bin` unless one of the lists below names it. `/bin` and `/sbin` are links to
// `/usr/bin` and `/usr/sbin` on Debian 13. Executable files of the game's file system count too.

import { hostOf } from "../fs-tree";
import { type CommandContext, SHELL_ONLY_BUILTINS } from "../interpreter";
import { lookup } from "../lookup";
import { hasPermission } from "../permissions";

const KEYWORDS: ReadonlySet<string> = new Set([
  "if",
  "then",
  "else",
  "elif",
  "fi",
  "case",
  "esac",
  "for",
  "select",
  "while",
  "until",
  "do",
  "done",
  "in",
  "function",
  "time",
  "{",
  "}",
  "!",
  "[[",
  "]]",
  "coproc",
]);

/** Builtins that are programs of Debian too. */
const SHARED_BUILTINS: ReadonlySet<string> = new Set([
  "[",
  "echo",
  "false",
  "kill",
  "printf",
  "pwd",
  "test",
  "true",
]);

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

/** The programs of `/usr/games`. */
const GAMES: ReadonlySet<string> = new Set(["cowsay", "cowthink", "fortune", "lolcat", "sl"]);

/** The directories that are links to others on Debian 13, by their name in `PATH`. */
const LINKED_DIRECTORIES: ReadonlyMap<string, string> = new Map([
  ["/bin", "/usr/bin"],
  ["/sbin", "/usr/sbin"],
]);

export function isKeyword(name: string): boolean {
  return KEYWORDS.has(name);
}

export function isBuiltin(context: CommandContext, name: string): boolean {
  return (SHELL_ONLY_BUILTINS.has(name) || SHARED_BUILTINS.has(name)) && context.isCommand(name);
}

/** The directory of the program `name`, or `undefined` if there is no such program. */
function programDirectory(context: CommandContext, name: string): string | undefined {
  if (SHELL_ONLY_BUILTINS.has(name) || !context.isCommand(name)) {
    return undefined;
  }
  return ADMIN_PROGRAMS.has(name) ? "/usr/sbin" : GAMES.has(name) ? "/usr/games" : "/usr/bin";
}

/** Whether `path` is a program that the session's user may run. */
function isExecutable(context: CommandContext, path: string): boolean {
  const slash = path.lastIndexOf("/");
  const directory = path.slice(0, slash);
  const program = programDirectory(context, path.slice(slash + 1));
  if (program !== undefined && program === (LINKED_DIRECTORIES.get(directory) ?? directory)) {
    return true;
  }
  const { world, session } = context;
  const found = lookup(hostOf(world, session).root, session.credentials, session.cwd, path);
  return (
    found.ok &&
    found.node.kind === "file" &&
    hasPermission(found.node, session.credentials, "execute")
  );
}

/**
 * The paths of the program `name`: one for every directory of `PATH` that has it, in order. A
 * name with a slash is a path itself.
 */
export function programPaths(context: CommandContext, name: string): readonly string[] {
  if (name.includes("/")) {
    return isExecutable(context, name) ? [name] : [];
  }
  const directories = (context.session.variables.get("PATH") ?? "").split(":");
  return name === ""
    ? []
    : directories
        .map((directory) => `${directory === "" ? "." : directory}/${name}`)
        .filter((path) => isExecutable(context, path));
}
