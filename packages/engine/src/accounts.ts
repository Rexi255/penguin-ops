// The accounts of a host and their files (ADR 0188). The lists `Host.users` and `Host.groups` are
// what every command uses; `/etc/passwd`, `/etc/group` and `/etc/shadow` are written from them, at
// the start and after each change, so that players can read them like on a real system.

import type { DirectoryNode, FileNode } from "./fs-node";
import { hostOf, withEntry } from "./fs-tree";
import { type Gid, toGid, toUid } from "./ids";
import type { Session } from "./session";
import { findGroup, type Group, type Host, replaceHost, type User, type World } from "./world";

const DAY = 24 * 60 * 60 * 1000;

/** The password field of an account that nobody can log in to with a password. */
export const LOCKED_PASSWORD = "!";

/** The password field of `/etc/shadow`: a hash, empty without a password, or `!` for a lock. */
export function passwordOf(user: User): string {
  return user.password ?? LOCKED_PASSWORD;
}

/** A line of `/etc/passwd`. */
export function passwdLine({ name, uid, gid, fullName, home, shell }: User): string {
  const comment = fullName ?? (uid === 0 ? "root" : "");
  return `${name}:x:${String(uid)}:${String(gid)}:${comment}:${home}:${shell}\n`;
}

/** A line of `/etc/group`. */
export function groupLine({ name, gid, members }: Group): string {
  return `${name}:x:${String(gid)}:${members.join(",")}\n`;
}

/** A line of `/etc/shadow`; `installed` is the day of a password that never changed. */
function shadowLine(user: User, installed: number): string {
  const day = String(user.passwordDay ?? installed);
  return `${user.name}:${passwordOf(user)}:${day}:0:99999:7:::\n`;
}

/** The day of `time` as `/etc/shadow` counts it: days since 1970-01-01. */
export function shadowDay(time: number): number {
  return Math.floor(time / DAY);
}

const PUBLIC_MODE = 0o644;
const SHADOW_MODE = 0o640;

/**
 * Writes the account files of `host` into its `/etc`, or, with `onlyMissing`, those that it does
 * not have yet. A file that exists keeps its owner, group and mode. A host without `/etc` stays as
 * it is.
 */
function writeAccountFiles(host: Host, now: number, onlyMissing: boolean): Host {
  const etc = host.root.entries.get("etc");
  if (etc?.kind !== "directory") {
    return host;
  }
  const root = toGid(0);
  const shadowGroup = findGroup(host, "shadow")?.gid ?? root;
  const installed = shadowDay(host.root.mtime);
  let changed: DirectoryNode = etc;
  const write = (name: string, content: string, mode: number, group: Gid): void => {
    const existing = etc.entries.get(name);
    if (existing !== undefined && (onlyMissing || existing.kind !== "file")) {
      return;
    }
    if (existing?.kind === "file" && existing.content === content) {
      return;
    }
    const file: FileNode =
      existing?.kind === "file"
        ? { ...existing, content, mtime: now }
        : { kind: "file", owner: toUid(0), group, mode, mtime: now, content };
    changed = withEntry(changed, name, file, now);
  };
  write("passwd", host.users.map(passwdLine).join(""), PUBLIC_MODE, root);
  write("group", host.groups.map(groupLine).join(""), PUBLIC_MODE, root);
  const shadow = host.users.map((user) => shadowLine(user, installed)).join("");
  write("shadow", shadow, SHADOW_MODE, shadowGroup);
  return changed === etc
    ? host
    : { ...host, root: withEntry(host.root, "etc", changed, host.root.mtime) };
}

/** Gives every host of `world` the account files that it does not have yet. */
export function withAccountFiles(world: World, now: number): World {
  return { hosts: world.hosts.map((host) => writeAccountFiles(host, now, true)) };
}

/** The lists of accounts that a command changes. */
export interface AccountChange {
  readonly users?: readonly User[];
  readonly groups?: readonly Group[];
}

/** A new world in which the session's host has other accounts, also in its files. */
export function changeAccounts(
  world: World,
  session: Session,
  change: AccountChange,
  now: number,
): World {
  return replaceHost(
    world,
    writeAccountFiles({ ...hostOf(world, session), ...change }, now, false),
  );
}

/** The users of `host` with `changed` in the place of the user called `name`. */
export function withUser(host: Host, name: string, changed: User): readonly User[] {
  return host.users.map((user) => (user.name === name ? changed : user));
}

/** The groups of `host` in which `user` is a member of exactly those that `isMember` says. */
export function withMembership(
  groups: readonly Group[],
  user: string,
  isMember: (group: Group) => boolean,
): readonly Group[] {
  return groups.map((group) => {
    const wanted = isMember(group);
    if (wanted === group.members.includes(user)) {
      return group;
    }
    const others = group.members.filter((member) => member !== user);
    return { ...group, members: wanted ? [...others, user] : others };
  });
}

/** The ranges of `/etc/login.defs`: IDs for people and for the system. */
const REGULAR_IDS = { first: 1000, last: 60000 };
const SYSTEM_IDS = { first: 100, last: 999 };

/**
 * The ID that `useradd` and `groupadd` choose: for people the one after the highest in use, for
 * system accounts the one before the lowest.
 */
export function nextId(used: readonly number[], isSystem: boolean): number {
  const { first, last } = isSystem ? SYSTEM_IDS : REGULAR_IDS;
  const inRange = used.filter((id) => id >= first && id <= last);
  return isSystem ? Math.min(last + 1, ...inRange) - 1 : Math.max(first - 1, ...inRange) + 1;
}
