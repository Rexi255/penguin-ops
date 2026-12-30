// Errors and rare forms of the shell's builtins for scripts, and questions of commands that remove
// or replace files (ADR 0187).

import { expect, test } from "vitest";

import { replay } from "./transcript-testing";
const FILES = {
  "/home/alice/a": "a\n",
  "/home/alice/b": "b\n",
  "/home/alice/d/x": "x\n",
  "/home/alice/d/y": "y\n",
};
test("@differential break and continue: numbers and errors", () => {
  const transcript = `
$ for i in 1 2; do for j in 1 2; do echo $i$j; break 5; done; done
11
$ for i in 1 2; do echo $i; break 0; done; echo $?
1
bash: break: 0: loop count out of range
0
$ for i in 1 2; do echo $i; break x; done; echo not here
1
bash: break: x: numeric argument required
[1]
$ for i in 1 2; do echo $i; continue 1 2; done; echo not here
1
bash: continue: too many arguments
[1]
$ for i in 1 2; do echo $i; break -- 1; done
1
$ continue
bash: continue: only meaningful in a \`for', \`while', or \`until' loop
$ break --help
<option-not-simulated --help>
[1]
$ f() { break; }; for i in 1 2; do f; echo $i; done
bash: break: only meaningful in a \`for', \`while', or \`until' loop
1
bash: break: only meaningful in a \`for', \`while', or \`until' loop
2
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("@differential return and exit: numbers and errors", () => {
  const transcript = `
$ f() { return 300; }; f; echo $?
44
$ f() { return -1; }; f; echo $?
255
$ f() { return x; echo no; }; f; echo $?
bash: return: x: numeric argument required
2
$ f() { return 1 2; }; f; echo no
bash: return: too many arguments
[1]
$ f() { false; return; }; f; echo $?
1
$ return x
bash: return: x: numeric argument required
bash: return: can only \`return' from a function or sourced script
[2]
$ bash -c 'exit 300'; echo $?
44
$ bash -c 'exit x; echo no'; echo $?
bash: line 1: exit: x: numeric argument required
2
$ bash -c 'exit 1 2; echo no'; echo $?
bash: line 1: exit: too many arguments
1
$ bash -c 'false; exit'; echo $?
1
$ (exit 5; echo no); echo $?
5
$ exit --help
<option-not-simulated --help>
[1]
$ logout
<last-shell-not-simulated>
[1]
$ bash
$ logout x
bash: logout: not login shell: use \`exit'
[1]
$ exit
exit
[1]
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("a for loop with an invalid name fails without ending the input", () => {
  const transcript = `
$ for 1x in a b; do echo $1x; done; echo $?
bash: \`1x': not a valid identifier
1
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("! alone negates the exit status 0", () => {
  const transcript = `
$ !
[1]
$ ! ; echo $?
1
$ ! ! ; echo $?
0
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("the end of a script ends a here-document without its last line", () => {
  const transcript = `
$ printf 'echo a\\ncat << E; echo c\\nb' > s.sh; bash s.sh; echo $?
a
s.sh: line 3: warning: here-document at line 2 delimited by end-of-file (wanted \`E')
b
c
0
$ printf 'cat << A << B\\n1\\nA\\n2\\n' > s.sh; bash s.sh
s.sh: line 4: warning: here-document at line 3 delimited by end-of-file (wanted \`B')
2
$ printf 'cat << E\\nb\\n' > s.sh; sh s.sh
b
$ printf 'cat << E\\nb\\nE\\nif' > s.sh; bash s.sh
b
s.sh: line 4: syntax error: unexpected end of file
[2]
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("@differential shift", () => {
  const transcript = `
$ set -- a b c; shift 2; echo $@
c
$ shift x; echo no
bash: shift: x: numeric argument required
[1]
$ shift 1 2; echo no
bash: shift: too many arguments
[1]
$ shift -1
bash: shift: -1: shift count out of range
[1]
$ shift 1 ; echo $#
0
$ shift; echo $?
1
$ shift --help
<option-not-simulated --help>
[1]
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("@differential local and declare in functions", () => {
  const transcript = `
$ f() { local a=1 b; local; }; f
declare -- a="1"
declare -- b
$ f() { local 1x=2; echo $?; }; f
bash: local: \`1x=2': not a valid identifier
1
$ f() { x=in; local x+=more; echo $x; }; x=out; f; echo $x
more
in
$ f() { local x=1; g; echo $x; }; g() { x=2; local x=3; }; x=0; f; echo $x
2
0
$ f() { declare y=1; echo $y; }; f; echo "[$y]"
1
[]
$ f() { local v; echo "[$v]"; }; v=out; f
[]
$ f() { export e=1; local e=2; }; f; env | grep ^e=
e=1
$ local -r x=1
bash: local: can only be used in a function
[1]
$ f() { local -i x=1; }; f
<option-not-simulated -i>
[1]
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("@differential read: errors and options", () => {
  const transcript = `
$ read -n x v <<< a
bash: read: x: invalid number
[1]
$ read v < d
bash: read: read error: 0: Is a directory
[1]
$ read -t 1 v <<< a
<option-not-simulated -t>
[1]
$ printf 'a\\\\\\nb\\n' > c; read v < c; echo $v; read -r v < c; echo "$v"
ab
a\\
$ read -N 3 v w <<< "a b"; echo "[$v][$w]"
[a b][]
$ read -n 0 v <<< abc; echo "$? [$v]"
0 []
$ read a b c <<< "  1   2  "; echo "[$a][$b][$c]"
[1][2][]
$ IFS=: read a b c <<< "1::3:4"; echo "[$a][$b][$c]"
[1][][3:4]
$ read a <<< '\\ x '; echo "[$a]"
[ x]
$ read -d '' v <<< "two
> lines"; echo "$? $v"
1 two
lines
$ read -n 2 v
⌨ hello
$ echo $v
he
$ read v
⌨ a\\
⌨ b
$ echo $v
ab
$ read -s v
⌨^D
[1]
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("@differential questions with an answer from a pipe", () => {
  const transcript = `
$ echo y | rm -i a; ls
rm: remove regular file 'a'? b  d
$ echo n | rm -i b; ls b
rm: remove regular file 'b'? b
$ yes | rm -ri d; ls
rm: descend into directory 'd'? rm: remove regular file 'd/x'? rm: remove regular file 'd/y'? rm: remove directory 'd'? b
$ rm -i b < /dev/null; ls b
rm: remove regular file 'b'? b
$ echo 1 > a; echo n | cp -i a b; echo $?; cat b
cp: overwrite 'b'? 1
b
$ echo y | cp -i a b; cat b
cp: overwrite 'b'? 1
$ echo 2 > a; echo n | mv -i a b; echo $?; echo Yes | mv -i a b; cat b
mv: overwrite 'b'? 1
mv: overwrite 'b'? 2
$ echo 3 > a; echo n | ln -i a b; echo $?; echo y | ln -i a b; ls
ln: replace 'b'? 1
ln: replace 'b'? a  b
$ rm -i b < .
rm: remove regular file 'b'? 
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("questions on the terminal", () => {
  const transcript = `
$ rm -ri d
rm: descend into directory 'd'? ⌨ y
rm: remove regular file 'd/x'? ⌨ n
rm: remove regular file 'd/y'? ⌨ y
$ cp -i a b
cp: overwrite 'b'? ⌨ y
$ mv -i a b
mv: overwrite 'b'? ⌨^D
[1]
$ touch 1 2 3 4; rm -I 1 2 3 4
rm: remove 4 arguments? ⌨ n
$ rm -I 1 2 3 4
rm: remove 4 arguments? ⌨ yes
$ ls
a  b  d
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("@differential builtin, eval and source: rare forms", () => {
  const transcript = `
$ builtin
$ builtin echo hi
hi
$ builtin nope
bash: builtin: nope: not a shell builtin
[1]
$ builtin exec ls
<command-not-simulated>
[1]
$ cat() { echo mine; }; cat a; command cat a; unset -f cat; cat a
mine
a
a
$ eval
$ eval "exit" ; echo $?
<last-shell-not-simulated>
[1]
$ eval 'for i in 1 2; do echo $i; done'; eval 'echo $((1/0))'; echo no
1
2
bash: 1/0: division by 0 (error token is "0")
[1]
$ echo 'nope' > s; . ./s; bash -c '. ./s; eval nope'
bash: nope: command not found
./s: line 1: nope: command not found
bash: line 1: nope: command not found
[127]
$ echo 'x=$1; shift; echo $x $1' > s; set -- q; . ./s a b; echo $1
a b
q
$ echo 'if' > s; . ./s; bash -c '. ./s'
bash: ./s: line 2: syntax error: unexpected end of file
./s: line 2: syntax error: unexpected end of file
[2]
$ source -p /tmp s
<option-not-simulated -p>
[1]
$ . nope
bash: nope: No such file or directory
[1]
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});
