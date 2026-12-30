// The escapes of `$'…'` (ADR 0191), following bash's `ansicstr`: `\a \b \e \E \f \n \r \t \v`, `\\`,
// `\'`, `\"` and `\?`, one to three octal digits, `\xHH`, `\uHHHH`, `\UHHHHHHHH` and `\cX` for
// Ctrl+X. Every other backslash stays. The text ends at a NUL byte.

import { decodeUtf8, encodeCodePoint, encodeUtf8, isScalarValue } from "./utf8";

const SIMPLE_ESCAPES: Readonly<Record<string, string>> = {
  a: "\x07",
  b: "\b",
  e: "\x1b",
  E: "\x1b",
  f: "\f",
  n: "\n",
  r: "\r",
  t: "\t",
  v: "\v",
  "\\": "\\",
  "'": "'",
  '"': '"',
  "?": "?",
};

const ESCAPE =
  /\\(?:([0-7]{1,3})|x([0-9A-Fa-f]{1,2})|u([0-9A-Fa-f]{1,4})|U([0-9A-Fa-f]{1,8})|c([^])|([^]))/gu;

/** The text that `$'source'` stands for; `undefined` if its bytes are not valid UTF-8. */
export function decodeAnsiC(source: string): string | undefined {
  const bytes: number[] = [];
  let position = 0;
  for (const match of source.matchAll(ESCAPE)) {
    const [whole, octal, hex, short, long, control, other = ""] = match;
    bytes.push(...encodeUtf8(source.slice(position, match.index)));
    position = match.index + whole.length;
    if (octal !== undefined) {
      bytes.push(Number.parseInt(octal, 8) & 0xff);
    } else if (hex !== undefined) {
      bytes.push(Number.parseInt(hex, 16));
    } else if (short !== undefined || long !== undefined) {
      const codePoint = Number.parseInt(short ?? long ?? "", 16);
      if (!isScalarValue(codePoint)) {
        return undefined;
      }
      bytes.push(...encodeCodePoint(codePoint));
    } else if (control !== undefined) {
      bytes.push(control === "?" ? 0x7f : (control.codePointAt(0) ?? 0) & 0x1f);
    } else {
      bytes.push(...encodeUtf8(SIMPLE_ESCAPES[other] ?? whole));
    }
  }
  bytes.push(...encodeUtf8(source.slice(position)));
  const end = bytes.indexOf(0);
  return decodeUtf8(end === -1 ? bytes : bytes.slice(0, end));
}
