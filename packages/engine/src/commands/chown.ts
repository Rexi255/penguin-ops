// The coreutils command `chown` 9.7: changes the owner and the group of files. Only root may give a
// file to somebody else; the owner may change the group to one of their own groups. The rules are in
// `changeOwner` (`fs-write.ts`), the walk and the messages in `chown-files.ts`.

import { defineCommand } from "../command-registry";
import { hostOf } from "../fs-tree";
import { localeQuote } from "../quote";
import { CHOWN_OPTIONS, CHOWN_SIMULATED, FAILURE, runChown } from "./chown-files";
import { type OwnerSpec, parseOwnerSpec } from "./chown-spec";
import { groupName, ownerName } from "./file-details";

export const chown = defineCommand({
  name: "chown",
  options: CHOWN_OPTIONS,
  simulated: CHOWN_SIMULATED,
  usageErrorStatus: FAILURE,
  run: (invocation) => {
    const { world, session, name, stderr } = invocation;
    const host = hostOf(world, session);
    const readSpec = (text: string): OwnerSpec | string => {
      const parsed = parseOwnerSpec(host, text);
      if (!parsed.ok) {
        return `${parsed.error}: ${localeQuote(text)}`;
      }
      if (parsed.dotWarning) {
        stderr(`${name}: warning: '.' should be ':': ${localeQuote(text)}\n`);
      }
      const { spec } = parsed;
      // With only a group, chown still speaks of the ownership and writes `:GROUP`.
      return spec.ownerLabel === undefined && spec.groupLabel !== undefined
        ? { ...spec, ownerLabel: "" }
        : spec;
    };
    return runChown(invocation, readSpec, (status) => ({
      owner: status.owner,
      group: status.group,
      ownerLabel: ownerName(host, status) ?? String(status.owner),
      groupLabel: groupName(host, status) ?? String(status.group),
    }));
  },
});
