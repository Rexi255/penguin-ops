import { expect, test } from "vitest";

import { formatFunction } from "./format-function";
import { parse } from "./parser";

/** The function that `input` defines, as `type` shows it. */
function format(input: string): string {
  const parsed = parse(input);
  const command = parsed.ok ? parsed.script.lists[0]?.first.commands[0] : undefined;
  if (command?.kind !== "function") {
    throw new Error(`expected a function: ${input}`);
  }
  return `\n${formatFunction(command)}\n`;
}

test("@differential simple commands, lists and redirections", () => {
  expect(format("f() { x=1 ls -l 2>&1 >out; a && ! b | c || d; }")).toBe(`
f () 
{ 
    x=1 ls -l 2>&1 > out;
    a && ! b | c || d
}
`);
});

test("@differential conditions and loops", () => {
  expect(format("f() { if a; then b; elif c; then d; else e; fi; }")).toBe(`
f () 
{ 
    if a; then
        b;
    else
        if c; then
            d;
        else
            e;
        fi;
    fi
}
`);
  expect(format("f() { while a; do b; done; until c; do d; done; for i in 1 2; do e; done; }"))
    .toBe(`
f () 
{ 
    while a; do
        b;
    done;
    until c; do
        d;
    done;
    for i in 1 2;
    do
        e;
    done
}
`);
  expect(format("f() { for i; do a; done; for ((i=0; i<3; i++)); do b; done; }")).toBe(`
f () 
{ 
    for i in "$@";
    do
        a;
    done;
    for ((i=0; i<3; i++))
    do
        b;
    done
}
`);
});

test("@differential case, groups, subshells and inner functions", () => {
  expect(format("f() { case $1 in a|b) c;; *) ;; esac; { d; }; (e; g) > h; ((x++)); }")).toBe(`
f () 
{ 
    case $1 in 
        a | b)
            c
        ;;
        *)
        ;;
    esac;
    { 
        d
    };
    ( e;
    g ) > h;
    ((x++))
}
`);
  expect(format("f() { g() { a; }; }")).toBe(`
f () 
{ 
    function g () 
    { 
        a
    }
}
`);
});

test("@differential a body that is no group gets braces", () => {
  expect(format("f() (a)")).toBe(`
f () 
{ 
    ( a )
}
`);
});

test("@differential a here-document", () => {
  expect(format("f() { if a; then cat <<E\nhi $x $(b) $((1 + 2))\n  c\nE\nfi; }")).toContain(
    "        cat <<E\nhi ${x} $(b) $((1 + 2))\n  c\nE\n",
  );
});
