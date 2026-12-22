// The coreutils commands `id` and `groups` 9.7: the user and group IDs of the session, or of the
// users that the operands name. The session keeps the groups it got at login; for a named user
// the current list of groups counts, so the two differ after `usermod`.

import { defineCommand } from "../command-registry";
import { hostOf } from "../fs-tree";
import type { Gid, Uid } from "../ids";
import { localeQuote } from "../quote";
import type { Session } from "../session";
import { findGroupByGid, findUser, findUserByUid, groupIdsOf, type Host } from "../world";

const FAILURE = 1;

interface Identity {
  readonly uid: Uid;
  readonly gid: Gid;
  /** All groups, the primary one first. */
  readonly groups: readonly Gid[];
}

/** The session's own identity; the kernel keeps the supplementary groups sorted by ID. */
function sessionIdentity({ credentials: { uid, gid, groups } }: Session): Identity {
  const others = groups.filter((group) => group !== gid).sort((a, b) => a - b);
  return { uid, gid, groups: [gid, ...others] };
}

/** The identity of the user with the name or, with `byId`, the number `text`. */
function userIdentity(host: Host, text: string, byId: boolean): Identity | undefined {
  const user =
    findUser(host, text) ??
    (byId && /^\+?\d+$/u.test(text)
      ? host.users.find(({ uid }) => uid === Number(text))
      : undefined);
  return user === undefined
    ? undefined
    : { uid: user.uid, gid: user.gid, groups: groupIdsOf(host, user) };
}

export const id = defineCommand({
  name: "id",
  options: [
    { id: "ignored", short: "a", argument: "none" },
    { id: "context", short: "Z", long: "context", argument: "none" },
    { id: "group", short: "g", long: "group", argument: "none" },
    { id: "groups", short: "G", long: "groups", argument: "none" },
    { id: "name", short: "n", long: "name", argument: "none" },
    { id: "real", short: "r", long: "real", argument: "none" },
    { id: "user", short: "u", long: "user", argument: "none" },
    { id: "zero", short: "z", long: "zero", argument: "none" },
    { id: "help", long: "help", argument: "none" },
    { id: "version", long: "version", argument: "none" },
  ],
  simulated: ["ignored", "group", "groups", "name", "real", "user", "zero"],
  usageErrorStatus: FAILURE,
  run: ({ world, session, name, options, operands, stdout, stderr }) => {
    const host = hostOf(world, session);
    const wanted = new Set<string>(options.map((option) => option.id));
    const choices = ["user", "group", "groups"].filter((choice) => wanted.has(choice));
    const [choice] = choices;
    const usesNames = wanted.has("name");
    const problem =
      choices.length > 1
        ? 'cannot print "only" of more than one choice'
        : choice !== undefined
          ? undefined
          : usesNames || wanted.has("real")
            ? "cannot print only names or real IDs in default format"
            : wanted.has("zero")
              ? "option --zero not permitted in default format"
              : undefined;
    if (problem !== undefined) {
      stderr(`${name}: ${problem}\n`);
      return { exitStatus: FAILURE };
    }

    let exitStatus = 0;
    const userText = (uid: Uid): string => {
      const user = findUserByUid(host, uid);
      if (usesNames && user === undefined) {
        stderr(`${name}: cannot find name for user ID ${String(uid)}\n`);
        exitStatus = FAILURE;
      }
      return usesNames && user !== undefined ? user.name : String(uid);
    };
    const groupText = (gid: Gid): string => {
      const group = findGroupByGid(host, gid);
      if (usesNames && group === undefined) {
        stderr(`${name}: cannot find name for group ID ${String(gid)}\n`);
        exitStatus = FAILURE;
      }
      return usesNames && group !== undefined ? group.name : String(gid);
    };
    const withName = (number: number, found: { readonly name: string } | undefined): string =>
      found === undefined ? String(number) : `${String(number)}(${found.name})`;
    const groupWithName = (gid: Gid): string => withName(gid, findGroupByGid(host, gid));

    const write = (identity: Identity): void => {
      const { uid, gid, groups } = identity;
      switch (choice) {
        case undefined:
          stdout(
            `uid=${withName(uid, findUserByUid(host, uid))} gid=${groupWithName(gid)} ` +
              `groups=${groups.map(groupWithName).join(",")}\n`,
          );
          return;
        case "groups": {
          // With `-z`, several users end their lists with one NUL more.
          const separator = wanted.has("zero") ? "\0" : " ";
          const end = wanted.has("zero") ? (operands.length > 1 ? "\0\0" : "\0") : "\n";
          stdout(groups.map(groupText).join(separator) + end);
          return;
        }
        default:
          stdout(
            (choice === "user" ? userText(uid) : groupText(gid)) +
              (wanted.has("zero") ? "\0" : "\n"),
          );
      }
    };

    if (operands.length === 0) {
      write(sessionIdentity(session));
    }
    for (const operand of operands) {
      const identity = userIdentity(host, operand, true);
      if (identity === undefined) {
        stderr(`${name}: ${localeQuote(operand)}: no such user\n`);
        exitStatus = FAILURE;
      } else {
        write(identity);
      }
    }
    return { exitStatus };
  },
});

export const groups = defineCommand({
  name: "groups",
  options: [
    { id: "help", long: "help", argument: "none" },
    { id: "version", long: "version", argument: "none" },
  ],
  simulated: [],
  usageErrorStatus: FAILURE,
  run: ({ world, session, name, operands, stdout, stderr }) => {
    const host = hostOf(world, session);
    let exitStatus = 0;
    const names = (identity: Identity): string =>
      identity.groups
        .map((gid) => {
          const group = findGroupByGid(host, gid);
          if (group === undefined) {
            stderr(`${name}: cannot find name for group ID ${String(gid)}\n`);
            exitStatus = FAILURE;
          }
          return group?.name ?? String(gid);
        })
        .join(" ");
    if (operands.length === 0) {
      stdout(`${names(sessionIdentity(session))}\n`);
    }
    for (const operand of operands) {
      const identity = userIdentity(host, operand, false);
      if (identity === undefined) {
        stderr(`${name}: ${localeQuote(operand)}: no such user\n`);
        exitStatus = FAILURE;
      } else {
        stdout(`${operand} : ${names(identity)}\n`);
      }
    }
    return { exitStatus };
  },
});
