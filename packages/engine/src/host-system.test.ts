import { describe, expect, test } from "vitest";

import { createGameClock } from "./clock";
import { findProcess, findUnit, nextPid, openSockets, systemOf } from "./host-system";
import {
  carriesSession,
  sendSignal,
  startUnit,
  stopUnit,
  unitCarriesSession,
} from "./host-system-changes";
import { SYSTEM_TEST_NOW as NOW, SYSTEM_TEST_WORLD, systemIn } from "./host-system-testing";
import { toUid } from "./ids";
import { findUser, type Host } from "./world";
import { buildWorld } from "./world-builder";

const HOUR = 3_600_000;
const ROOT = toUid(0);
const ALICE = toUid(1000);
const system = systemIn(SYSTEM_TEST_WORLD);
const [host] = SYSTEM_TEST_WORLD.hosts;
if (host === undefined) {
  throw new Error("no host");
}

function rootOnlyHost(): Host {
  const world = buildWorld(
    {
      hosts: [
        { name: "srv01", groups: [{ name: "root", gid: 0 }], users: [{ name: "root", uid: 0 }] },
      ],
    },
    createGameClock(NOW),
  );
  const [only] = world.hosts;
  if (only === undefined) {
    throw new Error("no host");
  }
  return only;
}

describe("the default system", () => {
  test("is the same every time", () => {
    expect(systemOf(host, NOW)).toEqual(systemOf(host, NOW));
  });

  test("a stored system wins over the default one", () => {
    const stored = { ...system, loadAverage: [1, 2, 3] as const };
    expect(systemOf({ ...host, system: stored }, NOW + HOUR)).toBe(stored);
  });

  test("the host booted in the morning, or the day before if it is still early", () => {
    expect(new Date(system.bootTime).toISOString()).toBe("2026-01-05T07:52:11.000Z");
    const early = systemOf(host, NOW - HOUR);
    expect(new Date(early.bootTime).toISOString()).toBe("2026-01-04T07:52:11.000Z");
  });

  test("processes fit together: unique PIDs, existing parents and users, started in the past", () => {
    const pids = system.processes.map((process) => process.pid);
    expect(new Set(pids).size).toBe(pids.length);
    for (const process of system.processes) {
      expect(process.ppid === 0 || pids.includes(process.ppid)).toBe(true);
      expect(host.users.some((user) => user.uid === process.uid)).toBe(true);
      expect(process.startTime).toBeGreaterThanOrEqual(system.bootTime);
      expect(process.startTime).toBeLessThanOrEqual(NOW);
      expect(process.name.length <= 15 || process.command === "").toBe(true);
    }
  });

  test("every main process of a unit runs, and the shell belongs to the user", () => {
    for (const unit of system.units) {
      if (unit.mainPid !== undefined) {
        expect(findProcess(system, unit.mainPid)?.unit).toBe(unit.name);
      }
    }
    expect(findProcess(system, system.shellPid)).toMatchObject({ uid: 1000, name: "bash" });
  });

  test("the journal is in order and ends before now", () => {
    const times = system.journal.map((entry) => entry.time);
    expect(times).toEqual(times.toSorted((a, b) => a - b));
    expect(times.at(-1)).toBeLessThanOrEqual(NOW);
  });

  test("cron runs its hourly job at 17 minutes past", () => {
    const later = systemOf(host, NOW + 2 * HOUR);
    expect(later.journal.filter((entry) => entry.message.startsWith("(root) CMD"))).toHaveLength(3);
  });

  test("without regular users root works on the console", () => {
    const server = systemOf(rootOnlyHost(), NOW);
    expect(findProcess(server, server.shellPid)).toMatchObject({ uid: 0, tty: "tty1" });
    expect(server.logins.map((login) => login.user)).toEqual(["root"]);
  });

  test("daemons use their own accounts if the host has them", () => {
    const messagebus = { name: "messagebus", uid: 990 };
    const world = buildWorld(
      {
        hosts: [
          {
            name: "ws02",
            groups: [
              { name: "root", gid: 0 },
              { name: "messagebus", gid: 990 },
            ],
            users: [{ name: "root", uid: 0 }, messagebus],
          },
        ],
      },
      createGameClock(NOW),
    );
    const [other] = world.hosts;
    const daemon = other && findUser(other, "messagebus");
    const running = other && systemOf(other, NOW).processes;
    expect(running?.find(({ name }) => name === "dbus-daemon")?.uid).toBe(daemon?.uid);
  });

  test("hosts have different addresses", () => {
    const addressOf = (name: string) =>
      systemOf({ ...host, name }, NOW).network.interfaces[1]?.addresses[0]?.address;
    expect(addressOf("ws01")).not.toBe(addressOf("ws02"));
  });

  test("a new PID is free and grows with the time", () => {
    const pid = nextPid(system, NOW);
    const [first] = system.processes;
    const crowded = first
      ? { ...system, processes: [...system.processes, { ...first, pid }] }
      : system;
    expect(findProcess(system, pid)).toBeUndefined();
    expect(nextPid(crowded, NOW)).toBe(pid + 1);
    expect(nextPid(system, NOW + 1000)).toBe(pid + 1);
  });
});

