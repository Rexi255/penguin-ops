// The command `passwd` of shadow 4.17 with PAM's messages (ADR 0188): a user changes their own
// password, root that of every account. The dates of passwords (`-S`, `-e`) are not simulated.

import { changeAccounts, LOCKED_PASSWORD, passwordOf, shadowDay, withUser } from "../accounts";
import { hostOf } from "../fs-tree";
import type { CommandContext, CommandResult } from "../interpreter";
import { findUser, findUserByUid, type User } from "../world";
import { defineAccountCommand } from "./account-tools";
import { askLine, askNewPassword, hashPassword, isPassword } from "./passwords";
import { UnansweredQuestion, unansweredStop } from "./question";
import { flag, withValue } from "./system-options";

const USAGE = `Usage: passwd [options] [LOGIN]

Options:
  -a, --all                     report password status on all accounts
  -d, --delete                  delete the password for the named account
  -e, --expire                  force expire the password for the named account
  -h, --help                    display this help message and exit
  -k, --keep-tokens             change password only if expired
  -i, --inactive INACTIVE       set password inactive after expiration
                                to INACTIVE
  -l, --lock                    lock the password of the named account
  -n, --mindays MIN_DAYS        set minimum number of days before password
                                change to MIN_DAYS
  -q, --quiet                   quiet mode
  -r, --repository REPOSITORY   change password in REPOSITORY repository
  -R, --root CHROOT_DIR         directory to chroot into
  -P, --prefix PREFIX_DIR       directory prefix
  -S, --status                  report password status on the named account
  -u, --unlock                  unlock the password of the named account
  -w, --warndays WARN_DAYS      set expiration warning days to WARN_DAYS
  -x, --maxdays MAX_DAYS        set maximum number of days before password
                                change to MAX_DAYS
  -s, --stdin                   read new token from stdin

`;

const NOT_PERMITTED = 1;
const INVALID_COMBINATION = 2;
const UNEXPECTED_FAILURE = 3;
const PAM_ERROR = 10;

export const passwd = defineAccountCommand({
  name: "passwd",
  options: [
    flag("all", "a"),
    flag("delete", "d"),
    flag("expire", "e"),
    flag("help", "h"),
    flag("keep-tokens", "k"),
    withValue("inactive", "i"),
    flag("lock", "l"),
    withValue("mindays", "n"),
    flag("quiet", "q"),
    withValue("repository", "r"),
    withValue("root", "R"),
    withValue("prefix", "P"),
    flag("status", "S"),
    flag("unlock", "u"),
    withValue("warndays", "w"),
    withValue("maxdays", "x"),
    flag("stdin", "s"),
  ],
  simulated: ["delete", "help", "lock", "quiet", "unlock"],
  usageErrorStatus: INVALID_COMBINATION,
  usage: () => USAGE,
  run: (invocation) => {
    const { world, session, name, options, operands, stdout, stderr } = invocation;
    const host = hostOf(world, session);
    const has = (id: string): boolean => options.some((option) => option.id === id);
    if (has("help")) {
      stdout(USAGE);
      return { exitStatus: 0 };
    }
    const actions = ["delete", "lock", "unlock"].filter(has);
    if (operands.length > 1 || actions.length > 1) {
      stderr(USAGE);
      return { exitStatus: INVALID_COMBINATION };
    }
    const { uid } = session.credentials;
    const [login] = operands;
    const user = login === undefined ? findUserByUid(host, uid) : findUser(host, login);
    if (user === undefined) {
      stderr(
        login === undefined
          ? `${name}: Cannot determine your user name.\n`
          : `${name}: user '${login}' does not exist\n`,
      );
      return { exitStatus: NOT_PERMITTED };
    }
    if (uid !== 0 && uid !== user.uid) {
      stderr(`${name}: You may not view or modify password information for ${user.name}.\n`);
      return { exitStatus: NOT_PERMITTED };
    }
    const [action] = actions;
    if (action === undefined) {
      return changePassword(invocation, user, has("quiet"));
    }
    if (uid !== 0) {
      stderr(`${name}: Permission denied.\n`);
      return { exitStatus: NOT_PERMITTED };
    }
    const password = passwordOf(user);
    let changed = "";
    if (action === "lock") {
      changed = password.startsWith("!") ? password : `!${password}`;
    } else if (action === "unlock") {
      if (password === LOCKED_PASSWORD) {
        stderr(
          `${name}: unlocking the password would result in a passwordless account.\n` +
            "You should set a password with usermod -p to unlock the password of this account.\n",
        );
        return { exitStatus: UNEXPECTED_FAILURE };
      }
      changed = password.replace(/^!/u, "");
    }
    if (!has("quiet")) {
      stdout(`${name}: password changed.\n`);
    }
    return withPassword(invocation, { ...user, password: changed });
  },
});

function withPassword(context: CommandContext, user: User): CommandResult {
  const { world, session, clock } = context;
  const now = clock.now();
  const users = withUser(hostOf(world, session), user.name, {
    ...user,
    passwordDay: shadowDay(now),
  });
  return { exitStatus: 0, world: changeAccounts(world, session, { users }, now) };
}

/** Asks for the passwords; other users than root give their current one first, if they have one. */
export function changePassword(
  context: CommandContext,
  user: User,
  isQuiet = false,
): CommandResult {
  const { world, session, clock, name, stdout, stderr } = context;
  try {
    const field = passwordOf(user);
    let current: string | undefined;
    if (session.credentials.uid !== 0) {
      if (!isQuiet) {
        stdout(`Changing password for ${user.name}.\n`);
      }
      if (field !== "") {
        current = askLine(context, "Current password: ", true);
        if (current === undefined || !isPassword(current, field)) {
          return unchanged(context);
        }
      }
    }
    const password = askNewPassword(context, current);
    if (password === undefined) {
      return unchanged(context);
    }
    stderr(`${name}: password updated successfully\n`);
    return withPassword(context, {
      ...user,
      password: hashPassword(password, user.name, clock.now()),
    });
  } catch (failure) {
    if (failure instanceof UnansweredQuestion) {
      return unansweredStop(world);
    }
    throw failure;
  }
}

function unchanged({ name, stderr }: CommandContext): CommandResult {
  stderr(`${name}: Authentication token manipulation error\n${name}: password unchanged\n`);
  return { exitStatus: PAM_ERROR };
}
