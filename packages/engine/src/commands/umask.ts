// The bash builtin `umask`, following bash 5.2's `umask.def`: shows or sets the permission bits
// that new files and directories do not get, as an octal number or in the symbolic form of
// `chmod`, which names the bits that stay allowed.

import { builtinError, defineBuiltin } from "../builtins";

const ALL_PERMISSIONS = 0o777;

/** The classes of the symbolic form with the position of their three bits. */
const CLASSES: readonly (readonly [letter: string, shift: number])[] = [
  ["u", 6],
  ["g", 3],
  ["o", 0],
];

const PERMISSIONS: ReadonlyMap<string, number> = new Map([
  ["r", 0o4],
  ["w", 0o2],
  ["x", 0o1],
]);

export const umask = defineBuiltin({
  name: "umask",
  options: ["p", "S"],
  simulated: ["p", "S"],
  usage: "umask [-p] [-S] [mode]",
  run: ({ session, name, options, operands, stdout, stderr }) => {
    const [mode] = operands;
    const symbolic = options.includes("S");
    if (mode === undefined) {
      const command = options.includes("p") ? `umask ${symbolic ? "-S " : ""}` : "";
      const mask = session.umask;
      stdout(`${command}${symbolic ? symbolicMask(mask) : mask.toString(8).padStart(4, "0")}\n`);
      return { exitStatus: 0 };
    }
    const parsed = /^[0-9]/u.test(mode) ? octalMask(mode) : parseSymbolic(mode, session.umask);
    if (typeof parsed === "string") {
      stderr(builtinError(name, parsed));
      return { exitStatus: 1 };
    }
    if (symbolic) {
      stdout(`${symbolicMask(parsed)}\n`);
    }
    return { exitStatus: 0, session: { ...session, umask: parsed } };
  },
});

/** The mask as the permissions it leaves: `u=rwx,g=rx,o=rx`. */
function symbolicMask(mask: number): string {
  return CLASSES.map(([letter, shift]) => {
    const bits = (~mask >> shift) & 0o7;
    const allowed = [...PERMISSIONS].filter(([, bit]) => (bits & bit) !== 0);
    return `${letter}=${allowed.map(([permission]) => permission).join("")}`;
  }).join(",");
}

/** The mask written in octal digits, or bash's message. */
function octalMask(text: string): number | string {
  const value = /^[0-7]+$/u.test(text) ? Number.parseInt(text, 8) : Infinity;
  return value > 0o7777 ? `${text}: octal number out of range` : value & ALL_PERMISSIONS;
}

/** The mask after the symbolic changes `text` to `mask`, or bash's message. */
function parseSymbolic(text: string, mask: number): number | string {
  let allowed = ~mask & ALL_PERMISSIONS;
  const characters = Array.from(text);
  let index = 0;
  for (;;) {
    let who = 0;
    let shift = CLASSES.find(([letter]) => letter === characters[index]);
    while (shift !== undefined || characters[index] === "a") {
      who |= shift === undefined ? ALL_PERMISSIONS : 0o7 << shift[1];
      index++;
      shift = CLASSES.find(([letter]) => letter === characters[index]);
    }
    who = who === 0 ? ALL_PERMISSIONS : who;
    let operator = characters[index] ?? "";
    if (!["+", "-", "="].includes(operator)) {
      return `\`${operator}': invalid symbolic mode operator`;
    }
    while (["+", "-", "="].includes(operator)) {
      index++;
      const start = allowed;
      let bits = 0;
      for (; index < characters.length; index++) {
        const character = characters[index] ?? "";
        const permission = PERMISSIONS.get(character);
        const copied = CLASSES.find(([letter]) => letter === character);
        if (permission === undefined && copied === undefined) {
          break;
        }
        bits |= permission ?? (start >> (copied?.[1] ?? 0)) & 0o7;
      }
      const change = (bits * 0o111) & who;
      allowed =
        operator === "+"
          ? allowed | change
          : operator === "-"
            ? allowed & ~change
            : (allowed & ~who) | change;
      operator = characters[index] ?? "";
    }
    if (index === characters.length) {
      return ~allowed & ALL_PERMISSIONS;
    }
    if (characters[index] !== ",") {
      return `\`${characters[index] ?? ""}': invalid symbolic mode character`;
    }
    index++;
  }
}