describe("sendSignal", () => {
  const pidOf = (name: string) =>
    system.processes.find((process) => process.name === name)?.pid ?? 0;
  const firefox = pidOf("firefox-esr");
  const cron = pidOf("cron");

  test("ends a process of the own user", () => {
    const outcome = sendSignal(system, ALICE, firefox, "TERM", NOW);
    expect(outcome.kind === "sent" && findProcess(outcome.system, firefox)).toBeUndefined();
    expect(outcome.kind === "sent" && openSockets(outcome.system)).toHaveLength(5);
  });

  test("STOP and CONT change only the state", () => {
    const stopped = sendSignal(system, ALICE, firefox, "STOP", NOW);
    const state = stopped.kind === "sent" ? findProcess(stopped.system, firefox)?.state : undefined;
    expect(state).toBe("T");
    const running =
      stopped.kind === "sent" ? sendSignal(stopped.system, ALICE, firefox, "CONT", NOW) : stopped;
    expect(running.kind === "sent" && findProcess(running.system, firefox)?.state).toBe("S");
    expect(sendSignal(system, ALICE, firefox, "CONT", NOW)).toEqual({ kind: "sent", system });
  });

  test.each([
    ["signal 0", firefox, undefined],
    ["an ignored signal", firefox, "WINCH"],
    ["TERM to the interactive shell", system.shellPid, "TERM"],
  ])("%s changes nothing", (_, pid, signal) => {
    expect(sendSignal(system, ALICE, pid, signal, NOW)).toEqual({ kind: "sent", system });
  });

  test.each([
    ["systemd", 1, "KILL"],
    ["a thread of the kernel", 2, "KILL"],
    ["a daemon that handles the signal", cron, "HUP"],
  ])("%s survives a signal of root", (_, pid, signal) => {
    expect(sendSignal(system, ROOT, pid, signal, NOW)).toEqual({ kind: "sent", system });
  });

  test("errors: no such process, and a process of somebody else", () => {
    expect(sendSignal(system, ALICE, 99_999, "TERM", NOW).kind).toBe("no-such-process");
    expect(sendSignal(system, ALICE, cron, "TERM", NOW).kind).toBe("not-permitted");
  });

  test.each([
    ["the shell", system.shellPid, "KILL"],
    ["the terminal", pidOf("xfce4-terminal"), "TERM"],
    ["the terminal, stopped", pidOf("xfce4-terminal"), "STOP"],
    ["the X server", pidOf("Xorg"), "TERM"],
  ])("ending %s would end the session", (_, pid, signal) => {
    expect(sendSignal(system, ROOT, pid, signal, NOW).kind).toBe("ends-session");
  });

  test("a service that ends cleanly is inactive", () => {
    const outcome = sendSignal(system, ROOT, cron, "TERM", NOW);
    const unit = outcome.kind === "sent" ? findUnit(outcome.system, "cron.service") : undefined;
    expect(unit).toMatchObject({ active: "inactive", sub: "dead", since: NOW });
    expect(unit?.mainPid).toBeUndefined();
  });

  test("systemd restarts a killed service with Restart=on-failure under a new PID", () => {
    const outcome = sendSignal(system, ROOT, cron, "KILL", NOW);
    const after = outcome.kind === "sent" ? outcome.system : system;
    const unit = findUnit(after, "cron.service");
    expect(unit).toMatchObject({ active: "active", mainPid: nextPid(system, NOW) });
    expect(after.journal.at(-1)?.pid).toBe(unit?.mainPid);
  });

  test("a killed service without Restart= has failed", () => {
    const outcome = sendSignal(system, ROOT, pidOf("polkitd"), "KILL", NOW);
    const after = outcome.kind === "sent" ? outcome.system : system;
    expect(findUnit(after, "polkit.service")).toMatchObject({ active: "failed", result: "signal" });
  });
});

