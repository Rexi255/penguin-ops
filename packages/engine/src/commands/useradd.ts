// The command `useradd` of shadow 4.17 with the defaults of Debian 13 (ADR 0188): a group with the
// user's name, `/bin/sh` as the shell, and no home directory without `-m`.

import { changeAccounts, nextId, withMembership } from "../accounts";
import { hostOf } from "../fs-tree";
import { toGid, toUid } from "../ids";
import type { CommandExit } from "../interpreter";
import { isAdminProgram } from "../programs";
import type { Group, User } from "../world";
import {
  defineAccountCommand,
  fail,
  fieldError,
  isValidAccountName,
  lastArgument,
  lockError,
  parseId,
  readGroupList,
  STATUS,
} from "./account-tools";
import { createHome, pathExists } from "./home-directory";
import { flag, withValue } from "./system-options";

const USAGE = `Usage: useradd [options] LOGIN
       useradd -D
       useradd -D [options]

Options:
      --badname                 do not check for bad names
  -b, --base-dir BASE_DIR       base directory for the home directory of the
                                new account
  -c, --comment COMMENT         GECOS field of the new account
  -d, --home-dir HOME_DIR       home directory of the new account
  -D, --defaults                print or change default useradd configuration
  -e, --expiredate EXPIRE_DATE  expiration date of the new account
  -f, --inactive INACTIVE       password inactivity period of the new account
  -g, --gid GROUP               name or ID of the primary group of the new
                                account
  -G, --groups GROUPS           list of supplementary groups of the new
                                account
  -h, --help                    display this help message and exit
  -k, --skel SKEL_DIR           use this alternative skeleton directory
  -K, --key KEY=VALUE           override /etc/login.defs defaults
  -l, --no-log-init             do not add the user to the lastlog and
                                faillog databases
  -m, --create-home             create the user's home directory
  -M, --no-create-home          do not create the user's home directory
  -N, --no-user-group           do not create a group with the same name as
                                the user
  -o, --non-unique              allow to create users with duplicate
                                (non-unique) UID
  -p, --password PASSWORD       encrypted password of the new account
  -r, --system                  create a system account
  -R, --root CHROOT_DIR         directory to chroot into
  -P, --prefix PREFIX_DIR       prefix directory where are located the /etc/* files
  -s, --shell SHELL             login shell of the new account
  -u, --uid UID                 user ID of the new account
  -U, --user-group              create a group with the same name as the user
  -Z, --selinux-user SEUSER     use a specific SEUSER for the SELinux user mapping
      --selinux-range SERANGE   use a specific MLS range for the SELinux user mapping

`;

/** `SHELL` and `GROUP` of Debian's `/etc/default/useradd`. */
const DEFAULT_SHELL = "/bin/sh";
const DEFAULT_GROUP = 100;

