// The format directives of `stat` 9.7 (`-c` and `--printf`), following `print_it` and `print_stat` in
// `src/stat.c`: `%` with flags, a width and a precision, then a letter; `--printf` also reads
// backslash escapes. The game keeps one time per file, so the access, change and birth times are
// the time of the last change; every file is on one ext4 file system, the device 8,1 mounted at `/`,
// but `/dev/null`, which is on the kernel's file system for devices at `/dev`.

import {
  type DeviceNumbers,
  FILE_SYSTEM_BLOCK_SIZE,
  fileStatus,
  modeString,
  STAT_BLOCK_SIZE,
} from "../file-status";
import type { FsNode } from "../fs-node";
import { inodeNumber } from "../inode";
import { shellQuoteAlways } from "../quote";
import { decodeUtf8, encodeUtf8 } from "../utf8";
import type { Host } from "../world";
import { fullTime, groupName, nanoseconds, ownerName } from "./file-details";

/** The device 8,1 (`/dev/sda1`), which holds every file. */
const DISK: DeviceNumbers = { major: 8, minor: 1 };

/** The device of the file system at `/dev` (devtmpfs). */
const DEVTMPFS: DeviceNumbers = { major: 0, minor: 5 };

const NO_DEVICE: DeviceNumbers = { major: 0, minor: 0 };

/** A device as one number (`makedev`). */
function deviceNumber({ major, minor }: DeviceNumbers): number {
  return major * 256 + minor;
}

/** The type bits of a mode (`S_IFREG`, `S_IFDIR`, `S_IFLNK` and `S_IFCHR`). */
const TYPE_BITS: Readonly<Record<FsNode["kind"], number>> = {
  file: 0o100000,
  directory: 0o040000,
  symlink: 0o120000,
  "character-device": 0o020000,
};

/** A file that `stat` shows. */
export interface StatFile {
  /** The operand as written. */
  readonly name: string;
  readonly node: FsNode;
  /** The canonical absolute path. */
  readonly path: string;
  readonly host: Host;
}

/** The kind of a file as `%F` writes it. */
export function fileTypeName(node: FsNode): string {
  switch (node.kind) {
    case "directory":
      return "directory";
    case "file":
      return node.content === "" ? "regular empty file" : "regular file";
    case "symlink":
      return "symbolic link";
    case "character-device":
      return "character special file";
  }
}

/** The value of the directive `letter`, or `undefined` if `stat` has none. */
function directive(file: StatFile, letter: string, modifier: string): string | number | undefined {
  const { node, host } = file;
  const status = fileStatus(node);
  const mode = TYPE_BITS[status.kind] | status.mode;
  const isDevice = node.kind === "character-device";
  const device = isDevice ? DEVTMPFS : DISK;
  const own = status.device ?? NO_DEVICE;
  if (modifier !== "") {
    // %Hd and %Ld: the major and the minor number of a device.
    const { major, minor } = letter === "d" ? device : own;
    return letter === "d" || letter === "r" ? (modifier === "H" ? major : minor) : undefined;
  }
  switch (letter) {
    case "a":
      return status.mode.toString(8);
    case "A":
      return modeString(status.kind, status.mode);
    case "b":
      return status.blocks;
    case "B":
      return STAT_BLOCK_SIZE;
    case "d":
      return deviceNumber(device);
    case "D":
      return deviceNumber(device).toString(16);
    case "f":
      return mode.toString(16);
    case "F":
      return fileTypeName(node);
    case "g":
      return status.group;
    case "G":
      return groupName(host, status) ?? "UNKNOWN";
    case "h":
      return status.links;
    case "i":
      return inodeNumber(node, file.path);
    case "m":
      return isDevice ? "/dev" : "/";
    case "n":
      return file.name;
    case "N":
      return (
        shellQuoteAlways(file.name) +
        (node.kind === "symlink" ? ` -> ${shellQuoteAlways(node.target)}` : "")
      );
    case "o":
      return FILE_SYSTEM_BLOCK_SIZE;
    case "r":
      return deviceNumber(own);
    case "t":
      return isDevice ? own.major.toString(16) : 0;
    case "T":
      return isDevice ? own.minor.toString(16) : 0;
    case "s":
      return status.size;
    case "u":
      return status.owner;
    case "U":
      return ownerName(host, status) ?? "UNKNOWN";
    case "w":
    case "x":
    case "y":
    case "z":
      return fullTime(status.mtime);
    case "W":
    case "X":
    case "Y":
    case "Z":
      return Math.floor(status.mtime / 1000);
    default:
      return undefined;
  }
}

