// The network of the default system: one wired interface in an office network behind a router,
// and a few well-known hosts on the internet. The host's address follows from its name, so the
// hosts of a world have different ones.

import type { Network, NetworkHost, RouterHop } from "./host-system";

const DEVICE = "enp0s31f6";
const ROUTER = "10.20.0.1";
const ROUTER_MAC = "3c:37:12:a4:5e:01";
const FIREFOX_PID = 1246;

/** The routers of the internet provider on the way out. */
const WAY_OUT: readonly RouterHop[] = [
  { address: ROUTER, name: "_gateway", roundTrip: 0.41 },
  { address: "100.64.0.1", roundTrip: 6.2 },
  { roundTrip: 0 },
  { address: "203.0.113.17", roundTrip: 11.8 },
];

const internet = (
  host: Pick<NetworkHost, "names" | "address"> & Partial<NetworkHost>,
): NetworkHost => ({ ttl: 57, roundTrip: 12.4, hops: WAY_OUT, ...host });

const HOSTS: readonly NetworkHost[] = [
  {
    names: ["_gateway"],
    address: ROUTER,
    roundTrip: 0.41,
    ttl: 64,
    hops: [],
  },
  // The printers and the coffee machine of the story (docs/STORY.md) answer too.
  { names: [], address: "10.20.0.41", roundTrip: 0.87, ttl: 64, hops: [] },
  { names: [], address: "10.20.2.50", roundTrip: 0.92, ttl: 64, hops: [] },
  {
    names: [],
    address: "10.0.4.2",
    roundTrip: 1.18,
    ttl: 63,
    hops: [{ address: ROUTER, name: "_gateway", roundTrip: 0.41 }],
  },
  internet({
    names: ["debian.org"],
    address: "130.89.148.77",
    address6: "2001:67c:2564:a119::77",
    reverseName: "klecker-misc.debian.org",
    mailServers: ["10 mailly.debian.org", "10 muffat.debian.org"],
    roundTrip: 17.6,
    ttl: 53,
  }),
  internet({
    names: ["deb.debian.org", "www.debian.org"],
    address: "151.101.2.132",
    address6: "2a04:4e42::644",
  }),
  internet({ names: ["example.com", "www.example.com"], address: "93.184.215.14", ttl: 54 }),
  internet({ names: ["one.one.one.one"], address: "1.1.1.1", address6: "2606:4700:4700::1111" }),
  internet({ names: ["dns.google"], address: "8.8.8.8", address6: "2001:4860:4860::8888" }),
  internet({ names: ["dns9.quad9.net", "dns.quad9.net"], address: "9.9.9.9" }),
];

/** A number from 0 to 2^24 that depends only on `name`. */
function nameHash(name: string): number {
  let hash = 7;
  for (const character of name) {
    hash = (hash * 31 + (character.codePointAt(0) ?? 0)) % 0x1000000;
  }
  return hash;
}

/** The last byte of the host's address: 20 to 199, outside the router and the DHCP reserve. */
function hostNumber(name: string): number {
  return 20 + (nameHash(name) % 180);
}

function hostMac(name: string): string {
  const digits = nameHash(name).toString(16).padStart(6, "0");
  return `8c:16:45:${digits.slice(0, 2)}:${digits.slice(2, 4)}:${digits.slice(4)}`;
}

/** The link-local address that the kernel derives from a MAC address (EUI-64). */
function linkLocalAddress(mac: string): string {
  const bytes = mac.split(":").map((byte) => Number.parseInt(byte, 16));
  const [first = 0, ...rest] = bytes;
  const eui = [first ^ 2, ...rest.slice(0, 2), 0xff, 0xfe, ...rest.slice(2)];
  const groups: string[] = [];
  for (let index = 0; index < eui.length; index += 2) {
    groups.push((((eui[index] ?? 0) << 8) | (eui[index + 1] ?? 0)).toString(16));
  }
  return `fe80::${groups.join(":")}`;
}

