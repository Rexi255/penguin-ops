// The command `hostname` 3.25 of Debian: writes the name of the host, and what `/etc/hosts` and
// the network interfaces say about it. Changing the name is only simulated as far as the error
// for users who may not do it.

import { openForReading } from "../fs-read";
import { sessionSystem } from "../host-system";
import type { Session } from "../session";
import type { World } from "../world";
import { defineUsageCommand, flag, withValue } from "./system-options";

const FAILURE = 1;

const USAGE = `Usage: hostname [-b] {hostname|-F file}         set host name (from file)
       hostname [-a|-A|-d|-f|-i|-I|-s|-y]       display formatted name
       hostname                                 display host name

       {yp,nis,}domainname {nisdomain|-F file}  set NIS domain name (from file)
       {yp,nis,}domainname                      display NIS domain name

       dnsdomainname                            display dns domain name

       hostname -V|--version|-h|--help          print info and exit
`;

/** A line of `/etc/hosts`: an address with its names, the canonical one first. */
export interface HostsEntry {
  readonly address: string;
  readonly names: readonly string[];
}

/** The entries of `/etc/hosts`; none if the user cannot read the file. */
export function hostsFile(world: World, session: Session): readonly HostsEntry[] {
  const opened = openForReading(world, session, "/etc/hosts");
  if (!opened.ok || opened.opened.kind !== "file") {
    return [];
  }
  return opened.opened.content.split("\n").flatMap((line) => {
    const [address, ...names] = line
      .replace(/#.*$/u, "")
      .split(/[ \t]+/u)
      .filter((word) => word !== "");
    return address === undefined || names.length === 0 ? [] : [{ address, names }];
  });
}

type HostnameOption =
  | "domain"
  | "boot"
  | "file"
  | "fqdn"
  | "all-fqdns"
  | "help"
  | "ip-address"
  | "all-ip-addresses"
  | "nis"
  | "alias"
  | "short"
  | "version";

export const hostname = defineUsageCommand<HostnameOption>({
  name: "hostname",
  options: [
    flag("domain", "d"),
    flag("boot", "b"),
    withValue("file", "F"),
    flag("fqdn", "f"),
    flag("fqdn", undefined, "long"),
    flag("all-fqdns", "A"),
    flag("help", "h"),
    flag("ip-address", "i"),
    flag("all-ip-addresses", "I"),
    flag("nis", "y"),
    flag("nis", undefined, "yp"),
    flag("alias", "a"),
    flag("short", "s"),
    flag("version", "V"),
  ],
  simulated: ["domain", "fqdn", "ip-address", "all-ip-addresses", "alias", "short"],
  usageErrorStatus: 255,
  usage: () => USAGE,
  run: ({ world, session, clock, name, options, operands, stdout, stderr }) => {
    if (operands.length > 0) {
      if (session.credentials.uid === 0) {
        return { stop: { key: "command-not-simulated" } };
      }
      stderr(`${name}: you must be root to change the host name\n`);
      return { exitStatus: FAILURE };
    }
    const kind = options.at(-1)?.id;
    if (kind === undefined || kind === "short") {
      stdout(`${session.host}\n`);
      return { exitStatus: 0 };
    }
    if (kind === "all-ip-addresses") {
      const { interfaces } = sessionSystem(world, session, clock.now()).network;
      const addresses = interfaces
        .filter((device) => device.state !== "DOWN")
        .flatMap((device) => device.addresses)
        .filter((address) => address.scope === "global");
      stdout(`${addresses.map(({ address }) => `${address} `).join("")}\n`);
      return { exitStatus: 0 };
    }
    // The others look the host's own name up.
    const entries = hostsFile(world, session).filter(({ names }) => names.includes(session.host));
    const [entry] = entries;
    if (entry === undefined) {
      stderr(`${name}: Name or service not known\n`);
      return { exitStatus: FAILURE };
    }
    const [canonical = session.host, ...aliases] = entry.names;
    const dot = canonical.indexOf(".");
    if (kind === "ip-address") {
      stdout(`${entries.map(({ address }) => address).join(" ")}\n`);
    } else if (kind === "alias") {
      stdout(`${aliases.join(" ")}\n`);
    } else if (kind === "domain") {
      stdout(dot === -1 ? "" : `${canonical.slice(dot + 1)}\n`);
    } else {
      stdout(`${canonical}\n`);
    }
    return { exitStatus: 0 };
  },
});
