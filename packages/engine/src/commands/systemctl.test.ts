import { describe, expect, test } from "vitest";

import { findUnit } from "../host-system";
import { systemIn, systemRunner, withTestSystem } from "../host-system-testing";
import { ago, systemctl } from "./systemctl";

const run = systemRunner([systemctl]);
const asRoot = (input: string, world = run("systemctl get-default").world) =>
  run(input, { user: "root", world });

/** A world in which cups does not start. */
const broken = withTestSystem((system) => ({
  ...system,
  units: system.units.map((unit) =>
    unit.name === "cups.service"
      ? { ...unit, active: "inactive", sub: "dead", startError: "Unable to read cupsd.conf" }
      : unit.name === "cron.service"
        ? { ...unit, load: "masked", active: "inactive", sub: "dead" }
        : unit,
  ),
}));

describe("systemctl status", () => {
  test("@differential shows a running service with its journal", () => {
    const { stdout, status } = run("systemctl status cron", { user: "bob" });
    expect(status).toBe(0);
    expect(stdout).toMatch(
      /^● cron\.service - Regular background program processing daemon\n {5}Loaded: loaded \(\/usr\/lib\/systemd\/system\/cron\.service; enabled; preset: enabled\)\n {5}Active: active \(running\) since Mon 2026-01-05 07:52:1\d UTC; 38min ago\n Invocation: [0-9a-f]{32}\n {7}Docs: man:cron\(8\)\n {3}Main PID: 661 \(cron\)\n/u,
    );
    expect(stdout).toContain(
      "     CGroup: /system.slice/cron.service\n             └─661 /usr/sbin/cron -f\n",
    );
    expect(stdout).toMatch(/\n\nJan 05 07:52:1\d ws01 systemd\[1\]: Start/u);
  });

  test("-n limits the journal, and other users do not see it", () => {
    const lines = (input: string, user = "bob") =>
      run(input, { user })
        .stdout.split("\n")
        .filter((line) => line.startsWith("Jan")).length;
    expect(lines("systemctl status -n 1 cron")).toBe(1);
    expect(lines("systemctl status -n0 cron")).toBe(0);
    expect(lines("systemctl status cron", "alice")).toBe(0);
    expect(run("systemctl status cron").stderr).toBe(
      "Warning: some journal files were not opened due to insufficient permissions.\n",
    );
  });

  test("several units, and units of other kinds", () => {
    const { stdout } = run("systemctl status ssh.socket init.scope user@1000.service");
    expect(stdout).toContain("\n\n● init.scope - System and Service Manager\n");
    expect(stdout).toContain("CGroup: /init.scope\n");
    expect(stdout).toContain("CGroup: /user.slice/user-1000.slice/user@1000.service\n");
  });

  test("a stopped service is exit status 3, an unknown one 4", () => {
    const { world } = asRoot("systemctl stop cron");
    const stopped = run("systemctl status cron", { world });
    expect(stopped.status).toBe(3);
    expect(stopped.stdout).toMatch(/^○ cron\.service/u);
    expect(stopped.stdout).toContain("   Duration: 38min ");
    expect(stopped.stdout).toMatch(/\n {3}Main PID: 661 \(code=/u);
    expect(run("systemctl status nope")).toMatchObject({
      status: 4,
      stderr: "Unit nope.service could not be found.\n",
    });
  });

  test("the state of the whole system and of a PID is not simulated", () => {
    expect(run("systemctl status").notice).toBe("status");
    expect(run("systemctl status 661").notice).toBe("status 661");
  });
});

describe("systemctl start, stop, restart and reload", () => {
  const stateIn = (world: ReturnType<typeof run>["world"], name: string) =>
    findUnit(systemIn(world), name);

  test("stop and start", () => {
    const stopped = asRoot("systemctl stop cron cups");
    expect(stopped.status).toBe(0);
    expect(stateIn(stopped.world, "cron.service")?.active).toBe("inactive");
    const started = asRoot("systemctl start cron", stopped.world);
    expect(stateIn(started.world, "cron.service")?.active).toBe("active");
  });

  test("restart gives a new process; try-restart leaves stopped units alone", () => {
    const restarted = asRoot("systemctl restart cron");
    expect(stateIn(restarted.world, "cron.service")?.mainPid).toBeGreaterThan(2000);
    const stopped = asRoot("systemctl stop cron").world;
    const tried = asRoot("systemctl try-restart cron", stopped);
    expect(stateIn(tried.world, "cron.service")?.active).toBe("inactive");
  });

  test("@differential reload keeps the process", () => {
    const reloaded = asRoot("systemctl reload ssh");
    expect(stateIn(reloaded.world, "ssh.service")?.mainPid).toBe(735);
    expect(systemIn(reloaded.world).journal.at(-1)?.message).toMatch(/^Reloaded ssh\.service/u);
    const either = asRoot("systemctl reload-or-restart ssh");
    expect(stateIn(either.world, "ssh.service")?.mainPid).toBe(735);
    expect(asRoot("systemctl reload cron")).toMatchObject({ status: 1 });
    expect(asRoot("systemctl reload cron").stderr).toContain("Job type reload is not applicable");
    expect(asRoot("systemctl stop ssh; systemctl reload ssh").stderr).toContain(
      "ssh.service is not active, cannot reload.\n",
    );
  });

  test.each([
    ["systemctl start nope", 5, "Failed to start nope.service: Unit nope.service not found.\n"],
    ["systemctl stop nope", 5, "Failed to stop nope.service: Unit nope.service not loaded.\n"],
    ["systemctl start", 1, "Too few arguments.\n"],
  ])("%s", (input, status, stderr) => {
    expect(run(input)).toMatchObject({ status, stderr });
  });

  test("@differential a normal user may not change units", () => {
    expect(run("systemctl stop cron")).toMatchObject({
      status: 1,
      stderr:
        "Failed to stop cron.service: Interactive authentication required.\n" +
        "See system logs and 'systemctl status cron.service' for details.\n",
    });
  });

  test("@differential units that fail, are masked or belong to systemd", () => {
    const failed = asRoot("systemctl start cups", broken);
    expect(failed).toMatchObject({ status: 1 });
    expect(failed.stderr).toMatch(/^Job for cups\.service failed because the control process/u);
    const shown = run("systemctl status cups", { world: failed.world });
    expect(shown.stdout).toMatch(/^× cups\.service/u);
    expect(shown.stdout).toContain("Active: failed (Result: exit-code) since");
    expect(run("systemctl --failed", { world: failed.world }).stdout).toContain(
      "● cups.service loaded failed failed CUPS Scheduler\n",
    );
    expect(asRoot("systemctl start cron", broken).stderr).toBe(
      "Failed to start cron.service: Unit cron.service is masked.\n",
    );
    expect(asRoot("systemctl stop init.scope").status).not.toBe(0);
  });

  test("a socket that is still open is named", () => {
    expect(asRoot("systemctl stop cups").stderr).toBe(
      "Stopping 'cups.service', but its triggering units are still active:\ncups.socket\n",
    );
  });

  test("stopping the desktop is not simulated", () => {
    expect(asRoot("systemctl stop lightdm").notice).toBe("stop lightdm.service");
  });
});

describe("systemctl enable and disable", () => {
  test("@differential change the link and is-enabled", () => {
    const disabled = asRoot("systemctl disable cron");
    expect(disabled.stderr).toContain(
      "Removed '/etc/systemd/system/multi-user.target.wants/cron.service'.\n",
    );
    expect(run("systemctl is-enabled cron", disabled)).toMatchObject({
      status: 1,
      stdout: "disabled\n",
    });
    expect(asRoot("systemctl enable cron", disabled.world).stderr).toContain(
      "Created symlink '/etc/systemd/system/multi-user.target.wants/cron.service' → '/usr/lib/systemd/system/cron.service'.\n",
    );
  });

  test("--now also stops or starts, -q is silent", () => {
    const disabled = asRoot("systemctl -q disable --now cron");
    expect(disabled.stderr).toBe("");
    expect(run("systemctl is-active cron", disabled).stdout).toBe("inactive\n");
    const enabled = asRoot("systemctl enable --now cron", disabled.world);
    expect(run("systemctl is-active cron", enabled).stdout).toBe("active\n");
  });

  test("@differential errors", () => {
    expect(asRoot("systemctl enable nope")).toMatchObject({
      status: 1,
      stderr: "Failed to enable unit: Unit nope.service does not exist\n",
    });
    expect(run("systemctl enable cron").stderr).toBe(
      "Failed to enable unit: Interactive authentication required.\n",
    );
    expect(asRoot("systemctl enable polkit").stderr).toMatch(
      /^The unit files have no installation/u,
    );
    expect(asRoot("systemctl disable --now polkit").status).toBe(0);
    expect(asRoot("systemctl disable cups").stderr).toContain("Disabling 'cups.service', but its");
  });
});

describe("systemctl asks about units", () => {
  test.each([
    ["systemctl is-active cron", "active\n", 0],
    ["systemctl is-active nope", "inactive\n", 4],
    ["systemctl is-active nope cron", "inactive\nactive\n", 0],
    ["systemctl is-active -q cron", "", 0],
    ["systemctl is-failed cron", "active\n", 1],
    ["systemctl is-enabled cron polkit", "enabled\nstatic\n", 0],
    ["systemctl is-enabled nope", "not-found\n", 4],
    ["systemctl get-default", "graphical.target\n", 0],
  ])("@differential %s", (input, stdout, status) => {
    expect(run(input)).toMatchObject({ stdout, status });
  });

  test("cat shows the unit files", () => {
    const { stdout } = run("systemctl cat cron ssh");
    expect(stdout).toMatch(/^# \/usr\/lib\/systemd\/system\/cron\.service\n\[Unit\]\n/u);
    expect(stdout).toContain("\n\n# /usr/lib/systemd/system/ssh.service\n");
    expect(run("systemctl cat nope")).toMatchObject({
      status: 1,
      stderr: "No files found for nope.service.\n",
    });
  });

  test("daemon-reload needs root", () => {
    expect(asRoot("systemctl daemon-reload")).toMatchObject({ status: 0, stderr: "" });
    expect(run("systemctl daemon-reload").status).toBe(1);
  });
});

describe("systemctl lists", () => {
  test("@differential list-units", () => {
    const { stdout } = run("systemctl");
    expect(stdout).toMatch(/^ {2}UNIT +LOAD +ACTIVE SUB +DESCRIPTION\n/u);
    expect(stdout).toMatch(/\n {2}cron\.service +loaded active running +Regular background/u);
    expect(stdout).toContain("\nLegend: LOAD   →");
    expect(stdout).toMatch(/\n\d+ loaded units listed\. Pass --all to see/u);
  });

  test("filters", () => {
    const names = (input: string) =>
      run(`${input} --no-legend --plain`)
        .stdout.trim()
        .split("\n")
        .map((line) => line.split(" ")[0]);
    expect(names("systemctl list-units 'cro*' ssh")).toEqual(["cron.service", "ssh.service"]);
    expect(names("systemctl -t timer").every((name) => name?.endsWith(".timer"))).toBe(true);
    expect(names("systemctl -a -t service")).toContain("logrotate.service");
    expect(names("systemctl --state=running -t service")).not.toContain("logrotate.service");
    expect(run("systemctl --failed").stdout).toContain("\n0 loaded units listed.\n");
    expect(run("systemctl --all").stdout).toContain("loaded units listed.\nTo show all");
  });

  test("@differential list-unit-files", () => {
    const { stdout } = run("systemctl list-unit-files -t service");
    expect(stdout).toMatch(/^UNIT FILE +STATE +PRESET\n/u);
    expect(stdout).toMatch(/\ncron\.service +enabled +enabled\n/u);
    expect(stdout).toMatch(/\n\n\d+ unit files listed\.\n$/u);
    expect(run("systemctl list-unit-files --state=static -q polkit").stdout).toBe(
      "polkit.service static -\n",
    );
  });
});

describe("systemctl errors and notices", () => {
  test("unknown verbs and options", () => {
    expect(run("systemctl foo")).toMatchObject({
      status: 1,
      stderr: "Unknown command verb 'foo'.\n",
    });
    expect(run("systemctl -Q")).toMatchObject({
      status: 1,
      stderr: "systemctl: invalid option -- 'Q'\n",
    });
  });

  test.each([
    ["systemctl reboot", "reboot"],
    ["systemctl mask cron", "mask"],
    ["systemctl --user status", "--user"],
  ])("%s is not simulated", (input, option) => {
    expect(run(input).notice).toBe(option);
  });

  test.each([
    [0, "now"],
    [5_000, "5s ago"],
    [125_000, "2min 5s ago"],
    [7_500_000, "2h 5min ago"],
    [90_000_000, "1 day 1h ago"],
    [200_000_000, "2 days ago"],
    [700_000_000, "1 week 1 day ago"],
  ])("@differential %i ms is %s", (milliseconds, text) => {
    expect(ago(milliseconds)).toBe(text);
  });
});
