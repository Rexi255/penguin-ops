import { describe, expect, test } from "vitest";

import { systemRunner, withTestSystem } from "../host-system-testing";
import { df, humanSize } from "./df";

const run = systemRunner([df]);

describe("df", () => {
  test("lists the file systems with a size", () => {
    expect(run("df")).toMatchObject({
      status: 0,
      stdout:
        "Filesystem     1K-blocks    Used Available Use% Mounted on\n" +
        "udev             3943612       0   3943612   0% /dev\n" +
        "tmpfs             794932    1464    793468   1% /run\n" +
        "/dev/sda2      236242336 9874208 214293632   5% /\n" +
        "tmpfs            3974656       0   3974656   0% /dev/shm\n" +
        "tmpfs               5120       8      5112   1% /run/lock\n" +
        "tmpfs            3974656      24   3974632   1% /tmp\n" +
        "/dev/sda1         523244    4476    518768   1% /boot/efi\n" +
        "tmpfs             794928     116    794812   1% /run/user/1000\n",
    });
  });

  test.each([
    [
      "df -h /",
      "Filesystem      Size  Used Avail Use% Mounted on\n/dev/sda2       226G  9.5G  205G   5% /\n",
    ],
    [
      "df -H /",
      "Filesystem      Size  Used Avail Use% Mounted on\n/dev/sda2       242G   11G  220G   5% /\n",
    ],
    [
      "df -hT /",
      "Filesystem     Type  Size  Used Avail Use% Mounted on\n/dev/sda2      ext4  226G  9.5G  205G   5% /\n",
    ],
    [
      "df -m /",
      "Filesystem     1M-blocks  Used Available Use% Mounted on\n/dev/sda2         230706  9643    209272   5% /\n",
    ],
    [
      "df -P /",
      "Filesystem     1024-blocks    Used Available Capacity Mounted on\n" +
        "/dev/sda2        236242336 9874208 214293632       5% /\n",
    ],
    [
      "df -i /",
      "Filesystem       Inodes  IUsed    IFree IUse% Mounted on\n" +
        "/dev/sda2      15081472 217346 14864126    2% /\n",
    ],
    [
      "df -h --total -t vfat -t ext4",
      "Filesystem      Size  Used Avail Use% Mounted on\n" +
        "/dev/sda2       226G  9.5G  205G   5% /\n" +
        "/dev/sda1       511M  4.4M  507M   1% /boot/efi\n" +
        "total           226G  9.5G  205G   5% -\n",
    ],
  ])("%s", (input, stdout) => {
    expect(run(input).stdout).toBe(stdout);
  });

  test("a file stands for the file system that holds it", () => {
    const mounted = (input: string) => run(input).stdout.trim().split(/\s+/u).at(-1);
    expect(mounted("df notes.txt")).toBe("/");
    expect(mounted("df .")).toBe("/");
    expect(mounted("df /tmp")).toBe("/tmp");
    expect(mounted("df /boot/efi/.")).toBe("/boot/efi");
    expect(mounted("df /dev/sda1")).toBe("/boot/efi");
    expect(mounted("df /dev/shm")).toBe("/dev/shm");
  });

  test("-a adds the pseudo file systems and -x leaves types out", () => {
    expect(run("df -a").stdout).toContain(
      "proc                   0       0         0    - /proc\n",
    );
    expect(run("df -x tmpfs").stdout).not.toContain("tmpfs");
  });

  test("errors", () => {
    expect(run("df nope /")).toMatchObject({
      status: 1,
      stderr: "df: nope: No such file or directory\n",
    });
    expect(run("df nope").stdout).toBe("");
    expect(run("df /home/bob/x")).toMatchObject({
      status: 1,
      stderr: "df: /home/bob/x: Permission denied\n",
    });
    expect(run("df -t xfs")).toMatchObject({
      status: 1,
      stderr: "df: no file systems processed\n",
    });
    expect(run("df -t ext4 -x ext4").stderr).toBe(
      "df: file system type 'ext4' both selected and excluded\n",
    );
    expect(run("df -z").stderr).toBe(
      "df: invalid option -- 'z'\nTry 'df --help' for more information.\n",
    );
    expect(run("df -B1").notice).toBe("-B");
  });

  test("without a mounted root a file has no file system", () => {
    const bare = withTestSystem((system) => ({ ...system, mounts: [] }));
    expect(run("df notes.txt", { world: bare }).stderr).toBe("df: no file systems processed\n");
  });

  test("sizes are rounded up", () => {
    expect([0, 1023, 1024, 10_138, 10_240, 10_241].map((size) => humanSize(size, 1024))).toEqual([
      "0",
      "1023",
      "1.0K",
      "10K",
      "10K",
      "11K",
    ]);
  });
});
