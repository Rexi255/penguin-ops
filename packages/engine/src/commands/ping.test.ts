import { describe, expect, test } from "vitest";

import { createGameClock } from "../clock";
import { SYSTEM_TEST_NOW, systemRunner, withTestSystem } from "../host-system-testing";
import { buildWorld } from "../world-builder";
import { cat } from "./cat";
import { ping, traceroute } from "./ping";

const run = systemRunner([ping, traceroute, cat]);
const ENDLESS_NOTICE = "endless-command-not-simulated";

const offline = withTestSystem((system) => ({
  ...system,
  network: { ...system.network, routes: [] },
}));

/** A host that is known but does not answer. */
const silent = withTestSystem((system) => ({
  ...system,
  network: {
    ...system.network,
    hosts: [
      ...system.network.hosts,
      { names: ["quiet.example"], address: "10.20.4.50", ttl: 64, hops: [] },
    ],
  },
}));

const user = { name: "alice", uid: 1000 };
const account = {
  groups: [
    { name: "root", gid: 0 },
    { name: "alice", gid: 1000 },
  ],
  users: [{ name: "root", uid: 0 }, user],
};
const twoHosts = buildWorld(
  {
    hosts: [
      { name: "ws01", ...account },
      { name: "srv01", ...account },
    ],
  },
  createGameClock(SYSTEM_TEST_NOW),
);

const withIpv6 = buildWorld(
  {
    hosts: [
      {
        name: "ws01",
        ...account,
        files: { "/etc/hosts": "127.0.0.1 localhost\n::1 localhost ip6-localhost\n" },
      },
    ],
  },
  createGameClock(SYSTEM_TEST_NOW),
);

describe("ping", () => {
  test("a host in the internet", () => {
    const { stdout, status } = run("ping -c 2 debian.org");
    expect(status).toBe(0);
    expect(stdout).toMatch(
      /^PING debian\.org \(130\.89\.148\.77\) 56\(84\) bytes of data\.\n64 bytes from klecker-misc\.debian\.org \(130\.89\.148\.77\): icmp_seq=1 ttl=53 time=[\d.]+ ms\n64 bytes from .* icmp_seq=2 .*\n\n--- debian\.org ping statistics ---\n2 packets transmitted, 2 received, 0% packet loss, time 1001ms\nrtt min\/avg\/max\/mdev = [\d.]+\/[\d.]+\/[\d.]+\/[\d.]+ ms\n$/u,
    );
    expect(run("ping -c 2 debian.org | cat").stdout).toBe(stdout);
  });

  test("options", () => {
    expect(run("ping -n -c1 debian.org").stdout).toContain(
      "64 bytes from 130.89.148.77: icmp_seq=1",
    );
    expect(run("ping -q -c1 debian.org").stdout).not.toContain("icmp_seq");
    expect(run("ping -c1 -s 100 1.1.1.1").stdout).toMatch(
      /^PING 1\.1\.1\.1 \(1\.1\.1\.1\) 100\(128\) bytes of data\.\n108 bytes from 1\.1\.1\.1: /u,
    );
    expect(run("ping -4 -W 1 -i 0.2 -c 3 1.1.1.1").stdout).toContain("time 403ms\n");
    expect(run("ping -qc 5000 1.1.1.1").stdout).toContain("5000 received");
  });

  test("names from /etc/hosts, the own name and other hosts of the world", () => {
    expect(run("ping -c1 localhost").stdout).toMatch(/^PING localhost \(127\.0\.0\.1\)/u);
    expect(run("ping -c1 ws01").status).toBe(0);
    const other = run("ping -c1 srv01", { world: twoHosts });
    expect(other.status).toBe(0);
    expect(other.stdout).toMatch(/^PING srv01 \(10\.20\.4\.\d+\)/u);
    expect(run("ping -c1 localhost", { world: twoHosts }).status).toBe(0);
    expect(run("ping -c1 ws01", { world: twoHosts }).status).toBe(0);
  });

  test("@differential localhost is ::1 if /etc/hosts says so, but not with -4", () => {
    expect(run("ping -c1 localhost", { world: withIpv6 }).stdout).toMatch(
      /^PING localhost \(::1\) 56 data bytes\n64 bytes from localhost \(::1\): icmp_seq=1 /u,
    );
    expect(run("ping -4 -c1 localhost", { world: withIpv6 }).stdout).toMatch(
      /^PING localhost \(127\.0\.0\.1\) 56\(84\) /u,
    );
  });

  test("@differential nobody answers", () => {
    const printer = run("ping -c 2 printer");
    expect(printer.status).toBe(1);
    expect(printer.stdout).toContain(
      "From 10.20.4.88 icmp_seq=2 Destination Host Unreachable\n\n--- printer ping statistics ---\n" +
        "2 packets transmitted, 0 received, +2 errors, 100% packet loss, time 1001ms\npipe 2\n",
    );
    expect(run("ping -qc1 printer").stdout).not.toContain("From");
    expect(run("ping -c1 quiet.example", { world: silent })).toMatchObject({
      status: 1,
      stdout:
        "PING quiet.example (10.20.4.50) 56(84) bytes of data.\n\n--- quiet.example ping statistics ---\n" +
        "1 packets transmitted, 0 received, 100% packet loss, time 0ms\n\n",
    });
  });

  test.each([
    ["ping", 1, "usage error: Destination address required"],
    ["ping -c x a", 1, "invalid argument: 'x'"],
    ["ping -c 0 a", 1, "invalid argument: '0': out of range: 1 <= value <= 9223372036854775807"],
    ["ping -i x a", 1, "bad timing interval: x"],
    ["ping -W x a", 1, "bad linger time: x"],
    [
      "ping -i 0.001 a",
      2,
      "cannot flood, minimal interval for user must be >= 2 ms, use -i 0.002 (or higher)",
    ],
    ["ping -c1 nope", 2, "nope: Name or service not known"],
  ])("@differential %s", (input, status, message) => {
    expect(run(input)).toMatchObject({ status, stderr: `ping: ${message}\n` });
  });

  test("without a network", () => {
    expect(run("ping -c1 8.8.8.8", { world: offline })).toMatchObject({
      status: 2,
      stderr: "ping: connect: Network is unreachable\n",
    });
    expect(run("ping -c1 debian.org", { world: offline }).stderr).toContain("Name or service");
  });

  test("without -c it would run until Ctrl+C", () => {
    expect(run("ping debian.org").notice).toBe(ENDLESS_NOTICE);
    expect(run("ping -f debian.org").notice).toBe("-f");
    expect(run("ping -c1 a b").notice).toBe("b");
    expect(run("ping -k").stderr).toContain("Usage\n  ping [options] <destination>");
  });
});

