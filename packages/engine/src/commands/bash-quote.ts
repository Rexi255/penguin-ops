// How bash writes values so that they can be read as shell input again, following bash 5.2's
// `sh_double_quote` (`export -p`), `sh_single_quote` (`set`), `sh_backslash_quote`
// (`printf %q`) and `ansic_quote`, which all of them use for values with control characters.

import { encodeUtf8 } from "../utf8";

/** The escapes of `$'...'` for control characters that have a letter. */
const LETTER_ESCAPES: ReadonlyMap<string, string> = new Map([
  ["\x07", "\\a"],
  ["\b", "\\b"],
  ["\x1b", "\\E"],
  ["\f", "\\f"],
  ["\n", "\\n"],
  ["\r", "\\r"],
  ["\t", "\\t"],
  ["\v", "\\v"],
  ["\\", "\\\\"],
  ["'", "\\'"],
]);

const CONTROL_CHARACTER = /\p{Cc}/u;

/** `$'...'` if `text` has control characters, which the other quotes cannot show. */
function ansiQuoted(text: string): string | undefined {
  if (!CONTROL_CHARACTER.test(text)) {
    return undefined;
  }
  const escaped = Array.from(text, (character) => {
    const letter = LETTER_ESCAPES.get(character);
    if (letter !== undefined || !CONTROL_CHARACTER.test(character)) {
      return letter ?? character;
    }
    return encodeUtf8(character)
      .map((byte) => `\\${byte.toString(8).padStart(3, "0")}`)
      .join("");
  });
  return `$'${escaped.join("")}'`;
}

/** The value of a variable as `export -p` and `declare -p` write it: `"a \$b"`. */
export function doubleQuoted(text: string): string {
  return ansiQuoted(text) ?? `"${text.replace(/["$\\`]/gu, "\\$&")}"`;
}

/** The value of a variable as `set` writes it: quoted only if it has special characters. */
export function quotedIfNeeded(text: string): string {
  const special = /[\s'"\\|&;()<>!{}*[\]?^$`]|^[~#]|[=:]~/u;
  return ansiQuoted(text) ?? (special.test(text) ? `'${text.replaceAll("'", "'\\''")}'` : text);
}

/** A word as `printf %q` writes it: a backslash before every special character. */
export function backslashQuoted(text: string): string {
  if (text === "") {
    return "''";
  }
  const special = /[\s'"\\|&;()<>!{}*[\]?^$`,]|^[~#]|(?<=[=:])~/gu;
  return ansiQuoted(text) ?? text.replace(special, "\\$&");
}
