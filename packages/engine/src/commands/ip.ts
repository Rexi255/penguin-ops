// `ip` from iproute2 6.15: shows the addresses, links, routes and neighbours of the host. Objects
// and commands may be shortened to any beginning (`ip a s`). A normal user may not change
// anything; changes by root are not simulated yet.

import type { RegisteredCommand } from "../command-registry";
import type { CommandContext, CommandResult } from "../interpreter";
import type {
  HostSystem,
  InterfaceAddress,
  Neighbour,
  NetworkInterface,
  Route,
} from "../host-system";
import { isIpv4, NetworkView } from "./network-names";
import { notSimulated } from "./system-options";

const FAILURE = 1;
const KERNEL_ERROR = 2;
const USAGE_ERROR = 255;

const USAGE = `Usage: ip [ OPTIONS ] OBJECT { COMMAND | help }
       ip [ -force ] -batch filename
where  OBJECT := { address | addrlabel | fou | help | ila | ioam | l2tp | link |
                   macsec | maddress | monitor | mptcp | mroute | mrule |
                   neighbor | neighbour | netconf | netns | nexthop | ntable |
                   ntbl | route | rule | sr | stats | tap | tcpmetrics |
                   token | tunnel | tuntap | vrf | xfrm }
       OPTIONS := { -V[ersion] | -s[tatistics] | -d[etails] | -r[esolve] |
                    -h[uman-readable] | -iec | -j[son] | -p[retty] |
                    -f[amily] { inet | inet6 | mpls | bridge | link } |
                    -4 | -6 | -M | -B | -0 |
                    -l[oops] { maximum-addr-flush-attempts } | -echo | -br[ief] |
                    -o[neline] | -t[imestamp] | -ts[hort] | -b[atch] [filename] |
                    -rc[vbuf] [size] | -n[etns] name | -N[umeric] | -a[ll] |
                    -c[olor]}
`;

/** The objects in the order in which `ip` compares an abbreviation with them. */
const OBJECTS = [
  ...["address", "addrlabel", "maddress", "route", "rule", "neighbor", "neighbour", "ntable"],
  ...["ntbl", "link", "l2tp", "fou", "ila", "macsec", "tunnel", "tunl", "tuntap", "tap", "token"],
  ...["tcpmetrics", "monitor", "xfrm", "mroute", "mrule", "netns", "netconf", "vrf", "sr"],
  ...["nexthop", "mptcp", "ioam", "help", "stats"],
];

/** The commands that change something, by object. */
const CHANGES: ReadonlyMap<string, readonly string[]> = new Map([
  ["address", ["add", "change", "replace", "delete"]],
  ["link", ["add", "set", "change", "replace", "delete"]],
  ["route", ["add", "change", "replace", "append", "prepend", "delete"]],
  ["neighbor", ["add", "change", "replace", "delete"]],
]);

/** Commands that exist but are not simulated. */
const OTHER_COMMANDS: readonly string[] = [
  ...["flush", "save", "restore", "showdump", "help", "property", "afstats", "xstats"],
];

type Family = "inet" | "inet6";

/** What the options before the object ask for. */
interface IpOptions {
  readonly family: Family | undefined;
  readonly brief: boolean;
}

export const ip: RegisteredCommand = { name: "ip", run: runIp };

/** Whether `word` is a beginning of `full`, like iproute2's `matches`. */
function abbreviates(word: string, full: string): boolean {
  return word !== "" && full.startsWith(word);
}

function runIp(context: CommandContext): CommandResult {
  const { args, stderr } = context;
  let family: Family | undefined;
  let brief = false;
  let index = 0;
  for (; index < args.length; index++) {
    const word = args[index] ?? "";
    if (!word.startsWith("-") || word === "-") {
      break;
    }
    const option = word.startsWith("--") ? word.slice(1) : word;
    if (option === "-4") {
      family = "inet";
    } else if (option === "-6") {
      family = "inet6";
    } else if (abbreviates(option, "-brief") && option.length > 2) {
      brief = true;
    } else if (abbreviates(option, "-family") && option.length > 1) {
      index++;
      const value = args[index];
      if (value !== "inet" && value !== "inet6") {
        return notSimulated(`${word} ${value ?? ""}`);
      }
      family = value;
    } else if (/^-c(?:o(?:l(?:or?)?)?)?(?:=(?:auto|always|never))?$/u.test(option)) {
      // The game's output has no colours.
      continue;
    } else if (/^-(?:[VsdrhjpMB0lotbnNa]|iec|echo|rc|ts)/u.test(option)) {
      return notSimulated(word);
    } else {
      stderr(`Option "${word}" is unknown, try "ip -help".\n`);
      return { exitStatus: USAGE_ERROR };
    }
  }
  const [objectWord, commandWord = "show", ...rest] = args.slice(index);
  if (objectWord === undefined) {
    stderr(USAGE);
    return { exitStatus: USAGE_ERROR };
  }
  const object = OBJECTS.find((candidate) => abbreviates(objectWord, candidate));
  if (object === undefined) {
    stderr(`Object "${objectWord}" is unknown, try "ip help".\n`);
    return { exitStatus: FAILURE };
  }
  if (object === "help") {
    stderr(USAGE);
    return { exitStatus: USAGE_ERROR };
  }
  const changes = CHANGES.get(object);
  if (changes === undefined) {
    return notSimulated(objectWord);
  }

  const options: IpOptions = { family, brief };
  const { world, session, clock } = context;
  const view = new NetworkView(world, session, clock.now());
  if (["show", "list", "lst"].some((name) => abbreviates(commandWord, name))) {
    return show(context, object, rest, options, view);
  }
  if (object === "route" && abbreviates(commandWord, "get")) {
    return routeGet(context, rest, view);
  }
  if (changes.some((name) => abbreviates(commandWord, name))) {
    return refuseChange(context, object, rest, view.system);
  }
  if (OTHER_COMMANDS.some((name) => abbreviates(commandWord, name))) {
    return notSimulated(`${objectWord} ${commandWord}`);
  }
  stderr(`Command "${commandWord}" is unknown, try "ip ${object} help".\n`);
  return { exitStatus: USAGE_ERROR };
}

