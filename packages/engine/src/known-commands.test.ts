import { describe, expect, test } from "vitest";

import { COMMANDS } from "./commands";
import { KNOWN_COMMANDS } from "./known-commands";

describe("KNOWN_COMMANDS", () => {
  test("holds bash builtins, coreutils and other Debian commands", () => {
    for (const name of ["export", "unset", "uniq", "sort", "chmod", "find", "nano"]) {
      expect(KNOWN_COMMANDS.has(name)).toBe(true);
    }
  });

  test("holds no command that the game simulates", () => {
    expect(
      COMMANDS.map((command) => command.name).filter((name) => KNOWN_COMMANDS.has(name)),
    ).toEqual([]);
  });

  test("holds no command that a default Debian 13 does not have", () => {
    for (const name of ["sudo", "curl", "vim", "nosuch"]) {
      expect(KNOWN_COMMANDS.has(name)).toBe(false);
    }
  });
});
