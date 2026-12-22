// What `file` 5.46 finds in a text file, following `ascmagic.c`, `encoding.c`, `is_json.c` and
// `is_csv.c` and the few entries of its magic database that match the game's text files: scripts
// with a `#!` line, HTML, XML, JSON and CSV. The database's guesses for source code are not
// simulated; such files are plain text here.

import { encodeUtf8 } from "../utf8";

/** The description of a file, its MIME type and its encoding. */
export interface FileDescription {
  readonly text: string;
  readonly mimeType: string;
  readonly encoding: string;
}

const BINARY = "binary";

/** Lines longer than this many bytes are "very long" (`MAXLINELEN`). */
const LONG_LINE = 300;

/** `file` compares the first ten lines of a CSV file. */
const CSV_LINES = 10;

/** The interpreters whose scripts the magic database names, by the name of their program. */
const INTERPRETERS: readonly {
  readonly program: RegExp;
  readonly name: string;
  readonly mimeType: string;
}[] = [
  { program: /^(?:ba|rba)sh$/u, name: "Bourne-Again shell", mimeType: "text/x-shellscript" },
  { program: /^sh$/u, name: "POSIX shell", mimeType: "text/x-shellscript" },
  { program: /^dash$/u, name: "Dash shell", mimeType: "text/x-shellscript" },
  { program: /^zsh$/u, name: "Paul Falstad's zsh", mimeType: "text/x-shellscript" },
  { program: /^python[\d.]*$/u, name: "Python", mimeType: "text/x-script.python" },
  { program: /^awk$/u, name: "awk", mimeType: "text/x-awk" },
  { program: /^ruby$/u, name: "Ruby", mimeType: "text/x-ruby" },
  { program: /^node$/u, name: "Node.js", mimeType: "application/javascript" },
];

/** Describes the content of a regular file. */
export function classifyContent(content: string): FileDescription {
  if (content === "") {
    return { text: "empty", mimeType: "inode/x-empty", encoding: BINARY };
  }
  if (!isText(content)) {
    return { text: "data", mimeType: "application/octet-stream", encoding: BINARY };
  }
  const ascii = /^[\0-\x7f]*$/u.test(content);
  const encoding = ascii ? "us-ascii" : "utf-8";
  if (isJson(content)) {
    return { text: "JSON text data", mimeType: "application/json", encoding };
  }
  const bom = content.startsWith("\ufeff") ? " (with BOM)" : "";
  if (/^#![ \t]*\S*[/ ]perl\b/u.test(content)) {
    // This entry of the database writes the whole line itself.
    return { text: "Perl script text executable", mimeType: "text/x-perl", encoding };
  }
  const code = ascii ? "ASCII" : `Unicode text, UTF-8${bom}`;
  const type = textType(content);
  if (type === undefined && isCsv(content)) {
    return { text: `CSV ${code} text`, mimeType: "text/csv", encoding };
  }
  const prefix = type === undefined ? "" : `${type.name}, `;
  const executable = type?.script === true ? " executable" : "";
  return {
    text: `${prefix}${code} text${executable}${lineNotes(content)}`,
    mimeType: type?.mimeType ?? "text/plain",
    encoding,
  };
}

/** Whether `content` has only control characters that occur in text: BEL to CR, ESC and U+0080 on. */
function isText(content: string): boolean {
  return Array.from(content).every((character) => {
    const code = character.codePointAt(0) ?? 0;
    return (code >= 0x20 && code !== 0x7f) || (code >= 0x07 && code <= 0x0d) || code === 0x1b;
  });
}

interface TextType {
  readonly name: string;
  readonly mimeType: string;
  readonly script: boolean;
}

function textType(content: string): TextType | undefined {
  const interpreter = /^#![ \t]*(([^\s]+)(?:[ \t]+([^\s]+))?[^\r\n]*)/u.exec(content);
  if (interpreter !== null) {
    const [, line = "", path = "", argument] = interpreter;
    const usesEnv = path.endsWith("/env") && argument !== undefined;
    const program = usesEnv ? argument : path.slice(path.lastIndexOf("/") + 1);
    const known = INTERPRETERS.find((candidate) => candidate.program.test(program));
    return known === undefined
      ? { name: `a ${line.trimEnd()} script`, mimeType: "text/plain", script: true }
      : { name: `${known.name} script`, mimeType: known.mimeType, script: true };
  }
  const start = content.replace(/^\ufeff/u, "").trimStart();
  const xml = /^<\?xml version=["']([\d.]+)["']/u.exec(start);
  if (xml !== null) {
    return { name: `XML ${xml[1] ?? ""} document`, mimeType: "text/xml", script: false };
  }
  if (/^<(?:!doctype html|html|head|title|body)\b/iu.test(start)) {
    return { name: "HTML document", mimeType: "text/html", script: false };
  }
  return undefined;
}

/** Whether `content` is one JSON object or array. */
function isJson(content: string): boolean {
  if (!/^\s*[[{]/u.test(content)) {
    return false;
  }
  try {
    JSON.parse(content);
    return true;
  } catch {
    return false;
  }
}

/** `csv_parse`: at least two lines, and the same number of commas in each (up to the tenth). */
function isCsv(content: string): boolean {
  let expected = 0;
  let commas = 0;
  let lines = 0;
  let quoted = false;
  for (const character of content) {
    if (character === '"') {
      quoted = !quoted;
    } else if (!quoted && character === ",") {
      commas++;
    } else if (!quoted && character === "\n") {
      lines++;
      if (commas === 0 || (expected !== 0 && commas !== expected)) {
        return false;
      }
      expected = commas;
      commas = 0;
      if (lines === CSV_LINES) {
        return true;
      }
    }
  }
  return lines > 1;
}

/** The notes about long lines, line ends, escape sequences and overstriking. */
function lineNotes(content: string): string {
  const longest = content
    .split(/\r\n|[\n\r\x85]/u)
    .reduce((longestLine, line) => Math.max(longestLine, encodeUtf8(line).length), 0);
  let notes = longest > LONG_LINE ? `, with very long lines (${String(longest)})` : "";
  const hasCrlf = content.includes("\r\n");
  const hasCr = /\r(?!\n)/u.test(content);
  const hasNel = content.includes("\x85");
  const hasLf = /(?:^|[^\r])\n/u.test(content);
  if (!hasCrlf && !hasCr && !hasNel && !hasLf) {
    notes += ", with no line terminators";
  } else if (hasCrlf || hasCr || hasNel) {
    const kinds = [
      ...(hasCrlf ? ["CRLF"] : []),
      ...(hasCr ? ["CR"] : []),
      ...(hasLf ? ["LF"] : []),
      ...(hasNel ? ["NEL"] : []),
    ];
    notes += `, with ${kinds.join(", ")} line terminators`;
  }
  if (content.includes("\x1b")) {
    notes += ", with escape sequences";
  }
  if (content.includes("\b")) {
    notes += ", with overstriking";
  }
  return notes;
}