function findInterface(system: HostSystem, name: string): NetworkInterface | undefined {
  return system.network.interfaces.find(
    (device) => device.name === name || device.altNames.includes(name),
  );
}

/** A change needs `CAP_NET_ADMIN`; the device is checked first. */
function refuseChange(
  context: CommandContext,
  object: string,
  args: readonly string[],
  system: HostSystem,
): CommandResult {
  const { session, stderr } = context;
  const position = args.indexOf("dev");
  const device = position >= 0 ? args[position + 1] : object === "link" ? args[0] : undefined;
  if (
    device !== undefined &&
    !args.includes("type") &&
    findInterface(system, device) === undefined
  ) {
    stderr(`Cannot find device "${device}"\n`);
    return { exitStatus: FAILURE };
  }
  if (session.credentials.uid === 0) {
    return notSimulated(context.args.join(" "));
  }
  stderr("RTNETLINK answers: Operation not permitted\n");
  return { exitStatus: KERNEL_ERROR };
}

function show(
  context: CommandContext,
  object: string,
  args: readonly string[],
  options: IpOptions,
  view: NetworkView,
): CommandResult {
  const { stdout, stderr, args: all } = context;
  const { system } = view;
  let device: string | undefined;
  let onlyUp = false;
  for (let index = 0; index < args.length; index++) {
    const word = args[index] ?? "";
    if (word === "up" && object !== "route") {
      onlyUp = true;
    } else if (word === "dev") {
      index++;
      device = args[index];
      if (device === undefined) {
        stderr('Command line is not complete. Try option "help"\n');
        return { exitStatus: USAGE_ERROR };
      }
    } else if (
      device === undefined &&
      (object === "address" || object === "link") &&
      !["type", "scope", "to", "label", "master", "vrf", "group", "dynamic"].includes(word)
    ) {
      device = word;
    } else {
      return notSimulated(all.join(" "));
    }
  }
  if (device !== undefined && findInterface(system, device) === undefined) {
    const isRoute = object === "route" || object === "neighbor";
    stderr(isRoute ? `Cannot find device "${device}"\n` : `Device "${device}" does not exist.\n`);
    return { exitStatus: FAILURE };
  }
  const name = device === undefined ? undefined : findInterface(system, device)?.name;
  const { interfaces, routes, neighbours } = system.network;
  const devices = interfaces.filter(
    (candidate) =>
      (name === undefined || candidate.name === name) &&
      (!onlyUp || candidate.flags.includes("UP")),
  );
  const uptime = Math.floor((context.clock.now() - system.bootTime) / 1000);
  switch (object) {
    case "address":
      stdout(devices.map((candidate) => addressText(candidate, options, uptime)).join(""));
      break;
    case "link":
      stdout(devices.map((candidate) => linkText(candidate, options.brief)).join(""));
      break;
    case "route":
      stdout(
        routes
          .filter((route) => route.family === (options.family ?? "inet"))
          .filter((route) => name === undefined || route.device === name)
          .map((route) => routeText(route, name))
          .join(""),
      );
      break;
    default:
      stdout(
        neighbours
          .filter((neighbour) => name === undefined || neighbour.device === name)
          .filter(
            ({ address }) => options.family === undefined || familyOf(address) === options.family,
          )
          .map((neighbour) => neighbourText(neighbour, options.brief, name))
          .join(""),
      );
  }
  return { exitStatus: 0 };
}

function familyOf(address: string): Family {
  return isIpv4(address) ? "inet" : "inet6";
}

function briefStart(device: NetworkInterface): string {
  return `${device.name.padEnd(16)} ${device.state.padEnd(14)} `;
}

