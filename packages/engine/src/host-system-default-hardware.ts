// The hardware of the default system: a desktop PC with four cores, 8 GB of memory and one SSD.
// The sizes of `lsblk`, `df` and the kernel log fit together.

import type { BlockDevice, Cpu, Mount } from "./host-system";

const MIB = 1024 * 1024;

export const DEFAULT_CPU: Cpu = {
  count: 4,
  details: [
    ["Architecture", "x86_64"],
    ["  CPU op-mode(s)", "32-bit, 64-bit"],
    ["  Address sizes", "39 bits physical, 48 bits virtual"],
    ["  Byte Order", "Little Endian"],
    ["CPU(s)", "4"],
    ["  On-line CPU(s) list", "0-3"],
    ["Vendor ID", "GenuineIntel"],
    ["  Model name", "Intel(R) Core(TM) i5-7500 CPU @ 3.40GHz"],
    ["    CPU family", "6"],
    ["    Model", "158"],
    ["    Thread(s) per core", "1"],
    ["    Core(s) per socket", "4"],
    ["    Socket(s)", "1"],
    ["    Stepping", "9"],
    ["    CPU(s) scaling MHz", "24%"],
    ["    CPU max MHz", "3800.0000"],
    ["    CPU min MHz", "800.0000"],
    ["    BogoMIPS", "6799.81"],
    [
      "    Flags",
      "fpu vme de pse tsc msr pae mce cx8 apic sep mtrr pge mca cmov pat pse36 clflush mmx fxsr sse sse2 ht syscall nx rdtscp lm constant_tsc pni pclmulqdq vmx ssse3 fma cx16 sse4_1 sse4_2 movbe popcnt aes xsave avx f16c rdrand lahf_lm abm bmi1 avx2 smep bmi2 rdseed adx smap clflushopt",
    ],
    ["Virtualization features", ""],
    ["  Virtualization", "VT-x"],
    ["Caches (sum of all)", ""],
    ["  L1d", "128 KiB (4 instances)"],
    ["  L1i", "128 KiB (4 instances)"],
    ["  L2", "1 MiB (4 instances)"],
    ["  L3", "6 MiB (1 instance)"],
    ["NUMA", ""],
    ["  NUMA node(s)", "1"],
    ["  NUMA node0 CPU(s)", "0-3"],
  ],
};

const EFI_BYTES = 512 * MIB;
const SWAP_BYTES = 8_290_304 * 1024;
/** A 256 GB SSD: 500118192 sectors of 512 bytes. */
const DISK_BYTES = 500_118_192 * 512;
const ROOT_BYTES = DISK_BYTES - EFI_BYTES - SWAP_BYTES - 2 * MIB;

const PARTITION = {
  major: 8,
  type: "part",
  removable: false,
  readOnly: false,
  children: [],
} as const;

export const DEFAULT_DISKS: readonly BlockDevice[] = [
  {
    name: "sda",
    major: 8,
    minor: 0,
    type: "disk",
    bytes: DISK_BYTES,
    removable: false,
    readOnly: false,
    model: "SAMSUNG MZ7LN256HAJQ",
    mountPoints: [],
    children: [
      {
        ...PARTITION,
        name: "sda1",
        minor: 1,
        bytes: EFI_BYTES,
        fileSystem: { type: "vfat", version: "FAT32", uuid: "7A1C-42F0" },
        mountPoints: ["/boot/efi"],
      },
      {
        ...PARTITION,
        name: "sda2",
        minor: 2,
        bytes: ROOT_BYTES,
        fileSystem: {
          type: "ext4",
          version: "1.0",
          uuid: "3f0d6c1e-8b52-4c0e-9f57-2d1a7be4c960",
        },
        mountPoints: ["/"],
      },
      {
        ...PARTITION,
        name: "sda3",
        minor: 3,
        bytes: SWAP_BYTES,
        fileSystem: { type: "swap", version: "1", uuid: "b7a4e2d9-05c3-4e6b-a1f8-64c09d3e7712" },
        mountPoints: ["[SWAP]"],
      },
    ],
  },
];

/** The mounted file systems in the order of `/proc/self/mountinfo`; `uid` has a login. */
export function defaultMounts(uid: number | undefined): readonly Mount[] {
  const pseudo = (source: string, target: string, type: string): Mount => ({
    ...{ source, target, type },
    ...{ total: 0, used: 0, available: 0, inodes: 0, inodesUsed: 0 },
  });
  const memory = (
    source: string,
    target: string,
    total: number,
    used: number,
    inodesUsed: number,
    inodes = 993_664,
  ): Mount => ({
    ...{ source, target, type: source === "udev" ? "devtmpfs" : "tmpfs" },
    ...{ total, used, available: total - used, inodes, inodesUsed },
  });
  return [
    pseudo("sysfs", "/sys", "sysfs"),
    pseudo("proc", "/proc", "proc"),
    memory("udev", "/dev", 3_943_612, 0, 472, 985_903),
    pseudo("devpts", "/dev/pts", "devpts"),
    memory("tmpfs", "/run", 794_932, 1_464, 853),
    {
      ...{ source: "/dev/sda2", target: "/", type: "ext4" },
      ...{ total: 236_242_336, used: 9_874_208, available: 214_293_632 },
      ...{ inodes: 15_081_472, inodesUsed: 217_346 },
    },
    pseudo("securityfs", "/sys/kernel/security", "securityfs"),
    memory("tmpfs", "/dev/shm", 3_974_656, 0, 1),
    pseudo("cgroup2", "/sys/fs/cgroup", "cgroup2"),
    memory("tmpfs", "/run/lock", 5_120, 8, 4),
    memory("tmpfs", "/tmp", 3_974_656, 24, 18, 1_048_576),
    {
      ...{ source: "/dev/sda1", target: "/boot/efi", type: "vfat" },
      ...{ total: 523_244, used: 4_476, available: 518_768, inodes: 0, inodesUsed: 0 },
    },
    ...(uid === undefined
      ? []
      : [memory("tmpfs", `/run/user/${String(uid)}`, 794_928, 116, 98, 198_732)]),
  ];
}
