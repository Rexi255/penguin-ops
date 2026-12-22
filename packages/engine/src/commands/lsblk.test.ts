import { describe, expect, test } from "vitest";

import { systemRunner } from "../host-system-testing";
import { deviceSize, dmesg, lsblk, lscpu } from "./lsblk";

const run = systemRunner([lsblk, lscpu, dmesg]);

describe("lsblk", () => {
  test("draws the disks with their partitions", () => {
    expect(run("lsblk")).toMatchObject({
      status: 0,
      stdout:
        "NAME   MAJ:MIN RM   SIZE RO TYPE MOUNTPOINTS\n" +
        "sda      8:0    0 238.5G  0 disk \n" +
        "├─sda1   8:1    0   512M  0 part /boot/efi\n" +
        "├─sda2   8:2    0 230.1G  0 part /\n" +
        "└─sda3   8:3    0   7.9G  0 part [SWAP]\n",
    });
  });

  test.each([
    ["lsblk -d -n -o NAME,TYPE", "sda disk\n"],
    ["lsblk -no name,size /dev/sda1", "sda1 512M\n"],
    ["lsblk -bno size /dev/sda1", "536870912\n"],
    ["lsblk -lno name", "sda\nsda1\nsda2\nsda3\n"],
    ["lsblk -ino name", "sda\n|-sda1\n|-sda2\n`-sda3\n"],
    ["lsblk -pdno name,path,kname,pkname,model", "/dev/sda /dev/sda sda  SAMSUNG MZ7LN256HAJQ\n"],
    ["lsblk -no fstype,label,uuid,mountpoint /dev/sda1", "vfat  7A1C-42F0 /boot/efi\n"],
    ["lsblk -no fssize,fsused,fsavail,fsuse% /dev/sda1", "511M 4.4M 506.6M 1%\n"],
    ["lsblk -dno +fstype", "sda   8:0   0 238.5G 0 disk  \n"],
  ])("%s", (input, stdout) => {
    expect(run(input).stdout).toBe(stdout);
  });

  test("-f shows the file systems", () => {
    expect(run("lsblk -f").stdout.split("\n")[2]).toBe(
      "├─sda1 vfat   FAT32       7A1C-42F0                             506.6M     1% /boot/efi",
    );
  });

  test("errors and notices", () => {
    expect(run("lsblk /dev/sdx")).toMatchObject({
      status: 32,
      stderr: "lsblk: /dev/sdx: not a block device\n",
    });
    expect(run("lsblk -o foo")).toMatchObject({
      status: 1,
      stderr: "lsblk: unknown column: foo\n",
    });
    expect(run("lsblk -R").stderr).toBe(
      "lsblk: invalid option -- 'R'\nTry 'lsblk --help' for more information.\n",
    );
    expect(run("lsblk -J").notice).toBe("-J");
  });

  test("small sizes", () => {
    expect([512, 1536, 2048].map(deviceSize)).toEqual(["512B", "1.5K", "2K"]);
  });
});

describe("lscpu", () => {
  test("lists the fields with aligned values", () => {
    const { stdout } = run("lscpu");
    expect(stdout).toContain("Architecture:             x86_64\n");
    expect(stdout).toContain("CPU(s):                   4\n  On-line CPU(s) list:    0-3\n");
  });

  test("@differential long values continue below themselves", () => {
    const lines = run("lscpu", { columns: 80 }).stdout.split("\n");
    expect(Math.max(...lines.map((line) => line.length))).toBeLessThanOrEqual(80);
    expect(lines.some((line) => line.startsWith(" ".repeat(26)))).toBe(true);
  });

  test("errors and notices", () => {
    expect(run("lscpu x")).toMatchObject({ status: 1 });
    expect(run("lscpu -e").notice).toBe("-e");
  });
});

describe("dmesg", () => {
  const asRoot = (input: string) => run(input, { user: "root" });

  test("only root may read the messages", () => {
    expect(run("dmesg")).toMatchObject({
      status: 1,
      stderr: "dmesg: read kernel buffer failed: Operation not permitted\n",
    });
  });

  test("shows the seconds since the boot", () => {
    const { stdout } = asRoot("dmesg");
    expect(stdout).toMatch(/^\[ {4}0\.000000\] Linux version 6\.12/u);
    expect(stdout).toMatch(/\n\[ {4}6\.938\d{3}\] e1000e .*NIC Link is Up/u);
  });

  test("-T, -t, -x and -l", () => {
    expect(asRoot("dmesg -T").stdout).toMatch(/^\[Mon Jan {2}5 07:52:11 2026\] Linux/u);
    expect(asRoot("dmesg -t").stdout).toMatch(/^Linux/u);
    expect(asRoot("dmesg -tl warn").stdout).toBe(
      "ACPI: OSL: Resource conflict; ACPI support missing from driver?\n",
    );
    expect(asRoot("dmesg -xtl notice").stdout).toMatch(/^kern {2}:notice: Linux/u);
    expect(asRoot("dmesg -l err").stdout).toBe("");
  });

  test("errors and notices", () => {
    expect(asRoot("dmesg -l foo")).toMatchObject({
      status: 1,
      stderr: "dmesg: unknown level 'foo'\n",
    });
    expect(asRoot("dmesg -w").notice).toBe("-w");
  });
});
