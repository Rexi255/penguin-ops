import { describe, expect, test } from "vitest";

import { systemRunner, withTestSystem } from "../host-system-testing";
import { cat } from "./cat";
import { ip } from "./ip";

const run = systemRunner([ip, cat]);
const USER_REFUSED = "RTNETLINK answers: Operation not permitted\n";

const LINK_LINE =
  "2: enp0s31f6: <BROADCAST,MULTICAST,UP,LOWER_UP> mtu 1500 qdisc fq_codel state UP";

const offline = withTestSystem((system) => ({
  ...system,
  network: {
    ...system.network,
    routes: [],
    interfaces: system.network.interfaces.map((device) =>
      device.name === "lo"
        ? device
        : { ...device, state: "DOWN" as const, flags: ["BROADCAST", "MULTICAST"], addresses: [] },
    ),
  },
}));

describe("ip address", () => {
  test("shows every interface with its addresses", () => {
    const { stdout, status } = run("ip a");
    expect(status).toBe(0);
    expect(stdout).toContain(
      "1: lo: <LOOPBACK,UP,LOWER_UP> mtu 65536 qdisc noqueue state UNKNOWN group default qlen 1000\n" +
        "    link/loopback 00:00:00:00:00:00 brd 00:00:00:00:00:00\n" +
        "    inet 127.0.0.1/8 scope host lo\n" +
        "       valid_lft forever preferred_lft forever\n",
    );
    expect(stdout).toContain(`${LINK_LINE} group default qlen 1000\n`);
    expect(stdout).toMatch(
      /\n {4}inet 10\.20\.4\.88\/16 brd 10\.20\.255\.255 scope global dynamic noprefixroute enp0s31f6\n {7}valid_lft \d+sec preferred_lft \d+sec\n/u,
    );
  });

  test.each([
    "ip addr",
    "ip address show",
    "ip addr ls",
    "ip -c a",
    "ip -color=auto a",
    "ip a | cat",
  ])("%s is the same", (input) => {
    expect(run(input).stdout).toBe(run("ip a").stdout);
  });

  test("one interface, one family, only active ones", () => {
    expect(run("ip a show lo").stdout).toBe(run("ip a s dev lo").stdout);
    expect(run("ip -4 a show lo").stdout.split("\n")).toHaveLength(4);
    expect(run("ip -6 a show lo").stdout).toContain("inet6 ::1/128");
    expect(run("ip -f inet a").stdout).toBe(run("ip -4 a").stdout);
    expect(run("ip -6 a", { world: offline }).stdout).not.toContain("enp0s31f6");
    expect(run("ip a show up", { world: offline }).stdout).not.toContain("enp0s31f6");
    expect(run("ip a show enx8c16459a7264").stdout).toContain(LINK_LINE);
  });

  test("@differential -br", () => {
    expect(run("ip -br -4 a").stdout).toBe(
      "lo               UNKNOWN        127.0.0.1/8 \n" +
        "enp0s31f6        UP             10.20.4.88/16 \n",
    );
  });
});