export const useradd = defineAccountCommand({
  name: "useradd",
  options: [
    withValue("base-dir", "b"),
    withValue("comment", "c"),
    withValue("home-dir", "d"),
    flag("defaults", "D"),
    withValue("expiredate", "e"),
    withValue("inactive", "f"),
    withValue("gid", "g"),
    withValue("groups", "G"),
    flag("help", "h"),
    withValue("skel", "k"),
    withValue("key", "K"),
    flag("no-log-init", "l"),
    flag("create-home", "m"),
    flag("no-create-home", "M"),
    flag("no-user-group", "N"),
    flag("non-unique", "o"),
    withValue("password", "p"),
    flag("system", "r"),
    withValue("root", "R"),
    withValue("prefix", "P"),
    withValue("shell", "s"),
    withValue("uid", "u"),
    flag("user-group", "U"),
    withValue("selinux-user", "Z"),
    flag("badname", undefined),
  ],
  simulated: [
    "base-dir",
    "comment",
    "create-home",
    "gid",
    "groups",
    "help",
    "home-dir",
    "no-create-home",
    "no-log-init",
    "no-user-group",
    "shell",
    "system",
    "uid",
    "user-group",
  ],
  usageErrorStatus: STATUS.usage,
  usage: () => USAGE,
  run: (invocation): CommandExit => {
    const { world, session, clock, options, operands, stdout, stderr } = invocation;
    const host = hostOf(world, session);
    const has = (id: string): boolean => options.some((option) => option.id === id);
    if (has("help")) {
      stdout(USAGE);
      return { exitStatus: STATUS.success };
    }
    const shell = lastArgument(invocation, "shell") ?? DEFAULT_SHELL;
    const comment = lastArgument(invocation, "comment");
    const wrong =
      fieldError(invocation, "comment", comment) ?? fieldError(invocation, "shell", shell);
    if (wrong !== undefined) {
      return wrong;
    }
    const uidText = lastArgument(invocation, "uid");
    const wantedUid = uidText === undefined ? undefined : parseId(uidText);
    if (uidText !== undefined && wantedUid === undefined) {
      return fail(invocation, `invalid user ID '${uidText}'`, STATUS.badArgument);
    }
    const primary = lastArgument(invocation, "gid");
    const primaryNames = primary === undefined ? [] : readGroupList(invocation, primary);
    const extra = readGroupList(invocation, lastArgument(invocation, "groups") ?? "");
    if (primaryNames === undefined || extra === undefined) {
      return { exitStatus: STATUS.notFound };
    }
    const [name] = operands;
    if (name === undefined || operands.length > 1) {
      stderr(USAGE);
      return { exitStatus: STATUS.usage };
    }
    if (!isValidAccountName(name)) {
      const message = `invalid user name '${name}': use --badname to ignore`;
      return fail(invocation, message, STATUS.badArgument);
    }
    const home =
      lastArgument(invocation, "home-dir") ??
      `${lastArgument(invocation, "base-dir") ?? "/home"}/${name}`;
    const wrongHome = fieldError(invocation, "home directory", home);
    if (wrongHome !== undefined) {
      return wrongHome;
    }
    if (host.users.some((user) => user.name === name)) {
      return fail(invocation, `user '${name}' already exists`, STATUS.nameInUse);
    }
    const [primaryName] = primaryNames;
    const ownGroup = primaryName === undefined && !has("no-user-group");
    if (ownGroup && host.groups.some((group) => group.name === name)) {
      const message = `group ${name} exists - if you want to add this user to that group, use -g.`;
      return fail(invocation, message, STATUS.nameInUse);
    }
    const locked = lockError(invocation, "passwd");
    if (locked !== undefined) {
      return locked;
    }
    const uids = host.users.map((user) => Number(user.uid));
    const gids = host.groups.map((group) => Number(group.gid));
    if (wantedUid !== undefined && uids.includes(wantedUid)) {
      return fail(invocation, `UID ${String(wantedUid)} is not unique`, STATUS.idInUse);
    }
    const uid = wantedUid ?? nextId(uids, has("system"));
    const gid = ownGroup
      ? gids.includes(uid)
        ? nextId(gids, has("system"))
        : uid
      : (host.groups.find((group) => group.name === primaryName)?.gid ?? DEFAULT_GROUP);
    const user: User = {
      name,
      uid: toUid(uid),
      gid: toGid(gid),
      home,
      shell,
      ...(comment === undefined ? {} : { fullName: comment }),
    };
    if (!isShellProgram(shell, invocation.isCommand)) {
      stderr(`${invocation.name}: Warning: missing or non-executable shell '${shell}'\n`);
    }
    const groups: readonly Group[] = ownGroup
      ? [...host.groups, { name, gid: toGid(gid), members: [] }]
      : host.groups;
    const now = clock.now();
    const members = withMembership(groups, name, (group) => extra.includes(group.name));
    const changed = changeAccounts(
      world,
      session,
      { users: [...host.users, user], groups: members },
      now,
    );
    if (!has("create-home") || has("no-create-home")) {
      return { exitStatus: STATUS.success, world: changed };
    }
    if (pathExists(changed, session, home)) {
      stderr(
        `${invocation.name}: warning: the home directory ${home} already exists.\n` +
          `${invocation.name}: Not copying any file from skel directory into it.\n`,
      );
      return { exitStatus: STATUS.success, world: changed };
    }
    return { exitStatus: STATUS.success, world: createHome(changed, session, user, now) };
  },
});

/** Whether `shell` is the path of a program that Debian has. */
export function isShellProgram(shell: string, isCommand: (name: string) => boolean): boolean {
  const [, directory, name = ""] = /^(.*)\/([^/]*)$/u.exec(shell) ?? [];
  const directories = isAdminProgram(name) ? ["/sbin", "/usr/sbin"] : ["/bin", "/usr/bin"];
  return directory !== undefined && directories.includes(directory) && isCommand(name);
}
