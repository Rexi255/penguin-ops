// The journal of the default system: the kernel's messages of the boot, the start of every
// service, the login of the user, and cron's hourly job until now.

import type { JournalEntry, Network, Unit } from "./host-system";
import { toUid } from "./ids";
import type { User } from "./world";
import { utcCalendarTime } from "./calendar";

const HOUR = 3_600_000;

interface JournalSource {
  readonly now: number;
  readonly bootTime: number;
  readonly units: readonly Unit[];
  readonly user: User | undefined;
  readonly network: Network;
  readonly release: string;
}

/** Milliseconds after the boot, priority and text of the kernel's messages. */
function kernelMessages(source: JournalSource): readonly (readonly [number, number, string])[] {
  const version =
    "(debian-kernel@lists.debian.org) (x86_64-linux-gnu-gcc-14 (Debian 14.2.0-19) 14.2.0, " +
    "GNU ld (GNU Binutils for Debian) 2.44) #1 SMP PREEMPT_DYNAMIC Debian 6.12.57-1 (2025-11-05)";
  const commandLine =
    `BOOT_IMAGE=/boot/vmlinuz-${source.release} ` +
    "root=UUID=3f0d6c1e-8b52-4c0e-9f57-2d1a7be4c960 ro quiet";
  const device = source.network.interfaces.find((candidate) => candidate.kind === "ether");
  const nic = `e1000e 0000:00:1f.6 ${device?.name ?? "eth0"}`;
  return [
    [0, 5, `Linux version ${source.release} ${version}`],
    [0, 6, `Command line: ${commandLine}`],
    [0, 6, "BIOS-provided physical RAM map:"],
    [0, 6, "efi: EFI v2.6 by American Megatrends"],
    [0, 6, "DMI: Dell Inc. OptiPlex 3050/0W0CHX, BIOS 1.23.0 05/16/2022"],
    [0, 6, "tsc: Detected 3400.000 MHz processor"],
    [22, 6, "Memory: 7886372K/8254768K available"],
    [94, 6, "smpboot: CPU0: Intel(R) Core(TM) i5-7500 CPU @ 3.40GHz (family: 0x6, model: 0x9e)"],
    [101, 6, "smp: Bringing up secondary CPUs ..."],
    [108, 6, "smp: Brought up 1 node, 4 CPUs"],
    [412, 6, "Run /init as init process"],
    [688, 6, "usb 1-3: new low-speed USB device number 2 using xhci_hcd"],
    [871, 6, "usb 1-3: Product: Dell USB Optical Mouse"],
    [902, 6, "ata1: SATA link up 6.0 Gbps (SStatus 133 SControl 300)"],
    [918, 5, "scsi 0:0:0:0: Direct-Access     ATA      SAMSUNG MZ7LN256 101Q PQ: 0 ANSI: 5"],
    [934, 5, "sd 0:0:0:0: [sda] 500118192 512-byte logical blocks: (256 GB/238 GiB)"],
    [941, 6, " sda: sda1 sda2 sda3"],
    [946, 5, "sd 0:0:0:0: [sda] Attached SCSI disk"],
    [
      1_302,
      6,
      "EXT4-fs (sda2): mounted filesystem 3f0d6c1e-8b52-4c0e-9f57-2d1a7be4c960 ro with ordered data mode. Quota mode: none.",
    ],
    [2_214, 6, "input: Power Button as /devices/LNXSYSTM:00/LNXPWRBN:00/input/input3"],
    [2_391, 6, `${nic}: (PCI Express:2.5GT/s:Width x1) ${device?.mac ?? ""}`],
    [2_514, 6, "Adding 8290300k swap on /dev/sda3.  Priority:-2 extents:1 across:8290300k SS"],
    [2_655, 4, "ACPI: OSL: Resource conflict; ACPI support missing from driver?"],
    [6_938, 6, `${nic}: NIC Link is Up 1000 Mbps Full Duplex, Flow Control: Rx/Tx`],
  ];
}

export function defaultJournal(source: JournalSource): readonly JournalEntry[] {
  const { bootTime } = source;
  const kernel = kernelMessages(source).map(([offset, priority, message]): JournalEntry => ({
    ...{ time: bootTime + offset, identifier: "kernel", priority, message },
  }));
  const entries = [
    ...kernel,
    ...source.units.flatMap((unit) => startEntries(unit)),
    {
      ...{ time: bootTime + 5_420, identifier: "systemd", pid: 1, priority: 6 },
      message: "Startup finished in 1.284s (kernel) + 4.136s (userspace) = 5.420s.",
    },
    ...networkEntries(source),
    ...(source.user === undefined ? [] : loginEntries(source.user, bootTime)),
    ...cronEntries(source),
  ];
  return entries.filter((entry) => entry.time <= source.now).sort((a, b) => a.time - b.time);
}