describe("startUnit and stopUnit", () => {
  test("stopping a service ends its processes and closes its sockets", () => {
    const stopped = stopUnit(system, "ssh.service", NOW);
    expect(stopped.processes.some((process) => process.name === "sshd")).toBe(false);
    expect(openSockets(stopped).some((socket) => socket.port === 22)).toBe(false);
    expect(stopUnit(stopped, "ssh.service", NOW)).toBe(stopped);
    const started = startUnit(stopped, "ssh.service", NOW);
    expect(started.ok).toBe(true);
    expect(openSockets(started.system).filter((socket) => socket.port === 22)).toHaveLength(2);
  });

  test("unknown units and units that run already stay as they are", () => {
    expect(startUnit(system, "x.service", NOW)).toEqual({ system, ok: false });
    expect(startUnit(system, "ssh.service", NOW)).toEqual({ system, ok: true });
    expect(stopUnit(system, "x.service", NOW)).toBe(system);
  });

  test.each([
    ["fstrim.timer", "waiting"],
    ["ssh.socket", "listening"],
    ["tmp.mount", "mounted"],
    ["timers.target", "active"],
  ])("%s becomes %s", (name, sub) => {
    const started = startUnit(stopUnit(system, name, NOW), name, NOW);
    expect(findUnit(started.system, name)).toMatchObject({ active: "active", sub });
  });

  test("a oneshot service is done at once", () => {
    const { system: after, ok } = startUnit(system, "logrotate.service", NOW);
    expect(ok).toBe(true);
    expect(findUnit(after, "logrotate.service")?.active).toBe("inactive");
    expect(after.journal.at(-1)?.message).toBe("Finished logrotate.service - Rotate log files.");
  });

  test("a unit with a start error fails", () => {
    const broken = {
      ...stopUnit(system, "cups.service", NOW),
      units: system.units.map((unit) =>
        unit.name === "cups.service"
          ? { ...unit, active: "inactive" as const, startError: "Unable to read cupsd.conf" }
          : unit,
      ),
    };
    const { system: after, ok } = startUnit(broken, "cups.service", NOW);
    expect(ok).toBe(false);
    expect(findUnit(after, "cups.service")).toMatchObject({
      active: "failed",
      result: "exit-code",
    });
    expect(stopUnit(after, "cups.service", NOW)).toBe(after);
  });

  test("the display manager carries the session, cron does not", () => {
    expect(unitCarriesSession(system, "lightdm.service")).toBe(true);
    expect(unitCarriesSession(system, "cron.service")).toBe(false);
    const init = findProcess(system, 1);
    expect(init && carriesSession(system, init)).toBe(false);
  });
});
