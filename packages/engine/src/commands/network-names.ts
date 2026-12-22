// How the network commands find a host: names go through `/etc/hosts`, the other hosts of the
// world and the DNS server of the model, in the order of Debian's `/etc/nsswitch.conf`; addresses
// lead to what the network of the model says about them. `ping`, `traceroute`, `host` and
// `nslookup` share it.

import { hostOf } from "../fs-tree";
import { type HostSystem, type NetworkHost, type RouterHop, systemOf } from "../host-system";
import { nodeAtCanonicalPath } from "../lookup";
import type { Session } from "../session";
import type { Host, World } from "../world";

/** A name with the address it stands for. */
export interface ResolvedHost {
  readonly address: string;
  /** The IPv6 address that comes first for local names (`::1`). */
  readonly address6?: string;
}

/** What happens to a packet to an address. */
export type Reachability =
  | { readonly kind: "answers"; readonly roundTrip: number; readonly ttl: number }
  /** Packets leave, but nothing comes back. */
  | { readonly kind: "silent" }
  /** Nobody in the own network has the address: no answer to ARP. */
  | { readonly kind: "host-unreachable" }
  /** No route leads to the address. */
  | { readonly kind: "network-unreachable" };

/** The network as the session's host sees it. */
export class NetworkView {
  readonly host: Host;
  readonly system: HostSystem;

  constructor(
    private readonly world: World,
    session: Session,
    private readonly now: number,
  ) {
    this.host = hostOf(world, session);
    this.system = systemOf(this.host, now);
  }

  /** getaddrinfo(3): `/etc/hosts` first, then DNS. */
  resolve(name: string): ResolvedHost | undefined {
    if (isIpv4(name)) {
      return { address: normalizeIpv4(name) };
    }
    const lower = name.toLowerCase().replace(/\.$/u, "");
    const lines = this.hostsFile().filter(({ names }) => names.includes(lower));
    const address = lines.find((line) => isIpv4(line.address))?.address;
    const address6 = lines.find((line) => line.address === "::1")?.address;
    if (address !== undefined) {
      return { address, ...(address6 === undefined ? {} : { address6 }) };
    }
    if (lower === "localhost") {
      return { address: "127.0.0.1" };
    }
    if (lower === this.host.name) {
      return { address: this.ownAddress() ?? "127.0.0.2" };
    }
    const found = this.queryDns(lower);
    return found === undefined ? undefined : { address: found.entry.address };
  }

  /** The DNS server's answer for `name`, also with the search domain added. */
  queryDns(name: string): { readonly name: string; readonly entry: NetworkHost } | undefined {
    const { nameServer, searchDomain } = this.system.network;
    if (nameServer === undefined || !this.canSend(nameServer)) {
      return undefined;
    }
    const lower = name.toLowerCase().replace(/\.$/u, "");
    const candidates = [
      lower,
      ...(searchDomain === undefined || lower.includes(".") ? [] : [`${lower}.${searchDomain}`]),
    ];
    for (const candidate of candidates) {
      const entry = this.knownHosts().find(({ names }) => names.includes(candidate));
      if (entry !== undefined && candidate !== "_gateway") {
        return { name: candidate, entry };
      }
    }
    return undefined;
  }

  /** The name of `address`: from `/etc/hosts`, or what a reverse DNS lookup gives. */
  nameOf(address: string): string | undefined {
    const [name] = this.hostsFile().find((line) => line.address === address)?.names ?? [];
    return name ?? this.reverseDns(address);
  }

  /** The name a PTR query for `address` gives. */
  reverseDns(address: string): string | undefined {
    const entry = this.entryAt(address);
    return entry?.reverseName ?? entry?.names[0];
  }

  /** What becomes of a packet to the IPv4 address `address`. */
  reach(address: string): Reachability {
    if (this.isLocal(address)) {
      return { kind: "answers", roundTrip: 0.036, ttl: 64 };
    }
    if (!this.canSend(address)) {
      return { kind: "network-unreachable" };
    }
    const entry = this.entryAt(address);
    if (entry?.roundTrip !== undefined) {
      return { kind: "answers", roundTrip: entry.roundTrip, ttl: entry.ttl };
    }
    const direct = this.routeTo(address)?.gateway === undefined;
    return { kind: entry === undefined && direct ? "host-unreachable" : "silent" };
  }

