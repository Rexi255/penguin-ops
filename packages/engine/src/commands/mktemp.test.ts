import { describe, expect, test } from "vitest";

import { testShell, testWorld } from "./files-testing";
import { mktemp } from "./mktemp";

const run = testShell(testWorld({ "/home/alice/docs/": {}, "/srv/": {} }), [mktemp]);

describe("mktemp", () => {
  test("creates an empty file that only its owner may use", () => {
    const result = run("mktemp");
    expect(result.out).toMatch(/^\/tmp\/tmp\.[A-Za-z0-9]{10}\n$/u);
    expect(result.node(result.out.trim())).toMatchObject({
      kind: "file",
      mode: 0o600,
      content: "",
    });
    expect(result.status).toBe(0);
  });

  test("gives another name when one is taken", () => {
    const [first, second] = run("mktemp; mktemp").out.trim().split("\n");
    expect(second).not.toBe(first);
  });

  test("creates a directory with -d", () => {
    const result = run("mktemp -d");
    expect(result.node(result.out.trim())).toMatchObject({ kind: "directory", mode: 0o700 });
  });

  test("only writes a name with -u", () => {
    const result = run("mktemp -u");
    expect(result.node(result.out.trim())).toBeUndefined();
  });

  test.each([
    ["mktemp log.XXXX", /^log\.\w{4}\n$/u],
    ["mktemp docs/XXX.txt", /^docs\/\w{3}\.txt\n$/u],
    ["mktemp --suffix=.log aXXX", /^a\w{3}\.log\n$/u],
    ["mktemp -p docs", /^docs\/tmp\.\w{10}\n$/u],
    ["mktemp --tmpdir aXXX", /^\/tmp\/a\w{3}\n$/u],
    ["mktemp -t aXXX", /^\/tmp\/a\w{3}\n$/u],
    ["TMPDIR=docs mktemp", /^docs\/tmp\.\w{10}\n$/u],
    ["TMPDIR=docs mktemp -t -p /tmp aXXX", /^docs\/a\w{3}\n$/u],
  ])("%s", (input, name) => {
    expect(run(input).out).toMatch(name);
  });

  test.each([
    ["mktemp a", "too few X's in template ‘a’\n"],
    ["mktemp aXX", "too few X's in template ‘aXX’\n"],
    ["mktemp a b", "too many templates\nTry 'mktemp --help' for more information.\n"],
    ["mktemp --suffix=x a", "with --suffix, template ‘a’ must end in X\n"],
    ["mktemp --suffix=/x aXXX", "invalid suffix ‘/x’, contains directory separator\n"],
    ["mktemp -t a/XXX", "invalid template, ‘a/XXX’, contains directory separator\n"],
    ["mktemp -p docs /XXX", "invalid template, ‘/XXX’; with --tmpdir, it may not be absolute\n"],
    ["mktemp /srv/aXXX", "failed to create file via template ‘/srv/aXXX’: Permission denied\n"],
    [
      "mktemp -d nope/aXXX",
      "failed to create directory via template ‘nope/aXXX’: No such file or directory\n",
    ],
  ])("%s fails", (input, message) => {
    expect(run(input)).toMatchObject({ out: "", err: `mktemp: ${message}`, status: 1 });
  });

  test("keeps quiet with -q", () => {
    expect(run("mktemp -q /srv/aXXX")).toMatchObject({ out: "", err: "", status: 1 });
  });
});