describe("traceroute", () => {
  test("shows the routers on the way", () => {
    const { stdout, status } = run("traceroute debian.org");
    const lines = stdout.split("\n");
    expect(status).toBe(0);
    expect(lines[0]).toBe("traceroute to debian.org (130.89.148.77), 30 hops max, 60 byte packets");
    expect(lines[1]).toMatch(/^ 1 {2}_gateway \(10\.20\.0\.1\)(?: {2}\d+\.\d{3} ms){3}$/u);
    expect(lines[3]).toBe(" 3  * * *");
    expect(lines[5]).toMatch(/^ 5 {2}klecker-misc\.debian\.org \(130\.89\.148\.77\) /u);
  });

  test("options", () => {
    expect(run("traceroute -n -q 1 debian.org").stdout).toMatch(
      /\n 1 {2}10\.20\.0\.1 {2}\d\.\d{3} ms\n/u,
    );
    expect(run("traceroute -m 2 debian.org").stdout.split("\n")).toHaveLength(4);
    expect(run("traceroute localhost").stdout).toContain("\n 1  localhost (127.0.0.1)  0.0");
  });

  test("@differential hosts that do not answer", () => {
    expect(run("traceroute printer").stdout).toMatch(
      /\n 1 {2}ws01 \([\d.]+\) {2}\d+\.\d{3} ms !H/u,
    );
    const lost = run("traceroute 10.1.2.3").stdout.split("\n");
    expect(lost).toHaveLength(32);
    expect(lost[1]).toContain("_gateway");
    expect(lost[30]).toBe("30  * * *");
  });

  test.each([
    [
      "traceroute nope",
      2,
      'nope: Name or service not known\nCannot handle "host" cmdline arg `nope\' on position 1 (argc 1)\n',
    ],
    ["traceroute -m 0 a", 2, "first hop out of range\n"],
    ["traceroute -m 300 a", 2, "max hops cannot be more than 255\n"],
    ["traceroute -q 11 a", 2, "no more than 10 probes per hop\n"],
  ])("@differential %s", (input, status, stderr) => {
    expect(run(input)).toMatchObject({ status, stderr });
  });

  test("notices and no network", () => {
    expect(run("traceroute").notice).toBe("--help");
    expect(run("traceroute a 60").notice).toBe("60");
    expect(run("traceroute -T a").notice).toBe("-T");
    expect(run("traceroute 8.8.8.8", { world: offline })).toMatchObject({ status: 1 });
  });
});

test("the printers and the coffee machine of the story answer", () => {
  for (const address of ["10.20.0.41", "10.20.2.50", "10.0.4.2"]) {
    expect(run(`ping -c 1 ${address}`).stdout).toContain(`64 bytes from ${address}: icmp_seq=1`);
  }
});