/** The network of the host called `name`. */
export function defaultNetwork(name: string): Network {
  const address = `10.20.4.${String(hostNumber(name))}`;
  const mac = hostMac(name);
  const linkLocal = linkLocalAddress(mac);
  return {
    interfaces: [
      {
        index: 1,
        name: "lo",
        kind: "loopback",
        mac: "00:00:00:00:00:00",
        broadcastMac: "00:00:00:00:00:00",
        mtu: 65_536,
        queue: "noqueue",
        flags: ["LOOPBACK", "UP", "LOWER_UP"],
        state: "UNKNOWN",
        altNames: [],
        addresses: [
          { family: "inet", address: "127.0.0.1", prefix: 8, scope: "host", flags: [] },
          { family: "inet6", address: "::1", prefix: 128, scope: "host", flags: ["noprefixroute"] },
        ],
      },
      {
        index: 2,
        name: DEVICE,
        kind: "ether",
        mac,
        broadcastMac: "ff:ff:ff:ff:ff:ff",
        mtu: 1500,
        queue: "fq_codel",
        flags: ["BROADCAST", "MULTICAST", "UP", "LOWER_UP"],
        state: "UP",
        altNames: [`enx${mac.replaceAll(":", "")}`],
        addresses: [
          {
            family: "inet",
            address,
            prefix: 16,
            broadcast: "10.20.255.255",
            scope: "global",
            flags: ["dynamic", "noprefixroute"],
            leaseSeconds: 86_400,
          },
          {
            family: "inet6",
            address: linkLocal,
            prefix: 64,
            scope: "link",
            flags: ["noprefixroute"],
          },
        ],
      },
    ],
    routes: [
      {
        family: "inet",
        destination: "default",
        gateway: ROUTER,
        device: DEVICE,
        protocol: "dhcp",
        source: address,
        metric: 100,
      },
      {
        family: "inet",
        destination: "10.20.0.0/16",
        device: DEVICE,
        protocol: "kernel",
        scope: "link",
        source: address,
        metric: 100,
      },
      {
        family: "inet6",
        destination: "fe80::/64",
        device: DEVICE,
        protocol: "kernel",
        metric: 1024,
      },
    ],
    neighbours: [{ address: ROUTER, device: DEVICE, mac: ROUTER_MAC, state: "REACHABLE" }],
    sockets: [
      {
        ...{ protocol: "udp", family: "inet", state: "UNCONN", receiveQueue: 0, sendQueue: 0 },
        ...{ address, device: DEVICE, port: 68, descriptor: 27 },
        owner: { unit: "NetworkManager.service" },
      },
      {
        ...{ protocol: "tcp", family: "inet", state: "LISTEN", receiveQueue: 0, sendQueue: 128 },
        ...{ address: "0.0.0.0", port: 22, descriptor: 6 },
        owner: { unit: "ssh.service" },
      },
      {
        ...{ protocol: "tcp", family: "inet6", state: "LISTEN", receiveQueue: 0, sendQueue: 128 },
        ...{ address: "::", port: 22, descriptor: 7 },
        owner: { unit: "ssh.service" },
      },
      {
        ...{ protocol: "tcp", family: "inet", state: "LISTEN", receiveQueue: 0, sendQueue: 4096 },
        ...{ address: "127.0.0.1", port: 631, descriptor: 7 },
        owner: { unit: "cups.service" },
      },
      {
        ...{ protocol: "tcp", family: "inet6", state: "LISTEN", receiveQueue: 0, sendQueue: 4096 },
        ...{ address: "::1", port: 631, descriptor: 6 },
        owner: { unit: "cups.service" },
      },
      {
        ...{ protocol: "tcp", family: "inet", state: "ESTAB", receiveQueue: 0, sendQueue: 0 },
        ...{ address, port: 48_216, peerAddress: "151.101.2.132", peerPort: 443, descriptor: 94 },
        owner: { pid: FIREFOX_PID },
      },
    ],
    nameServer: ROUTER,
    hosts: HOSTS,
  };
}