function headLine(device: NetworkInterface, mode: string): string {
  return (
    `${String(device.index)}: ${device.name}: <${device.flags.join(",")}> mtu ${String(device.mtu)} ` +
    `qdisc ${device.queue} state ${device.state} ${mode}group default qlen 1000\n`
  );
}

function hardwareLines(device: NetworkInterface): string {
  const names = device.altNames.map((name) => `    altname ${name}\n`).join("");
  return `    link/${device.kind} ${device.mac} brd ${device.broadcastMac}\n${names}`;
}

function linkText(device: NetworkInterface, brief: boolean): string {
  return brief
    ? `${briefStart(device)}${device.mac} <${device.flags.join(",")}> \n`
    : headLine(device, "mode DEFAULT ") + hardwareLines(device);
}

function addressText(device: NetworkInterface, options: IpOptions, uptime: number): string {
  const addresses = device.addresses.filter(
    ({ family }) => options.family === undefined || family === options.family,
  );
  if (options.family !== undefined && addresses.length === 0) {
    return "";
  }
  if (options.brief) {
    const list = addresses.map(({ address, prefix }) => `${address}/${String(prefix)} `).join("");
    return `${briefStart(device)}${list}\n`;
  }
  return (
    headLine(device, "") +
    (options.family === undefined ? hardwareLines(device) : "") +
    addresses.map((address) => addressLines(address, device, uptime)).join("")
  );
}

function addressLines(address: InterfaceAddress, device: NetworkInterface, uptime: number): string {
  const broadcast = address.broadcast === undefined ? "" : ` brd ${address.broadcast}`;
  const flags = address.flags.map((flag) => ` ${flag}`).join("");
  // An IPv4 address ends with its label, the interface name.
  const label = address.family === "inet" ? device.name : "";
  // The DHCP client renews the lease after half of its time.
  const { leaseSeconds } = address;
  const rest =
    leaseSeconds === undefined
      ? "forever"
      : `${String(leaseSeconds - (uptime % Math.floor(leaseSeconds / 2)))}sec`;
  return (
    `    ${address.family} ${address.address}/${String(address.prefix)}${broadcast} ` +
    `scope ${address.scope}${flags} ${label}\n` +
    `       valid_lft ${rest} preferred_lft ${rest}\n`
  );
}

/** One route; the device is left out if the player asked for only this one. */
function routeText(route: Route, onlyDevice: string | undefined): string {
  const parts = [
    route.destination,
    ...(route.gateway === undefined ? [] : [`via ${route.gateway}`]),
    ...(onlyDevice === undefined ? [`dev ${route.device}`] : []),
    `proto ${route.protocol}`,
    ...(route.scope === undefined ? [] : [`scope ${route.scope}`]),
    ...(route.source === undefined ? [] : [`src ${route.source}`]),
    ...(route.metric === undefined ? [] : [`metric ${String(route.metric)}`]),
    ...(route.family === "inet6" ? ["pref medium"] : []),
  ];
  return `${parts.join(" ")}${route.family === "inet6" ? "" : " "}\n`;
}

function neighbourText(
  { address, device, mac, state }: Neighbour,
  brief: boolean,
  onlyDevice: string | undefined,
): string {
  if (brief) {
    return `${address.padEnd(39)} ${device.padEnd(16)} ${mac ?? ""} \n`;
  }
  const deviceText = onlyDevice === undefined ? ` dev ${device}` : "";
  return `${address}${deviceText}${mac === undefined ? "" : ` lladdr ${mac}`} ${state} \n`;
}

/** `ip route get ADDRESS`: the route the kernel would take. */
function routeGet(
  context: CommandContext,
  args: readonly string[],
  view: NetworkView,
): CommandResult {
  const { stdout, stderr, session } = context;
  const [address, ...rest] = args;
  if (address === undefined) {
    stderr("need at least a destination address\n");
    return { exitStatus: USAGE_ERROR };
  }
  if (rest.length > 0) {
    return notSimulated(rest.join(" "));
  }
  if (!isIpv4(address)) {
    stderr(`Error: any valid prefix is expected rather than "${address}".\n`);
    return { exitStatus: FAILURE };
  }
  const uid = `uid ${String(session.credentials.uid)} \n    cache`;
  if (view.isLocal(address)) {
    stdout(`local ${address} dev lo src ${address} ${uid} <local> \n`);
    return { exitStatus: 0 };
  }
  const route = view.routeTo(address);
  if (route === undefined) {
    stderr("RTNETLINK answers: Network is unreachable\n");
    return { exitStatus: KERNEL_ERROR };
  }
  const gateway = route.gateway === undefined ? "" : ` via ${route.gateway}`;
  const source = route.source ?? view.ownAddress() ?? "";
  stdout(`${address}${gateway} dev ${route.device} src ${source} ${uid} \n`);
  return { exitStatus: 0 };
}
