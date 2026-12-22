// Real commands that the game does not simulate (ADR 0130). Bash on Debian 13 would run them, so
// "command not found" would teach the player something wrong about Linux. When the shell does not
// find a name among the simulated commands but finds it here, the input stops with the game
// notice `command-not-simulated` instead.
//
// The list holds the bash 5.2 builtins and the commands of the packages that every Debian 13
// installation has (priority required and important, ADR 0004), without the ones the game
// simulates already; a name in both lists is harmless, because the simulated command wins.
// Milestone M6 checks the list against a real Debian 13.

/** The builtins of bash 5.2, without the ones the game simulates. */
const BASH_BUILTINS = [
  ".",
  "alias",
  "bg",
  "bind",
  "break",
  "builtin",
  "caller",
  "compgen",
  "complete",
  "compopt",
  "continue",
  "disown",
  "enable",
  "eval",
  "exec",
  "exit",
  "fc",
  "fg",
  "getopts",
  "hash",
  "jobs",
  "local",
  "logout",
  "mapfile",
  "read",
  "readarray",
  "readonly",
  "return",
  "shift",
  "shopt",
  "source",
  "suspend",
  "times",
  "trap",
  "ulimit",
  "unalias",
  "wait",
];

/** The programs of GNU coreutils 9.7. */
const COREUTILS = [
  "b2sum",
  "basenc",
  "chcon",
  "chroot",
  "csplit",
  "dd",
  "dircolors",
  "hostid",
  "link",
  "ln",
  "mkfifo",
  "mknod",
  "nice",
  "nohup",
  "od",
  "pathchk",
  "pinky",
  "pr",
  "ptx",
  "runcon",
  "shred",
  "stdbuf",
  "stty",
  "sum",
  "sync",
  "timeout",
  "tsort",
];

/**
 * Commands of other packages that every Debian 13 installation has: findutils, grep, sed, mawk,
 * diffutils, gzip, tar, util-linux, procps, login, passwd, hostname, debianutils, iproute2,
 * iputils-ping, apt, dpkg, systemd, less, nano, vim-tiny and man-db.
 */
const DEBIAN_COMMANDS = [
  "apt",
  "apt-get",
  "bash",
  "chsh",
  "dash",
  "dpkg",
  "findmnt",
  "groupadd",
  "groupdel",
  "gunzip",
  "gzip",
  "login",
  "man",
  "more",
  "mount",
  "nano",
  "passwd",
  "perl",
  "sh",
  "su",
  "tar",
  "umount",
  "useradd",
  "userdel",
  "usermod",
  "vi",
  "watch",
  "zcat",
];

/** Every real command that the game knows but may not simulate. */
export const KNOWN_COMMANDS: ReadonlySet<string> = new Set([
  ...BASH_BUILTINS,
  ...COREUTILS,
  ...DEBIAN_COMMANDS,
]);
