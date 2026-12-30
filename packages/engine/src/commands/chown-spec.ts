// Owners and groups as gnulib's `parse_user_spec` reads them, for `chown`, `chgrp` and `install`:
// names or numeric IDs in the forms OWNER, OWNER:GROUP, OWNER: (with the owner's login group) and
// :GROUP.

import { type Gid, MAX_ID, toGid, toUid, type Uid } from "../ids";
import { findGroup, findGroupByGid, findUser, type Host } from "../world";

/** What a text names; a missing owner or group stays as it is. */
export interface OwnerSpec {
  readonly owner: Uid | undefined;
  readonly group: Gid | undefined;
  /** The names for messages: as written, or the name of the login group. */
  readonly ownerLabel: string | undefined;
  readonly groupLabel: string | undefined;
}

export type OwnerSpecResult =
  | { readonly ok: true; readonly spec: OwnerSpec; readonly dotWarning: boolean }
  | { readonly ok: false; readonly error: "invalid user" | "invalid group" | "invalid spec" };

/** Reads OWNER[:[GROUP]] or :GROUP on `host`. */
export function parseOwnerSpec(host: Host, text: string): OwnerSpecResult {
  const colon = text.indexOf(":");
  const parsed = parseSpec(host, text, colon);
  if (parsed.ok || colon !== -1 || !text.includes(".")) {
    return parsed;
  }
  // The obsolete separator `.` still works with a warning.
  const withDot = parseSpec(host, text, text.indexOf("."));
  return withDot.ok ? { ...withDot, dotWarning: true } : parsed;
}

function parseSpec(host: Host, text: string, separator: number): OwnerSpecResult {
  const ownerText = separator === -1 ? text : text.slice(0, separator);
  const groupText = separator === -1 ? "" : text.slice(separator + 1);
  let owner: Uid | undefined;
  let group: Gid | undefined;
  let groupLabel: string | undefined;
  if (ownerText !== "") {
    const user = ownerText.startsWith("+") ? undefined : findUser(host, ownerText);
    const id = numericId(ownerText);
    if (user === undefined && separator !== -1 && groupText === "") {
      // `1234:` and `nobody:` have no login group; gnulib checks that before the name.
      return { ok: false, error: "invalid spec" };
    }
    if (user === undefined && id === undefined) {
      return { ok: false, error: "invalid user" };
    }
    owner = user?.uid ?? toUid(id ?? 0);
    if (user !== undefined && separator !== -1 && groupText === "") {
      group = user.gid;
      groupLabel = findGroupByGid(host, user.gid)?.name ?? String(user.gid);
    }
  }
  if (groupText !== "") {
    group = parseGroup(host, groupText);
    groupLabel = groupText;
    if (group === undefined) {
      return { ok: false, error: "invalid group" };
    }
  }
  const spec: OwnerSpec = {
    owner,
    group,
    ownerLabel: ownerText === "" ? undefined : ownerText,
    groupLabel,
  };
  return { ok: true, spec, dotWarning: false };
}

/** The user called `text`, or with the UID `text`. */
export function parseOwner(host: Host, text: string): Uid | undefined {
  const id = numericId(text);
  return findUser(host, text)?.uid ?? (id === undefined ? undefined : toUid(id));
}

/** The group called `text`, or with the GID `text`. */
export function parseGroup(host: Host, text: string): Gid | undefined {
  const found = text.startsWith("+") ? undefined : findGroup(host, text);
  const id = numericId(text);
  return found?.gid ?? (id === undefined ? undefined : toGid(id));
}

function numericId(text: string): number | undefined {
  const id = /^\+?\d+$/u.test(text) ? Number(text) : Number.NaN;
  return id <= MAX_ID ? id : undefined;
}