/** The value with the flags, the width and the precision of its directive. */
function pad(
  value: string | number,
  letter: string,
  flags: string,
  width: number,
  precision: number | undefined,
): string {
  let text = String(value);
  if (letter === "a" && flags.includes("#") && !text.startsWith("0")) {
    text = `0${text}`;
  }
  if (typeof value === "string" && letter !== "a" && precision !== undefined) {
    text = text.slice(0, precision);
  }
  if (flags.includes("-")) {
    return text.padEnd(width);
  }
  const zeros = flags.includes("0") && (typeof value === "number" || "aDf".includes(letter));
  return text.padStart(width, zeros ? "0" : " ");
}

const SIMPLE_ESCAPES: Readonly<Record<string, string>> = {
  a: "\x07",
  b: "\b",
  e: "\x1b",
  f: "\f",
  n: "\n",
  r: "\r",
  t: "\t",
  v: "\v",
  '"': '"',
  "\\": "\\",
};

/** The text of a format for a file, with the warnings `stat` writes while it reads the format. */
export interface FormattedStat {
  /** `undefined` if the escapes give bytes that are not valid UTF-8. */
  readonly text: string | undefined;
  readonly warnings: readonly string[];
}

/** Writes `format` for `file`; `escapes` is true for `--printf`. */
export function formatStat(format: string, file: StatFile, escapes: boolean): FormattedStat {
  const bytes: number[] = [];
  const warnings: string[] = [];
  const add = (text: string) => bytes.push(...encodeUtf8(text));
  const directivePattern = /%([-+ 0#']*)(\d*)(?:\.(\d*))?([HL]?)([^])?/uy;
  const escapePattern = /\\(?:([0-7]{1,3})|x([0-9A-Fa-f]{1,2})|([^])|$)/uy;
  let index = 0;
  while (index < format.length) {
    const character = String.fromCodePoint(format.codePointAt(index) ?? 0);
    if (character === "%") {
      directivePattern.lastIndex = index;
      const [whole = "%", flags = "", width = "", precision, modifier = "", letter = ""] =
        directivePattern.exec(format) ?? [];
      index += whole.length;
      if (letter === "%" || letter === "") {
        add(whole === "%%" ? "%" : whole);
        continue;
      }
      const value = directive(file, letter, modifier);
      if (value === undefined) {
        add("?");
      } else if ("WXYZ".includes(letter) && precision !== undefined) {
        // `%.3Y` writes that many digits of the fraction; `%.Y` all nine.
        const digits = precision === "" ? 9 : Number(precision);
        const fraction = nanoseconds(fileStatus(file.node).mtime).padEnd(digits, "0");
        const seconds =
          digits === 0 ? String(value) : `${String(value)}.${fraction.slice(0, digits)}`;
        add(pad(seconds, letter, flags, Number(width), undefined));
      } else {
        const digits = precision === undefined ? undefined : Number(precision);
        add(pad(value, letter, flags, Number(width), digits));
      }
    } else if (character === "\\" && escapes) {
      escapePattern.lastIndex = index;
      const [whole = "\\", octal, hex, letter] = escapePattern.exec(format) ?? [];
      index += whole.length;
      if (octal !== undefined) {
        bytes.push(Number.parseInt(octal, 8) & 0xff);
      } else if (hex !== undefined) {
        bytes.push(Number.parseInt(hex, 16));
      } else if (letter === undefined) {
        warnings.push("warning: backslash at end of format");
        add("\\");
      } else {
        const escape = SIMPLE_ESCAPES[letter];
        if (escape === undefined) {
          warnings.push(`warning: unrecognized escape '\\${letter}'`);
        }
        add(escape ?? letter);
      }
    } else {
      index += character.length;
      add(character);
    }
  }
  return { text: decodeUtf8(bytes), warnings };
}
