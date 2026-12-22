// The command `userdel` of shadow 4.17 (ADR 0188): removes an account, its own group and, with `-r`,
// its home directory.

import { changeAccounts, withMembership } from "../accounts";
import { hostOf } from "../fs-tree";
import type { CommandExit } from "../interpreter";
import { nodeAtCanonicalPath } from "../lookup";
import { splitPath } from "../path";
import { findUser, type Group, type Host, type User } from "../world";
import { defineAccountCommand, busyError, fail, lockError, STATUS } from "./account-tools";
import { flag, withValue } from "./system-options";

const USAGE = `Usage: userdel [options] LOGIN

Options:
  -f, --force                   force some actions that would fail otherwise
                                e.g. removal of user still logged in
                                or files, even if not owned by the user
  -h, --help                    display this help message and exit
  -r, --remove                  remove home directory and mail spool
  -R, --root CHROOT_DIR         directory to chroot into
  -P, --prefix PREFIX_DIR       prefix directory where are located the /etc/* files
  -Z, --selinux-user            remove any SELinux user mapping for the user

`;

/** The exit status if the home directory cannot be removed. */
const HOME_NOT_REMOVED = 12;

export const userdel = defineAccountCommand({
  name: "userdel",
  options: [
    flag("force", "f"),
    flag("help", "h"),
    flag("remove", "r"),
    withValue("root", "R"),
    withValue("prefix", "P"),
    flag("selinux-user", "Z"),
  ],
  simulated: ["force", "help", "remove"],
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
    const [name] = operands;
    if (name === undefined || operands.length > 1) {
      stderr(USAGE);
      return { exitStatus: STATUS.usage };
    }
    const user = findUser(host, name);
    if (user === undefined) {
      return fail(invocation, `user '${name}' does not exist`, STATUS.notFound);
    }
    const refused =
      (has("force") ? undefined : busyError(invocation, user)) ?? lockError(invocation, "passwd");
    if (refused !== undefined) {
      return refused;
    }
    const users = host.users.filter((other) => other !== user);
    const groups = withoutOwnGroup(host, user, users, (message) => {
      stderr(`${invocation.name}: ${message}\n`);
    });
    const changed = changeAccounts(world, session, { users, groups }, clock.now());
    if (!has("remove")) {
      return { exitStatus: STATUS.success, world: changed };
    }
    stderr(`${invocation.name}: ${name} mail spool (/var/mail/${name}) not found\n`);
    const { home } = user;
    const node = nodeAtCanonicalPath(host.root, splitPath(home).components);
    if (node === undefined) {
      stderr(`${invocation.name}: ${name} home directory (${home}) not found\n`);
      return { exitStatus: STATUS.success, world: changed };
    }
    if (node.owner !== user.uid && !has("force")) {
      const message = `${home} not owned by ${name}, not removing`;
      return { ...fail(invocation, message, HOME_NOT_REMOVED), world: changed };
    }
    const removed = invocation.runCommand({
      name: "/usr/bin/rm",
      args: ["-rf", "--", home],
      world: changed,
      session,
      stdin: invocation.stdin,
    });
    return {
      exitStatus: STATUS.success,
      world: removed.kind === "exit" ? removed.world : changed,
    };
  },
});

/** The groups after `user` is gone; its own group goes too if nobody else needs it. */
function withoutOwnGroup(
  host: Host,
  user: User,
  remaining: readonly User[],
  report: (message: string) => void,
): readonly Group[] {
  const groups = withMembership(host.groups, user.name, () => false);
  const own = groups.find((group) => group.name === user.name);
  if (own === undefined) {
    return groups;
  }
  if (own.members.length > 0) {
    report(`group ${own.name} not removed because it has other members.`);
    return groups;
  }
  if (own.gid !== user.gid) {
    report(
      `group ${own.name} not removed because it is not the primary group of user ${own.name}.`,
    );
    return groups;
  }
  if (remaining.some(({ gid }) => gid === own.gid)) {
    report(`group ${own.name} is the primary group of another user and is not removed.`);
    return groups;
  }
  return groups.filter((group) => group !== own);
}
