// Who may use `sudo` (ADR 0188), and what it does in the world of a game.

import { type BaseWorld, baseWorldSchema, playgroundSchema } from "@penguin-ops/content";
import { createGameClock } from "@penguin-ops/engine";
import { expect, test } from "vitest";

import { runPlaygroundInput, startPlayground } from "./playground";
import { mayUseSudo, SUDO_RANK } from "./sudo-rank";

const START = Date.UTC(2026, 0, 5, 8, 0, 0);

const WORLD: BaseWorld = baseWorldSchema.parse({
  format: 1,
  id: "office",
  hosts: [
    {
      name: "desk",
      groups: [
        { name: "root", gid: 0 },
        { name: "sudo", gid: 27 },
        { name: "shadow", gid: 42 },
      ],
      users: [{ name: "root", uid: 0 }],
      files: { "/etc/hostname": "desk\n" },
    },
  ],
});

/** The output of `input` in a new visit to the playground. */
function outputOf(input: string, usesSudo?: boolean): string {
  const clock = createGameClock(START);
  const playground = playgroundSchema.parse({ format: 1, start: {} });
  const access = usesSudo === undefined ? {} : { usesSudo };
  const session = startPlayground({ playground, world: WORLD, player: "max", ...access }, clock);
  const result = runPlaygroundInput(session, input, { clock, terminal: { columns: 80 } });
  return result.kind === "ran" ? result.output : result.kind;
}

test.each([
  ["intern", false],
  ["trainee", false],
  [SUDO_RANK, true],
  ["linux-admin", true],
  ["nobody", false],
])("the rank %s: %s", (rank, expected) => {
  expect(mayUseSudo(["intern", "trainee", SUDO_RANK, "linux-admin"], rank)).toBe(expected);
});

test("without the rank in the content nobody may use sudo", () => {
  expect(mayUseSudo(["intern"], "intern")).toBe(false);
});

test("a player without the rank gets the error of the real sudo", () => {
  expect(outputOf("sudo whoami")).toBe("max is not in the sudoers file.\n");
});

test("a player with the rank is root with sudo and can add users", () => {
  const input =
    "sudo whoami; sudo useradd tux; tail -n 1 /etc/passwd; ls -l /etc/shadow | cut -c 1-24";
  expect(outputOf(input, true)).toBe(
    "root\ntux:x:1001:1001::/home/tux:/bin/sh\n" + "-rw-r----- 1 root shadow\n",
  );
});

test("the world starts with the files of its accounts", () => {
  expect(outputOf("tail -n 1 /etc/passwd; grep sudo /etc/group; cat /etc/shadow")).toBe(
    "max:x:1000:1000::/home/max:/bin/bash\nsudo:x:27:\ncat: /etc/shadow: Permission denied\n",
  );
});
