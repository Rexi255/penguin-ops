// The comparisons of `sort` 9.7, following `src/sort.c` and gnulib's `strnumcmp.c` and
// `filevercmp.c`: numbers of any length (`-n`), numbers with a unit (`-h`), floating-point
// numbers (`-g`), month names (`-M`) and versions (`-V`). Debian's en_US.UTF-8 locale separates
// thousands with a comma, which `-n` and `-h` skip.

/** A comparison: negative, zero or positive, for `Array.prototype.sort`. */
export type Compare = (a: string, b: string) => number;

/** What sort.c's `blanks` table holds in Debian's locales: the blanks and the newline. */
export function isSortBlank(character: string | undefined): boolean {
  return character === " " || character === "\t" || character === "\n";
}

/** `text` without its leading blanks. */
function skipBlanks(text: string): string {
  let index = 0;
  while (isSortBlank(text[index])) {
    index++;
  }
  return text.slice(index);
}

/** A decimal number as text: `integer` has no leading and `fraction` no trailing zeros. */
interface Decimal {
  readonly negative: boolean;
  readonly integer: string;
  readonly fraction: string;
}

/** Reads the number at the start of `text`, after blanks; anything else is zero. */
function readDecimal(text: string): Decimal {
  const match = /^(-?)([\d,]*)(?:\.(\d*))?/u.exec(skipBlanks(text));
  const integer = (match?.[2] ?? "").replaceAll(",", "").replace(/^0+/u, "");
  const fraction = stripTrailingZeros(match?.[3] ?? "");
  const zero = integer === "" && fraction === "";
  return { negative: match?.[1] === "-" && !zero, integer, fraction };
}

function stripTrailingZeros(digits: string): string {
  let end = digits.length;
  while (end > 0 && digits[end - 1] === "0") {
    end--;
  }
  return digits.slice(0, end);
}

function compareText(a: string, b: string): number {
  if (a === b) {
    return 0;
  }
  return a < b ? -1 : 1;
}

/** gnulib's `strnumcmp`: compares the numbers at the start of `a` and `b`. */
export function compareNumeric(a: string, b: string): number {
  const x = readDecimal(a);
  const y = readDecimal(b);
  if (x.negative !== y.negative) {
    return x.negative ? -1 : 1;
  }
  const order =
    x.integer.length - y.integer.length ||
    compareText(x.integer, y.integer) ||
    compareText(x.fraction, y.fraction);
  return x.negative ? -order : order;
}

/** The units of `sort -h` in ascending order; `k` means `K`. */
const UNITS = "KMGTPEZYRQ";

/** sort.c's `find_unit_order`: the rank of the unit after the number, negative for `-1K`. */
function unitOrder(text: string): number {
  const match = /^(-?)((?:\d,?)*(?:\.\d*)?)(.?)/su.exec(skipBlanks(text));
  if (!/[1-9]/u.test(match?.[2] ?? "")) {
    return 0;
  }
  const unit = match?.[3] === "k" ? "K" : (match?.[3] ?? "");
  const order = unit === "" ? 0 : UNITS.indexOf(unit) + 1;
  return match?.[1] === "-" ? -order : order;
}

/** `sort -h`: compares the units first, then the numbers. */
export function compareHuman(a: string, b: string): number {
  return unitOrder(a) - unitOrder(b) || compareNumeric(a, b);
}

