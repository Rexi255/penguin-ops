import { describe, expect, test } from "vitest";

import { file } from "./file";
import { testShell, testWorld } from "./files-testing";

/** The description of a file with `content`. */
function describeContent(content: string, options = "-b"): string {
  const world = testWorld({ "/home/alice/x": content });
  return testShell(world, [file])(`file ${options} x`).out.trimEnd();
}

const run = testShell(
  testWorld({
    "/home/alice/a.txt": "hello\n",
    "/home/alice/run.sh": "#!/bin/bash\necho hi\n",
    "/home/alice/secret": { content: "x", owner: "root", mode: 0o600 },
    "/home/alice/odd": { content: "x", owner: "root", mode: 0o603 },
    "/home/alice/suid": { content: "x\n", mode: 0o6755 },
    "/srv/closed/": { mode: 0o700 },
  }),
  [file],
);

describe("the content of a file", () => {
  test.each([
    ["", "empty"],
    ["hello\n", "ASCII text"],
    ["hello", "ASCII text, with no line terminators"],
    ["grüße\n", "Unicode text, UTF-8 text"],
    ["\ufeffa\n", "Unicode text, UTF-8 (with BOM) text"],
    ["a\r\nb\r\n", "ASCII text, with CRLF line terminators"],
    ["a\r\nb\n", "ASCII text, with CRLF, LF line terminators"],
    ["a\rb\r", "ASCII text, with CR line terminators"],
    ["a\x85\n", "Unicode text, UTF-8 text, with LF, NEL line terminators"],
    [`${"x".repeat(400)}\n`, "ASCII text, with very long lines (400)"],
    ["\x1b[1mbold\n", "ASCII text, with escape sequences"],
    ["a\b_\n", "ASCII text, with overstriking"],
    ["a\0b", "data"],
    ["#!/bin/bash\n", "Bourne-Again shell script, ASCII text executable"],
    ["#!/bin/sh\n", "POSIX shell script, ASCII text executable"],
    ["#!/usr/bin/env python3\n", "Python script, ASCII text executable"],
    ["#! /usr/bin/perl -w\n", "Perl script text executable"],
    ["#!/opt/tool -x\n", "a /opt/tool -x script, ASCII text executable"],
    ['{"a": 1}\n', "JSON text data"],
    ["[1, 2]\n", "JSON text data"],
    ["{ not json }\n", "ASCII text"],
    ["<!DOCTYPE html>\n<html></html>\n", "HTML document, ASCII text"],
    ['<?xml version="1.0"?>\n', "XML 1.0 document, ASCII text"],
    ['a,b\n1,"2,\n3"\n', "CSV ASCII text"],
    ["a,b\n".repeat(12), "CSV ASCII text"],
    ["a,b\n1\n", "ASCII text"],
    ["a,b\n1,2,3\n", "ASCII text"],
  ])("%j is %s @differential", (content, description) => {
    expect(describeContent(content)).toBe(description);
  });

  test.each([
    ["hello\n", "-bi", "text/plain; charset=us-ascii"],
    ["ä\n", "-b --mime-type", "text/plain"],
    ["ä\n", "-b --mime-encoding", "utf-8"],
    ["", "-bi", "inode/x-empty; charset=binary"],
    ["#!/bin/sh\n", "-b --mime-type", "text/x-shellscript"],
    ["{}", "-b --mime-type --mime-encoding", "application/json; charset=us-ascii"],
  ])("%j with %s is %s", (content, options, description) => {
    expect(describeContent(content, options)).toBe(description);
  });
});

describe("file", () => {
  test("aligns the descriptions of several files", () => {
    expect(run("file a.txt run.sh /tmp nope").out).toBe(
      "a.txt:  ASCII text\n" +
        "run.sh: Bourne-Again shell script, ASCII text executable\n" +
        "/tmp:   sticky, directory\n" +
        "nope:   cannot open `nope' (No such file or directory)\n",
    );
  });

  test.each([
    [
      "file -N a.txt run.sh",
      "a.txt: ASCII text\nrun.sh: Bourne-Again shell script, ASCII text executable\n",
    ],
    ["file -F ' =>' a.txt", "a.txt => ASCII text\n"],
    ["file -0 a.txt", "a.txt\0: ASCII text\n"],
    ["file -hL suid", "suid: setuid, setgid, ASCII text\n"],
    ["file -i /tmp", "/tmp: inode/directory; charset=binary\n"],
    [
      "file secret odd",
      "secret: regular file, no read permission\nodd:    writable, executable, regular file, no read permission\n",
    ],
    ["file /srv/closed/x", "/srv/closed/x: cannot open `/srv/closed/x' (Permission denied)\n"],
    ["echo hi | file -", "/dev/stdin: ASCII text\n"],
    ["file - < /tmp", "/dev/stdin: directory\n"],
  ])("%s", (input, out) => {
    expect(run(input)).toMatchObject({ out, err: "", status: 0 });
  });

  test("shows its usage without files and for unknown options @differential", () => {
    expect(run("file").err).toMatch(/^Usage: file \[-bcCdEhikLlNnprsSvzZ0\]/u);
    const invalid = run("file -x a.txt");
    expect(invalid.err).toMatch(/^file: invalid option -- 'x'\nUsage: file/u);
    expect(invalid.status).toBe(1);
  });

  test("does not simulate the terminal as input and other options", () => {
    expect(run("file -").notice?.key).toBe("terminal-input-not-simulated");
    expect(run("file -z a.txt").notice).toMatchObject({ option: "-z" });
  });
});