describe("ip link, route and neigh", () => {
  test("ip link", () => {
    expect(run("ip l show enp0s31f6").stdout).toBe(
      `${LINK_LINE} mode DEFAULT group default qlen 1000\n` +
        "    link/ether 8c:16:45:9a:72:64 brd ff:ff:ff:ff:ff:ff\n" +
        "    altname enx8c16459a7264\n",
    );
    expect(run("ip -brief link show lo").stdout).toBe(
      "lo               UNKNOWN        00:00:00:00:00:00 <LOOPBACK,UP,LOWER_UP> \n",
    );
  });

  test("ip route", () => {
    expect(run("ip r").stdout).toBe(
      "default via 10.20.0.1 dev enp0s31f6 proto dhcp src 10.20.4.88 metric 100 \n" +
        "10.20.0.0/16 dev enp0s31f6 proto kernel scope link src 10.20.4.88 metric 100 \n",
    );
    expect(run("ip route show dev lo").stdout).toBe("");
    expect(run("ip -6 route").stdout).toBe(
      "fe80::/64 dev enp0s31f6 proto kernel metric 1024 pref medium\n",
    );
    expect(run("ip r", { world: offline }).stdout).toBe("");
  });

  test("@differential ip route get", () => {
    expect(run("ip r get 8.8.8.8").stdout).toBe(
      "8.8.8.8 via 10.20.0.1 dev enp0s31f6 src 10.20.4.88 uid 1000 \n    cache \n",
    );
    expect(run("ip r get 10.20.4.5").stdout).toBe(
      "10.20.4.5 dev enp0s31f6 src 10.20.4.88 uid 1000 \n    cache \n",
    );
    expect(run("ip r get 127.0.0.1").stdout).toContain("local 127.0.0.1 dev lo");
    expect(run("ip r get 8.8.8.8", { world: offline })).toMatchObject({
      status: 2,
      stderr: "RTNETLINK answers: Network is unreachable\n",
    });
    expect(run("ip r get foo").status).toBe(1);
    expect(run("ip r get").status).toBe(255);
    expect(run("ip r get 8.8.8.8 from 1.1.1.1").notice).toBe("from 1.1.1.1");
  });

  test("ip neigh", () => {
    expect(run("ip n").stdout).toBe(
      "10.20.0.1 dev enp0s31f6 lladdr 3c:37:12:a4:5e:01 REACHABLE \n",
    );
    expect(run("ip neigh show dev enp0s31f6").stdout).toBe(
      "10.20.0.1 lladdr 3c:37:12:a4:5e:01 REACHABLE \n",
    );
    expect(run("ip -6 n").stdout).toBe("");
    expect(run("ip -br n").stdout).toMatch(/^10\.20\.0\.1 +enp0s31f6 +3c:37:12:a4:5e:01 \n$/u);
  });
});

describe("ip errors", () => {
  test.each([
    ["ip a show eth9", 1, 'Device "eth9" does not exist.\n'],
    ["ip r show dev eth9", 1, 'Cannot find device "eth9"\n'],
    ["ip foo", 1, 'Object "foo" is unknown, try "ip help".\n'],
    ["ip a foo", 255, 'Command "foo" is unknown, try "ip address help".\n'],
    ["ip -x a", 255, 'Option "-x" is unknown, try "ip -help".\n'],
    ["ip a show dev", 255, 'Command line is not complete. Try option "help"\n'],
    ["ip addr add 10.0.0.1/8 dev lo", 2, USER_REFUSED],
    ["ip addr add 10.0.0.1/8 dev eth9", 1, 'Cannot find device "eth9"\n'],
    ["ip link set enp0s31f6 down", 2, USER_REFUSED],
    ["ip route del default", 2, USER_REFUSED],
    ["ip link add br0 type bridge", 2, USER_REFUSED],
  ])("@differential %s", (input, status, stderr) => {
    expect(run(input)).toMatchObject({ status, stderr, stdout: "" });
  });

  test("the usage", () => {
    expect(run("ip")).toMatchObject({ status: 255 });
    expect(run("ip").stderr).toMatch(/^Usage: ip \[ OPTIONS \] OBJECT/u);
    expect(run("ip help").stderr).toBe(run("ip").stderr);
  });

  test.each([
    ["ip -s link", "-s"],
    ["ip -f mpls route", "-f mpls"],
    ["ip rule", "rule"],
    ["ip a flush dev lo", "a flush"],
    ["ip a show type bridge", "a show type bridge"],
    ["ip route show default", "route show default"],
  ])("%s is not simulated", (input, option) => {
    expect(run(input).notice).toBe(option);
  });

  test("changes by root are not simulated yet", () => {
    expect(run("ip link set lo down", { user: "root" }).notice).toBe("link set lo down");
  });
});
