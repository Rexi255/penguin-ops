import { describe, expect, test } from "vitest";

import { systemRunner, withTestSystem } from "../host-system-testing";
import { host, nslookup } from "./host";

const run = systemRunner([host, nslookup]);
const NO_SERVER = ";; no servers could be reached\n";
const SERVER = "Server:\t\t10.20.0.1\nAddress:\t10.20.0.1#53\n\n";
const ADDRESSES =
  "debian.org has address 130.89.148.77\ndebian.org has IPv6 address 2001:67c:2564:a119::77\n";
const MAIL =
  "debian.org mail is handled by 10 mailly.debian.org.\n" +
  "debian.org mail is handled by 10 muffat.debian.org.\n";

const noDns = withTestSystem(({ network, ...system }) => {
  const { nameServer, ...rest } = network;
  expect(nameServer).toBe("10.20.0.1");
  return { ...system, network: rest };
});

describe("host", () => {
  test.each([
    ["host debian.org", ADDRESSES + MAIL],
    ["host DEBIAN.org.", ADDRESSES + MAIL],
    ["host -t A debian.org", "debian.org has address 130.89.148.77\n"],
    ["host -t mx debian.org", MAIL],
    ["host -4 -t aaaa dns9.quad9.net", "dns9.quad9.net has no AAAA record\n"],
    ["host 8.8.8.8", "8.8.8.8.in-addr.arpa domain name pointer dns.google.\n"],
    [
      "host -t A debian.org 10.20.0.1",
      "Using domain server:\nName: 10.20.0.1\nAddress: 10.20.0.1#53\nAliases: \n\n" +
        "debian.org has address 130.89.148.77\n",
    ],
  ])("%s", (input, stdout) => {
    expect(run(input)).toMatchObject({ status: 0, stdout, stderr: "" });
  });

  test.each([
    ["host nope", "Host nope not found: 3(NXDOMAIN)\n"],
    ["host printer", "Host printer not found: 3(NXDOMAIN)\n"],
    ["host 10.1.2.3", "Host 3.2.1.10.in-addr.arpa. not found: 3(NXDOMAIN)\n"],
  ])("@differential %s", (input, stdout) => {
    expect(run(input)).toMatchObject({ status: 1, stdout });
  });

  test("usage, notices and no server", () => {
    expect(run("host")).toMatchObject({ status: 1, stdout: "" });
    expect(run("host").stderr).toMatch(/^Usage: host /u);
    expect(run("host -v debian.org").notice).toBe("-v");
    expect(run("host -t TXT debian.org").notice).toBe("-t TXT");
    expect(run("host debian.org 9.9.9.9").notice).toBe("9.9.9.9");
    expect(run("host debian.org", { world: noDns })).toMatchObject({
      status: 1,
      stdout: NO_SERVER,
    });
  });
});

describe("nslookup", () => {
  test.each([
    [
      "nslookup debian.org",
      `${SERVER}Non-authoritative answer:\nName:\tdebian.org\nAddress: 130.89.148.77\n` +
        "Name:\tdebian.org\nAddress: 2001:67c:2564:a119::77\n\n",
    ],
    [
      "nslookup -type=A debian.org 10.20.0.1",
      `${SERVER}Non-authoritative answer:\nName:\tdebian.org\nAddress: 130.89.148.77\n\n`,
    ],
    [
      "nslookup -q=mx debian.org",
      `${SERVER}Non-authoritative answer:\n` +
        "debian.org\tmail exchanger = 10 mailly.debian.org.\n" +
        "debian.org\tmail exchanger = 10 muffat.debian.org.\n\n" +
        "Authoritative answers can be found from:\n\n",
    ],
    ["nslookup -type=aaaa dns9.quad9.net", `${SERVER}*** Can't find dns9.quad9.net: No answer\n\n`],
    [
      "nslookup 1.1.1.1",
      "1.1.1.1.in-addr.arpa\tname = one.one.one.one.\n\nAuthoritative answers can be found from:\n\n",
    ],
  ])("@differential %s", (input, stdout) => {
    expect(run(input)).toMatchObject({ status: 0, stdout, stderr: "" });
  });

  test("names that do not exist", () => {
    expect(run("nslookup nope")).toMatchObject({
      status: 1,
      stdout: `${SERVER}** server can't find nope: NXDOMAIN\n\n`,
    });
    expect(run("nslookup 10.1.2.3")).toMatchObject({
      status: 1,
      stdout: "** server can't find 3.2.1.10.in-addr.arpa: NXDOMAIN\n\n",
    });
  });

  test("notices and no server", () => {
    expect(run("nslookup").notice).toBe("terminal-input-not-simulated");
    expect(run("nslookup -debug a").notice).toBe("-debug");
    expect(run("nslookup -type=txt a").notice).toBe("-type=txt");
    expect(run("nslookup a 9.9.9.9").notice).toBe("9.9.9.9");
    expect(run("nslookup a", { world: noDns })).toMatchObject({ status: 1 });
  });
});