const FLOAT =
  /^[ \t\n\v\f\r]*([+-]?)(?:(inf(?:inity)?)|(nan)|0x([\da-f]+(?:\.[\da-f]*)?|\.[\da-f]+)(?:p([+-]?\d+))?|((?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?))/iu;

/** The number strtold(3) reads at the start of `text`, or `undefined` without one. */
function readFloat(text: string): number | undefined {
  const match = FLOAT.exec(text);
  if (match === null) {
    return undefined;
  }
  const sign = match[1] === "-" ? -1 : 1;
  if (match[2] !== undefined) {
    return sign * Infinity;
  }
  if (match[3] !== undefined) {
    return NaN;
  }
  if (match[4] !== undefined) {
    const [whole = "", fraction = ""] = match[4].split(".");
    const mantissa = parseInt(`0${whole}${fraction}`, 16) / 16 ** fraction.length;
    return sign * mantissa * 2 ** Number(match[5] ?? "0");
  }
  return sign * Number(match[6]);
}

/** `sort -g`: lines without a number come first, then NaN, then the numbers. */
export function compareGeneral(a: string, b: string): number {
  const rank = (value: number | undefined): number => {
    if (value === undefined) {
      return 0;
    }
    return Number.isNaN(value) ? 1 : 2;
  };
  const x = readFloat(a);
  const y = readFloat(b);
  if (x === undefined || y === undefined || rank(x) !== 2 || rank(y) !== 2) {
    return rank(x) - rank(y);
  }
  if (x === y) {
    return 0;
  }
  return x < y ? -1 : 1;
}

const MONTHS = "JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC".split(" ");

/** `sort -M`: the number of the month whose English short name starts `text`, or 0. */
function month(text: string): number {
  return MONTHS.indexOf(skipBlanks(text).slice(0, 3).toUpperCase()) + 1;
}

export function compareMonths(a: string, b: string): number {
  return month(a) - month(b);
}

/**
 * gnulib's `filevercmp`, the order of `sort -V` and `ls -v`: digits compare as numbers, `~`
 * sorts before everything, and file suffixes such as `.tar.gz` only decide a tie. `.`, `..` and
 * hidden names come first.
 */
export function compareVersions(a: string, b: string): number {
  if (a === "" || b === "") {
    return (a === "" ? 0 : 1) - (b === "" ? 0 : 1);
  }
  const rank = (name: string): number => {
    const special = [".", ".."].indexOf(name);
    if (special >= 0) {
      return special;
    }
    return name.startsWith(".") ? 2 : 3;
  };
  const x = rank(a);
  const y = rank(b);
  if (x !== y || x < 2) {
    return x - y;
  }
  return compareRevisions(withoutSuffix(a), withoutSuffix(b)) || compareRevisions(a, b);
}

/** The name without its file suffixes; at least one character stays. */
function withoutSuffix(name: string): string {
  return name.slice(0, 1) + name.slice(1).replace(/(?:\.[A-Za-z~][A-Za-z0-9~]*)+$/u, "");
}

/** The rank of a character that is no digit: the end, then digits, letters and other ones. */
function characterOrder(character: string | undefined): number {
  if (character === undefined) {
    return -1;
  }
  if (isDigit(character)) {
    return 0;
  }
  if (character === "~") {
    return -2;
  }
  const code = character.charCodeAt(0);
  return /^[A-Za-z]$/u.test(character) ? code : code + 256;
}

function isDigit(character: string | undefined): boolean {
  return character !== undefined && character >= "0" && character <= "9";
}

/** gnulib's `verrevcmp`: compares runs of other characters and numbers in turn. */
function compareRevisions(a: string, b: string): number {
  let i = 0;
  let j = 0;
  const inText = (text: string, index: number) => index < text.length && !isDigit(text[index]);
  while (i < a.length || j < b.length) {
    while (inText(a, i) || inText(b, j)) {
      const order = characterOrder(a[i]) - characterOrder(b[j]);
      if (order !== 0) {
        return order;
      }
      i++;
      j++;
    }
    const x = /^\d*/u.exec(a.slice(i))?.[0] ?? "";
    const y = /^\d*/u.exec(b.slice(j))?.[0] ?? "";
    const numberA = x.replace(/^0+/u, "");
    const numberB = y.replace(/^0+/u, "");
    const order = numberA.length - numberB.length || compareText(numberA, numberB);
    if (order !== 0) {
      return order;
    }
    i += x.length;
    j += y.length;
  }
  return 0;
}