  /** The routers on the way to `address`. */
  hopsTo(address: string): readonly RouterHop[] {
    const entry = this.entryAt(address);
    if (entry !== undefined || this.isLocal(address)) {
      return entry?.hops ?? [];
    }
    const gateway = this.entryAt(this.routeTo(address)?.gateway ?? "");
    return gateway === undefined
      ? []
      : [{ address: gateway.address, name: "_gateway", roundTrip: gateway.roundTrip ?? 1 }];
  }

  isLocal(address: string): boolean {
    return (
      address.startsWith("127.") ||
      this.system.network.interfaces.some((device) =>
        device.addresses.some((own) => own.address === address),
      )
    );
  }

  /** The route the kernel picks: the one with the longest matching prefix. */
  routeTo(address: string) {
    const devices = this.system.network.interfaces.filter(({ state }) => state !== "DOWN");
    return this.system.network.routes
      .filter(
        (route) => route.family === "inet" && devices.some(({ name }) => name === route.device),
      )
      .filter(({ destination }) => destination === "default" || inNetwork(address, destination))
      .toSorted((a, b) => prefixLength(b.destination) - prefixLength(a.destination))[0];
  }

  /** The first global IPv4 address of the host itself. */
  ownAddress(): string | undefined {
    return ownAddress(this.system);
  }

  private canSend(address: string): boolean {
    return this.isLocal(address) || this.routeTo(address) !== undefined;
  }

  private entryAt(address: string): NetworkHost | undefined {
    return this.knownHosts().find((entry) => entry.address === address);
  }

  /** The hosts of the model, and the other hosts of the world, which are in the same network. */
  private knownHosts(): readonly NetworkHost[] {
    const others = this.world.hosts
      .filter((host) => host.name !== this.host.name)
      .flatMap((host): NetworkHost[] => {
        const address = ownAddress(systemOf(host, this.now));
        return address === undefined
          ? []
          : [{ names: [host.name], address, roundTrip: 0.52, ttl: 64, hops: [] }];
      });
    return [...this.system.network.hosts, ...others];
  }

  private hostsFile(): readonly { readonly address: string; readonly names: readonly string[] }[] {
    const node = nodeAtCanonicalPath(this.host.root, ["etc", "hosts"]);
    const text = node?.kind === "file" ? node.content : "";
    return text.split("\n").flatMap((line) => {
      const [address, ...names] = line.replace(/#.*$/u, "").trim().split(/\s+/u);
      return address === undefined || names.length === 0
        ? []
        : [{ address, names: names.map((name) => name.toLowerCase()) }];
    });
  }
}

function ownAddress(system: HostSystem): string | undefined {
  return system.network.interfaces
    .flatMap((device) => device.addresses)
    .find((address) => address.family === "inet" && address.scope === "global")?.address;
}

export function isIpv4(text: string): boolean {
  const parts = text.split(".");
  return parts.length === 4 && parts.every((part) => /^\d{1,3}$/u.test(part) && Number(part) < 256);
}

function normalizeIpv4(text: string): string {
  return text
    .split(".")
    .map((part) => String(Number(part)))
    .join(".");
}

function ipv4Number(address: string): number {
  return address.split(".").reduce((number, part) => number * 256 + Number(part), 0);
}

function prefixLength(network: string): number {
  return network === "default" ? 0 : Number(network.split("/")[1] ?? "32");
}

/** Whether `address` lies in a network such as `10.20.0.0/16`. */
export function inNetwork(address: string, network: string): boolean {
  const [start = ""] = network.split("/");
  const size = 2 ** (32 - prefixLength(network));
  return Math.floor(ipv4Number(address) / size) === Math.floor(ipv4Number(start) / size);
}

/** A time that varies a little from packet to packet, but always the same way. */
export function variedTime(milliseconds: number, packet: number): number {
  return milliseconds * (1 + (((packet * 7) % 11) - 3) / 60);
}
