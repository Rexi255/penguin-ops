// Scripts and the shells as programs: `bash`, `sh`, `./script.sh` (ADR 0187).

import { expect, test } from "vitest";

import { replay } from "./transcript-testing";
const FILES = {
  "/tmp/": { mode: 0o1777 },
  "/etc/passwd": "root:x:0:0:root:/root:/bin/bash\n",
  "/home/alice/hi.sh": {
    mode: 0o755,
    content:
      '#!/bin/bash\n# greets\necho "$0 says hi to ${1}"\nfor a in "$@"; do\n  echo "- $a"\ndone\ncd /tmp\nx=5\nexit 3\n',
  },
  "/home/alice/err.sh":
    "echo start\nnope\ncd /nowhere\nls missing\n[ 1 -eq a ]\necho $((1/0)); echo same line\necho next\nfi\necho never\n",
  "/home/alice/open.sh": 'echo one\nif true; then\necho "two"\n',
  "/home/alice/quote.sh": 'echo one\necho "two\n',
};

test("running a script", () => {
  const transcript = `
$ ./hi.sh Tux "a b"; echo $?; pwd; echo "[$x]"
./hi.sh says hi to Tux
- Tux
- a b
3
/home/alice
[]
$ bash hi.sh x
hi.sh says hi to x
- x
[3]
$ sh hi.sh x
hi.sh says hi to x
- x
[3]
$ hi.sh
bash: hi.sh: command not found
[127]
$ PATH=$PATH:$HOME hi.sh y
/home/alice/hi.sh says hi to y
- y
[3]
$ PATH=$PATH:~; hi.sh z; type hi.sh; which hi.sh
/home/alice/hi.sh says hi to z
- z
hi.sh is /home/alice/hi.sh
/home/alice/hi.sh
$ ./hi.sh q | wc -l
2
$ ./hi.sh q > out.txt; cat out.txt
./hi.sh says hi to q
- q
$ find . -name hi.sh -exec {} F \\;
./hi.sh says hi to F
- F
$ echo G | xargs ./hi.sh
./hi.sh says hi to G
- G
[123]
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("errors of paths", () => {
  const transcript = `
$ ./nope.sh
bash: ./nope.sh: No such file or directory
[127]
$ ./err.sh
bash: ./err.sh: Permission denied
[126]
$ /tmp
bash: /tmp: Is a directory
[126]
$ ./hi.sh/x
bash: ./hi.sh/x: Not a directory
[126]
$ chmod +x err.sh; ./err.sh
start
./err.sh: line 2: nope: command not found
./err.sh: line 3: cd: /nowhere: No such file or directory
ls: cannot access 'missing': No such file or directory
./err.sh: line 5: [: a: integer expression expected
./err.sh: line 6: 1/0: division by 0 (error token is "0")
next
./err.sh: line 8: syntax error near unexpected token \`fi'
./err.sh: line 8: \`fi'
[2]
$ bash nope.sh
bash: nope.sh: No such file or directory
[127]
$ bash /tmp
bash: /tmp: Is a directory
[126]
$ sh nope.sh
sh: 0: cannot open nope.sh: No such file
[2]
$ xargs ./err.sh < /dev/null
start
./err.sh: line 2: nope: command not found
./err.sh: line 3: cd: /nowhere: No such file or directory
ls: cannot access 'missing': No such file or directory
./err.sh: line 5: [: a: integer expression expected
./err.sh: line 6: 1/0: division by 0 (error token is "0")
next
./err.sh: line 8: syntax error near unexpected token \`fi'
./err.sh: line 8: \`fi'
[123]
$ /bin/ls hi.sh
hi.sh
$ /usr/bin/whoami
alice
$ /bin/nope
bash: /bin/nope: No such file or directory
[127]
$ /sbin/chroot
<command-not-simulated>
[1]
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("errors in scripts", () => {
  const transcript = `
$ bash err.sh
start
err.sh: line 2: nope: command not found
err.sh: line 3: cd: /nowhere: No such file or directory
ls: cannot access 'missing': No such file or directory
err.sh: line 5: [: a: integer expression expected
err.sh: line 6: 1/0: division by 0 (error token is "0")
next
err.sh: line 8: syntax error near unexpected token \`fi'
err.sh: line 8: \`fi'
[2]
$ sh err.sh
start
err.sh: 2: nope: not found
err.sh: 3: cd: /nowhere: No such file or directory
ls: cannot access 'missing': No such file or directory
err.sh: 5: [: a: integer expression expected
err.sh: 6: 1/0: division by 0 (error token is "0")
next
err.sh: 8: Syntax error: "fi" unexpected
[2]
$ bash open.sh
one
open.sh: line 4: syntax error: unexpected end of file
[2]
$ bash quote.sh
one
quote.sh: line 2: unexpected EOF while looking for matching \`"'
[2]
$ sh open.sh
one
open.sh: 4: Syntax error: end of file unexpected
[2]
$ sh quote.sh
one
quote.sh: 2: Syntax error: Unterminated quoted string
[2]
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("shebang", () => {
  const transcript = `
$ printf '#!/usr/bin/env bash\\necho env $1\\n' > e.sh; chmod +x e.sh; ./e.sh 1
env 1
$ printf '#!/bin/sh\\necho sh $1\\nsource x\\n' > s.sh; chmod +x s.sh; ./s.sh 1
sh 1
./s.sh: 3: source: not found
[127]
$ printf '#!/bin/cat\\nmyself\\n' > c.sh; chmod +x c.sh; ./c.sh
#!/bin/cat
myself
$ printf '#!/bin/nope\\n' > n.sh; chmod +x n.sh; ./n.sh
bash: ./n.sh: cannot execute: required file not found
[127]
$ printf '#!/tmp\\n' > t.sh; chmod +x t.sh; ./t.sh
bash: ./t.sh: /tmp: bad interpreter: Is a directory
[126]
$ printf 'echo plain\\n' > p.sh; chmod +x p.sh; ./p.sh
plain
$ printf 'echo secret\\n' > x.sh; chmod 111 x.sh; ./x.sh
bash: ./x.sh: Permission denied
[126]
$ printf '#!/usr/bin/perl\\n' > perl.sh; chmod +x perl.sh; ./perl.sh
<command-not-simulated>
[1]
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("commands from the command line and from input", () => {
  const transcript = `
$ bash -c 'echo $0 $1; exit 2' name one
name one
[2]
$ bash -c 'nope'
bash: line 1: nope: command not found
[127]
$ sh -c 'nope'
sh: 1: nope: not found
[127]
$ bash -c 'fi'
bash: -c: line 1: syntax error near unexpected token \`fi'
bash: -c: line 1: \`fi'
[2]
$ bash -c
bash: -c: option requires an argument
[2]
$ echo 'whoami; pwd' | bash
alice
/home/alice
$ bash <<< 'echo $((2*3))'
6
$ v=1; bash -c 'echo "[$v]"'; export v; bash -c 'echo "[$v]"'
[]
[1]
$ bash -x hi.sh
<option-not-simulated -x>
[1]
$ sh
<terminal-input-not-simulated>
[1]
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("recursion and unsupported syntax", () => {
  const transcript = `
$ printf './loop.sh\\n' > loop.sh; chmod +x loop.sh; ./loop.sh
<endless-command-not-simulated>
[1]
$ printf 'echo a\\nselect x in a; do echo; done\\n' > sel.sh; bash sel.sh
a
<unsupported select-loop>
[1]
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("a script that asks", () => {
  const transcript = `
$ printf '#!/bin/bash\\nread -p "Name: " n\\necho "Hallo $n"\\nread -s -p "PW: " p\\necho; echo \${n} $p\\n' > ask.sh; chmod +x ask.sh; ./ask.sh
Name: ⌨ Tux
Hallo Tux
PW: ⌨ geheim

Tux geheim
$ echo bash > ask2.sh; printf 'cat > f.txt\\ncat f.txt\\n' > ask2.sh; bash ask2.sh
⌨ Zeile
⌨^D
Zeile
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("a new interactive shell", () => {
  const transcript = `
$ bash
$ x=1; echo $x; exit 4
1
exit
[4]
$ echo $? "[$x]"
4 []
$ bash
$ logout
bash: logout: not login shell: use \`exit'
[1]
$ exit
exit
[1]
$ bash; echo later
<unsupported input-after-new-shell>
[1]
$ exit
<last-shell-not-simulated>
[1]
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});
