// The coreutils command `chgrp` 9.7: changes the group of files. It is `chown :GROUP` with messages
// of its own; see `chown-files.ts`.

import { defineCommand } from "../command-registry";
import { hostOf } from "../fs-tree";
import { localeQuote } from "../quote";
import { CHOWN_OPTIONS, CHOWN_SIMULATED, FAILURE, runChown } from "./chown-files";
import { type OwnerSpec, parseGroup } from "./chown-spec";
import { groupName } from "./file-details";

export const chgrp = defineCommand({
  name: "chgrp",
  options: CHOWN_OPTIONS,
  simulated: CHOWN_SIMULATED,
  usageErrorStatus: FAILURE,
  run: (invocation) => {
    const host = hostOf(invocation.world, invocation.session);
    const readSpec = (text: string): OwnerSpec | string => {
      const group = text === "" ? undefined : parseGroup(host, text);
      if (text !== "" && group === undefined) {
        return `invalid group: ${localeQuote(text)}`;
      }
      const groupLabel = text === "" ? undefined : text;
      return { owner: undefined, group, ownerLabel: undefined, groupLabel };
    };
    return runChown(invocation, readSpec, (status) => ({
      owner: undefined,
      group: status.group,
      ownerLabel: undefined,
      groupLabel: groupName(host, status) ?? String(status.group),
    }));
  },
});
