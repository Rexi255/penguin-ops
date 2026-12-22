// Passwords of the simulated accounts (ADR 0188): the prompts of PAM's `pam_unix`, and the hashes
// in `/etc/shadow`. The hashes look like Debian's yescrypt, but come from SHA-512: the game only
// has to recognise a password again.

import type { CommandContext } from "../interpreter";
import { encodeUtf8 } from "../utf8";
import { sha512 } from "./checksum-hashes";
import { lineLength, UnansweredQuestion } from "./question";

const HASH_CHARACTERS = "./0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const SALT_LENGTH = 22;
const HASH_LENGTH = 43;

/** `length` characters of a hash's alphabet that follow from `text`. */
function digest(text: string, length: number): string {
  const hex = sha512(encodeUtf8(text));
  return Array.from({ length }, (_, index) =>
    HASH_CHARACTERS.charAt(Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16) % 64),
  ).join("");
}

function hashWithSalt(password: string, salt: string): string {
  return `$y$j9T$${salt}$${digest(`${salt}$${password}`, HASH_LENGTH)}`;
}

/** The password field for `password`; the salt follows from the user and the game time. */
export function hashPassword(password: string, user: string, now: number): string {
  return hashWithSalt(password, digest(`${user}:${String(now)}`, SALT_LENGTH));
}

/** Whether `password` belongs to the password field `field`, which is not empty. */
export function isPassword(password: string, field: string): boolean {
  const salt = /^\$y\$j9T\$([^$]+)\$/u.exec(field)?.[1];
  return salt !== undefined && hashWithSalt(password, salt) === field;
}

/**
 * Writes `prompt` to standard error and reads a line, without showing it if it is `hidden`. Returns
 * `undefined` at the end of the input. Throws an UnansweredQuestion if nobody can type.
 */
export function askLine(
  { stdin, stderr }: CommandContext,
  prompt: string,
  hidden: boolean,
): string | undefined {
  stderr(prompt);
  switch (stdin.kind) {
    case "terminal":
      if (stdin.readLine === undefined) {
        throw new UnansweredQuestion();
      }
      return stdin.readLine({ hidden });
    case "text": {
      const line = stdin.consume?.((rest) => lineLength(rest)) ?? "";
      return line === "" ? undefined : line.replace(/\n$/u, "");
    }
    case "directory":
      return undefined;
  }
}

/** How often `pam_unix` asks for a better password. */
const MAX_TRIES = 3;

/** The shortest password that a user other than root may choose. */
const MIN_LENGTH = 6;

/** Asks for a new password twice, like `pam_unix`; `undefined` after an error. */
export function askNewPassword(context: CommandContext, current?: string): string | undefined {
  const { session, stderr } = context;
  for (let attempt = 0; attempt < MAX_TRIES; attempt += 1) {
    const password = askLine(context, "New password: ", true);
    if (password === undefined || password === "") {
      stderr("No password has been supplied.\n");
      if (password === undefined) {
        return undefined;
      }
    } else if (session.credentials.uid !== 0 && password === current) {
      stderr("The password has not been changed.\n");
    } else if (session.credentials.uid !== 0 && Array.from(password).length < MIN_LENGTH) {
      stderr("You must choose a longer password.\n");
    } else {
      if (askLine(context, "Retype new password: ", true) === password) {
        return password;
      }
      stderr("Sorry, passwords do not match.\n");
      return undefined;
    }
  }
  return undefined;
}
