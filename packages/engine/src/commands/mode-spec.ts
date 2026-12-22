// File modes as gnulib's `modechange.c` reads them (`mode_compile` and `mode_adjust`), for
// `chmod`, `install -m` and `find -perm`: an octal number such as `755`, or symbolic changes such
// as `u+x`, `go=`, `g=u` and `a+X`, separated by commas. Without `u`, `g`, `o` or `a`, a symbolic
// change applies to everybody but leaves out the bits of the umask.

/** All bits that chmod(2) can change. */
const ALL_BITS = 0o7777;

const SETUID_SETGID = 0o6000;
const ANY_READ = 0o444;
const ANY_WRITE = 0o222;
const ANY_EXECUTE = 0o111;

/** The bits that belong to each letter of WHO, with the special bit of the class. */
const WHO_BITS: Readonly<Record<string, number>> = { u: 0o4700, g: 0o2070, o: 0o1007, a: ALL_BITS };

/** The bits of each permission letter; `X` depends on the file (see `adjustMode`). */
const PERMISSION_BITS: Readonly<Record<string, number>> = {
  r: ANY_READ,
  w: ANY_WRITE,
  x: ANY_EXECUTE,
  s: SETUID_SETGID,
  t: 0o1000,
  X: 0,
};

/** The bits that `g=u` and the like copy. */
const COPIED_BITS: Readonly<Record<string, number>> = { u: 0o700, g: 0o070, o: 0o007 };

type Operator = "=" | "+" | "-";

/** One change of a mode. */
export interface ModeChange {
  readonly operator: Operator;
  readonly kind: "bits" | "execute-if-any" | "copy";
  /** The bits the change may touch; 0 if WHO is missing, so the umask applies. */
  readonly affected: number;
  readonly value: number;
  /** The bits the text names; a directory's setuid and setgid bits change only if named. */
  readonly mentioned: number;
}

/** Reads a mode, or returns `undefined` if `text` is not one (`mode_compile`). */
export function parseMode(text: string): readonly ModeChange[] | undefined {
  if (/^[0-7]/u.test(text)) {
    const value = octalValue(text);
    if (value === undefined) {
      return undefined;
    }
    // With up to four digits, a directory keeps the setuid and setgid bits that are not named.
    const mentioned = text.length < 5 ? (value & SETUID_SETGID) | 0o1777 : ALL_BITS;
    return [{ operator: "=", kind: "bits", affected: ALL_BITS, value, mentioned }];
  }
  const changes: ModeChange[] = [];
  for (const clause of text.split(",")) {
    const parsed = parseClause(clause);
    if (parsed === undefined) {
      return undefined;
    }
    changes.push(...parsed);
  }
  return changes;
}

function octalValue(text: string): number | undefined {
  const value = /^[0-7]+$/u.test(text) ? Number.parseInt(text, 8) : Number.NaN;
  return value <= ALL_BITS ? value : undefined;
}

/** One clause between commas: letters of WHO, then one or more operators with permissions. */
function parseClause(clause: string): readonly ModeChange[] | undefined {
  const parts = /^([ugoa]*)((?:[-+=][^-+=]*)+)$/u.exec(clause);
  if (parts === null) {
    return undefined;
  }
  const [, who = "", actions = ""] = parts;
  const affected = Array.from(who).reduce((bits, letter) => bits | (WHO_BITS[letter] ?? 0), 0);
  const changes: ModeChange[] = [];
  for (const action of actions.match(/[-+=][^-+=]*/gu) ?? []) {
    const change = parseAction(action.slice(0, 1) as Operator, action.slice(1), affected);
    // An octal number ends its clause.
    if (change === undefined || (/^[0-7]/u.test(action.slice(1)) && !actions.endsWith(action))) {
      return undefined;
    }
    changes.push(change);
  }
  return changes;
}

function parseAction(
  operator: Operator,
  permissions: string,
  affected: number,
): ModeChange | undefined {
  if (/^[0-7]/u.test(permissions)) {
    const value = octalValue(permissions);
    if (value === undefined || affected !== 0) {
      return undefined;
    }
    return { operator, kind: "bits", affected: ALL_BITS, value, mentioned: ALL_BITS };
  }
  const copied = COPIED_BITS[permissions];
  if (copied !== undefined) {
    const mentioned = affected === 0 ? copied : affected & copied;
    return { operator, kind: "copy", affected, value: copied, mentioned };
  }
  if (!/^[rwxXst]*$/u.test(permissions)) {
    return undefined;
  }
  const value = Array.from(permissions).reduce(
    (bits, letter) => bits | (PERMISSION_BITS[letter] ?? 0),
    0,
  );
  return {
    operator,
    kind: permissions.includes("X") ? "execute-if-any" : "bits",
    affected,
    value,
    mentioned: affected === 0 ? value : affected & value,
  };
}

/** The mode of a file with the mode `mode` after `changes` (`mode_adjust`). */
export function adjustMode(
  mode: number,
  isDirectory: boolean,
  umask: number,
  changes: readonly ModeChange[],
): number {
  let current = mode;
  for (const change of changes) {
    const kept = isDirectory ? SETUID_SETGID & ~change.mentioned : 0;
    const bits = changedBits(change, current, isDirectory);
    const value = bits & (change.affected === 0 ? ~umask : change.affected) & ~kept;
    switch (change.operator) {
      case "=": {
        const preserved = (change.affected === 0 ? 0 : ~change.affected) | kept;
        current = (current & preserved) | value;
        break;
      }
      case "+":
        current |= value;
        break;
      case "-":
        current &= ~value;
        break;
    }
  }
  return current & ALL_BITS;
}

/** The bits of `change` for everybody, before WHO and the umask limit them. */
function changedBits(change: ModeChange, current: number, isDirectory: boolean): number {
  switch (change.kind) {
    case "bits":
      return change.value;
    case "execute-if-any":
      return change.value | (isDirectory || (current & ANY_EXECUTE) !== 0 ? ANY_EXECUTE : 0);
    case "copy": {
      const copied = change.value & current;
      return (
        ((copied & ANY_READ) !== 0 ? ANY_READ : 0) |
        ((copied & ANY_WRITE) !== 0 ? ANY_WRITE : 0) |
        ((copied & ANY_EXECUTE) !== 0 ? ANY_EXECUTE : 0)
      );
    }
  }
}