/** What systemd and the program itself write when `unit` starts at its `since` time. */
export function startEntries(unit: Unit): readonly JournalEntry[] {
  const { since, mainPid, program } = unit;
  if (since === undefined || unit.active !== "active" || unit.name.endsWith(".scope")) {
    return [];
  }
  const title = `${unit.name} - ${unit.description}`;
  const systemd = { identifier: "systemd", pid: 1, priority: 6, unit: unit.name };
  const own = (program?.startLog ?? []).map((message): JournalEntry => ({
    ...{ time: since, identifier: program?.name ?? "", priority: 6, message, unit: unit.name },
    ...(mainPid === undefined ? {} : { pid: mainPid }),
  }));
  const kind = unit.name.slice(unit.name.lastIndexOf(".") + 1);
  switch (kind) {
    case "target":
      return [{ ...systemd, time: since, message: `Reached target ${title}.` }];
    case "socket":
      return [{ ...systemd, time: since, message: `Listening on ${title}.` }];
    case "mount":
      return unit.name === "-.mount"
        ? []
        : [{ ...systemd, time: since, message: `Mounted ${title}.` }];
    default:
      break;
  }
  if (unit.serviceType === "notify" || unit.serviceType === "oneshot") {
    const done = unit.serviceType === "oneshot" ? "Finished" : "Started";
    return [
      { ...systemd, time: since, message: `Starting ${title}...` },
      ...own,
      { ...systemd, time: since, message: `${done} ${title}.` },
    ];
  }
  return [{ ...systemd, time: since, message: `Started ${title}.` }, ...own];
}

/** NetworkManager gets an address from the DHCP server. */
function networkEntries({ bootTime, network }: JournalSource): readonly JournalEntry[] {
  const device = network.interfaces.find((candidate) => candidate.kind === "ether");
  const address = device?.addresses.find((candidate) => candidate.family === "inet");
  if (device === undefined || address === undefined) {
    return [];
  }
  const entry = { identifier: "NetworkManager", pid: 668, priority: 6 };
  const unit = "NetworkManager.service";
  return [
    {
      ...{ ...entry, unit, time: bootTime + 7_020 },
      message: `<info>  dhcp4 (${device.name}): state changed new lease, address=${address.address}`,
    },
    {
      ...{ ...entry, unit, time: bootTime + 7_060 },
      message: `<info>  device (${device.name}): Activation: successful, device activated.`,
    },
  ];
}

function loginEntries(user: User, bootTime: number): readonly JournalEntry[] {
  const time = bootTime + 291_000;
  const uid = String(user.uid);
  const manager = { identifier: "systemd", pid: 1071, priority: 6, uid: user.uid };
  return [
    {
      ...{ time, identifier: "lightdm", pid: 1062, priority: 6, unit: "session-2.scope" },
      message: `pam_unix(lightdm:session): session opened for user ${user.name}(uid=${uid}) by (uid=0)`,
    },
    {
      ...{ time, identifier: "systemd-logind", pid: 676, priority: 6 },
      ...{ unit: "systemd-logind.service", message: `New session '2' of user '${user.name}'.` },
    },
    { ...manager, time, message: "Reached target basic.target - Basic System." },
    { ...manager, time, message: "Reached target default.target - Main User Target." },
    { ...manager, time, message: "Startup finished in 214ms." },
  ];
}

/** Debian's `/etc/crontab` runs the hourly jobs at 17 minutes past every hour. */
function cronEntries({ now, bootTime }: JournalSource): readonly JournalEntry[] {
  const boot = utcCalendarTime(bootTime);
  const hourStart = bootTime - (boot.minute * 60 + boot.second) * 1000;
  const entries: JournalEntry[] = [];
  for (let time = hourStart + 17 * 60_000 + 1000; time <= now; time += HOUR) {
    if (time > bootTime + 5_000) {
      const pid = 1800 + Math.floor((time - bootTime) / 1000);
      const cron = { time, identifier: "CRON", unit: "cron.service", priority: 6 };
      const root = `user root(uid=${String(toUid(0))})`;
      entries.push(
        {
          ...cron,
          pid,
          message: `pam_unix(cron:session): session opened for ${root} by root(uid=0)`,
        },
        {
          ...{ ...cron, pid: pid + 1 },
          message: "(root) CMD (cd / && run-parts --report /etc/cron.hourly)",
        },
        { ...cron, pid, message: "pam_unix(cron:session): session closed for user root" },
      );
    }
  }
  return entries;
}
