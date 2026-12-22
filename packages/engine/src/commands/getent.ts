// The command `getent` of glibc 2.41: looks entries up in the databases of the system. The game
// has `passwd`, `group` and `hosts`; `hosts` reads `/etc/hosts` and then asks the DNS server.

import { hostOf } from "../fs-tree";
import { type NetworkHost, sessionSystem } from "../host-system";
import type { Group, User } from "../world";
import { hostsFile } from "./hostname";
import { defineUsageCommand, flag, withValue } from "./system-options";

const USAGE_ERROR = 64;
const WRONG_ARGUMENTS = 1;
const KEY_NOT_FOUND = 2;

const TRY_HELP = "Try `getent --help' or `getent --usage' for more information.\n";

/** The databases of the real command that the game does not have. */
const OTHER_DATABASES: ReadonlySet<string> = new Set([
  "ahosts",
  "ahostsv4",
  "ahostsv6",
  "aliases",
  "ethers",
  "gshadow",
  "initgroups",
  "netgroup",
  "networks",
  "protocols",
  "rpc",
  "services",
  "shadow",
]);

/** A line of `/etc/passwd`; only root has a full name. */
function passwdLine({ name, uid, gid, home, shell }: User): string {
  const fullName = uid === 0 ? "root" : "";
  return `${name}:x:${String(uid)}:${String(gid)}:${fullName}:${home}:${shell}\n`;
}

/** A line of `/etc/group`. */
function groupLine({ name, gid, members }: Group): string {
  return `${name}:x:${String(gid)}:${members.join(",")}\n`;
}

function hostsLine(address: string, names: readonly string[]): string {
  return `${address.padEnd(15)} ${names.join(" ")}\n`;
}

/** The entry that a name or an address has in the DNS. */
function dnsLine(hosts: readonly NetworkHost[], key: string): string | undefined {
  const byAddress = hosts.find(({ address, address6 }) => key === address || key === address6);
  if (byAddress !== undefined) {
    const name = byAddress.reverseName ?? byAddress.names[0];
    return name === undefined ? undefined : hostsLine(key, [name]);
  }
  const host = hosts.find(({ names }) => names.includes(key));
  return host === undefined ? undefined : hostsLine(host.address6 ?? host.address, [key]);
}

export const getent = defineUsageCommand<"service" | "no-idn" | "help" | "usage" | "version">({
  name: "getent",
  options: [
    flag("no-idn", "i"),
    withValue("service", "s"),
    flag("help", "?"),
    flag("usage", undefined),
    flag("version", "V"),
  ],
  simulated: ["no-idn"],
  usageErrorStatus: USAGE_ERROR,
  usage: () => TRY_HELP,
  run: ({ world, session, clock, name, operands, stdout, stderr }) => {
    const [database, ...keys] = operands;
    const host = hostOf(world, session);
    let list: readonly string[];
    let find: (key: string) => string | undefined;
    const isId = (key: string): boolean => /^\d+$/u.test(key);
    switch (database) {
      case undefined:
        stderr(`${name}: wrong number of arguments\n${TRY_HELP}`);
        return { exitStatus: WRONG_ARGUMENTS };
      case "passwd":
        list = host.users.map(passwdLine);
        find = (key) => {
          const user = host.users.find((candidate) =>
            isId(key) ? candidate.uid === Number(key) : candidate.name === key,
          );
          return user === undefined ? undefined : passwdLine(user);
        };
        break;
      case "group":
        list = host.groups.map(groupLine);
        find = (key) => {
          const group = host.groups.find((candidate) =>
            isId(key) ? candidate.gid === Number(key) : candidate.name === key,
          );
          return group === undefined ? undefined : groupLine(group);
        };
        break;
      case "hosts": {
        const entries = hostsFile(world, session);
        // The list only has IPv4 addresses, and glibc turns `::1` into one.
        list = entries
          .map(({ address, names }) => ({
            address: address === "::1" ? "127.0.0.1" : address,
            names,
          }))
          .filter(({ address }) => !address.includes(":"))
          .map(({ address, names }) => hostsLine(address, names));
        find = (key) => {
          const found = entries.filter(
            ({ address, names }) => address === key || names.includes(key),
          );
          // IPv6 comes first.
          const entry = found.find(({ address }) => address.includes(":")) ?? found[0];
          return entry === undefined
            ? dnsLine(sessionSystem(world, session, clock.now()).network.hosts, key)
            : hostsLine(entry.address, entry.names);
        };
        break;
      }
      default:
        if (OTHER_DATABASES.has(database)) {
          return { stop: { key: "option-not-simulated", option: database } };
        }
        stderr(`Unknown database: ${database}\n${TRY_HELP}`);
        return { exitStatus: WRONG_ARGUMENTS };
    }
    if (keys.length === 0) {
      stdout(list.join(""));
      return { exitStatus: 0 };
    }
    const lines = keys.map((key) => find(key));
    stdout(lines.map((line) => line ?? "").join(""));
    return { exitStatus: lines.includes(undefined) ? KEY_NOT_FOUND : 0 };
  },
});
