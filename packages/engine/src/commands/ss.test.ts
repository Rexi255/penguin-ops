import { describe, expect, test } from "vitest";

import { systemRunner } from "../host-system-testing";
import { cat } from "./cat";
import { ss } from "./ss";
import { systemctl } from "./systemctl";

const run = systemRunner([ss, systemctl, cat]);
/** The output with every run of spaces as one. */
const cells = (input: string, user = "alice") =>
  run(input, { user })
    .stdout.trimEnd()
    .split("\n")
    .map((line) => line.replace(/ +/gu, " "));

describe("ss", () => {
  test("@differential -tln in a pipe", () => {
    expect(run("ss -tln | cat")).toMatchObject({
      status: 0,
      stdout:
        "State  Recv-Q Send-Q Local Address:Port Peer Address:Port Process\n" +
        "LISTEN 0      128          0.0.0.0:22        0.0.0.0:*\n" +
        "LISTEN 0      128             [::]:22           [::]:*\n" +
        "LISTEN 0      4096       127.0.0.1:631       0.0.0.0:*\n" +
        "LISTEN 0      4096           [::1]:631          [::]:*\n",
    });
  });

  test("-tulpn shows both protocols; only root sees the processes of others", () => {
    expect(cells("ss -tulpn", "root")).toEqual([
      "Netid State Recv-Q Send-Q Local Address:Port Peer Address:Port Process",
      'udp UNCONN 0 0 10.20.4.88%enp0s31f6:68 0.0.0.0:* users:(("NetworkManager",pid=668,fd=27))',
      'tcp LISTEN 0 128 0.0.0.0:22 0.0.0.0:* users:(("sshd",pid=735,fd=6))',
      'tcp LISTEN 0 128 [::]:22 [::]:* users:(("sshd",pid=735,fd=7))',
      'tcp LISTEN 0 4096 127.0.0.1:631 0.0.0.0:* users:(("cupsd",pid=737,fd=7))',
      'tcp LISTEN 0 4096 [::1]:631 [::]:* users:(("cupsd",pid=737,fd=6))',
    ]);
    expect(run("ss -tulpn").stdout).not.toContain("users:");
  });

  test("connections, names of ports and families", () => {
    expect(cells("ss -tpH")).toEqual([
      expect.stringMatching(
        /^ESTAB 0 0 10\.20\.4\.88:\d+ 151\.101\.2\.132:https users:\(\("firefox-esr",pid=1246,fd=\d+\)\)$/u,
      ),
    ]);
    expect(cells("ss -tl4H")).toEqual([
      "LISTEN 0 128 0.0.0.0:ssh 0.0.0.0:*",
      "LISTEN 0 4096 127.0.0.1:ipp 0.0.0.0:*",
    ]);
    expect(cells("ss -tl6H")).toHaveLength(2);
    expect(cells("ss -taH")).toHaveLength(5);
    expect(cells("ss -uaH")).toHaveLength(1);
    expect(run("ss -uH").stdout).toBe("");
  });

  test("a stopped service does not listen", () => {
    const { world } = run("systemctl stop ssh", { user: "root" });
    expect(run("ss -tln", { world }).stdout).not.toContain(":22 ");
  });

  test("notices and errors", () => {
    expect(run("ss").notice).toBe("-x");
    expect(run("ss -s").notice).toBe("-s");
    expect(run("ss -t sport = :22").notice).toBe("sport = :22");
    expect(run("ss -Q")).toMatchObject({ status: 255, stderr: "ss: invalid option -- 'Q'\n" });
  });
});
