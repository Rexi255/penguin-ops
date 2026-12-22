// The shell's compound commands, functions and substitutions (ADR 0187).

import { expect, test } from "vitest";

import { replay } from "./transcript-testing";
const FILES = {
  "/tmp/": { mode: 0o1777 },
  "/etc/passwd": "root:x:0:0:root:/root:/bin/bash\n",
  "/home/alice/a.log": "one\ntwo words\n  three\n",
  "/home/alice/b.txt": "b\n",
};

test("command substitution", () => {
  const transcript = `
$ echo "Heute: $(whoami)" on \`hostname\`
Heute: alice on ws01
$ x=$(cat a.log); echo "$x"; echo $x
one
two words
  three
one two words three
$ echo $(echo a; echo b >&2)
b
a
$ y=$(false); echo $?
1
$ echo "nested: $(echo "$(basename /tmp/x.txt)")"
nested: x.txt
$ echo \`echo \\\`echo deep\\\`\`
deep
$ echo $(ls *.txt | wc -l) files
1 files
$ z=$(exit 3); echo $?
3
$ cd /tmp; echo $(cd /; pwd) $PWD
/ /tmp
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("arithmetic", () => {
  const transcript = `
$ echo $((1 + 2 * 3)) "$((x = 5, x * 2))" $x
7 10 5
$ i=3; echo $((i + 1)) $(( $i * 2 ))
4 6
$ ((i++)); echo $i $?
4 0
$ ((0)); echo $?
1
$ echo $((1/0)); echo not reached
bash: 1/0: division by 0 (error token is "0")
[1]
$ echo $?
1
$ ((1/0)); echo $?
bash: ((: 1/0: division by 0 (error token is "0")
1
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("redirections of errors", () => {
  const transcript = `
$ ls nope 2>&1 | wc -l
1
$ ls nope b.txt > out.txt 2>&1; cat out.txt
ls: cannot access 'nope': No such file or directory
b.txt
$ ls nope b.txt &> both.txt; wc -l both.txt
2 both.txt
$ ls nope &>> both.txt; wc -l both.txt
3 both.txt
$ ls nope |& cat -n
     1	ls: cannot access 'nope': No such file or directory
$ echo oops >&2 2>/dev/null
oops
$ echo oops 2>/dev/null >&2
$ echo x >&5
bash: 5: Bad file descriptor
[1]
$ ls nope 2>&1 > /dev/null
ls: cannot access 'nope': No such file or directory
[2]
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("here-documents and here-strings", () => {
  const transcript = `
$ cat << EOF
> user $(whoami) in $HOME
> \\$HOME stays
> EOF
user alice in /home/alice
$HOME stays
$ cat << 'EOF' > raw.txt
> $HOME and \`date\`
> EOF
$ cat raw.txt
$HOME and \`date\`
$ cat <<- END
> 	indented
> 	END
indented
$ wc -w <<< "one two $((1+2))"
3
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("if and test", () => {
  const transcript = `
$ if [ -f b.txt ]; then echo yes; else echo no; fi
yes
$ if [ -f nope ]; then echo yes; elif [ -d /tmp ]; then echo dir; else echo no; fi
dir
$ if false; then echo a; fi; echo $?
0
$ if
> grep -q two a.log
> then
> echo found
> fi
found
$ if ! [ -e nope ]; then echo missing; fi
missing
$ ! true
[1]
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("loops", () => {
  const transcript = `
$ for f in *.txt *.log; do echo "file $f"; done
file b.txt
file a.log
$ for i in 1 2 3; do if [ $i = 2 ]; then continue; fi; echo $i; done
1
3
$ for i in 1 2 3; do [ $i = 2 ] && break; echo $i; done; echo end $i
1
end 2
$ i=0; while [ $i -lt 3 ]; do echo $i; i=$((i+1)); done
0
1
2
$ until [ $i -eq 0 ]; do i=$((i-1)); done; echo $i
0
$ for ((n=0; n<3; n++)); do echo -n "$n "; done; echo
0 1 2 
$ while read -r line; do echo "<$line>"; done < a.log
<one>
<two words>
<three>
$ cat a.log | while read a b; do echo "$b|$a"; done
|one
words|two
|three
$ for i in 1 2; do for j in a b; do [ $j = b ] && continue 2; echo $i$j; done; done
1a
2a
$ for i in a b; do echo $i; done > loop.txt; cat loop.txt
a
b
$ while true; do x=1; done
<endless-command-not-simulated>
[1]
$ break
bash: break: only meaningful in a \`for', \`while', or \`until' loop
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("case", () => {
  const transcript = `
$ for f in x.txt y.log z; do case $f in *.txt) echo text;; *.log|*.LOG) echo log;; *) echo other; esac; done
text
log
other
$ case abc in a*) echo one;& b) echo two;; c) echo three;; esac
one
two
$ case abc in a*) echo one;;& *c) echo two;; esac
one
two
$ case "a*" in "a*") echo literal;; esac
literal
$ case x in y) echo;; esac; echo $?
0
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("groups and subshells", () => {
  const transcript = `
$ (cd /tmp; pwd); pwd
/tmp
/home/alice
$ { echo a; echo b; } | tac
b
a
$ { echo a; echo b >&2; } > g.txt 2> h.txt; cat g.txt h.txt
a
b
$ (exit 4); echo $?
4
$ (x=inner; echo $x); echo "[$x]"
inner
[]
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("functions", () => {
  const transcript = `
$ greet() { echo "Hello $1, $# args: $@"; }
$ greet Bob "C D"
Hello Bob, 2 args: Bob C D
$ greet > f.txt; cat f.txt
Hello , 0 args: 
$ f() { local v=1; v=2; echo in $v; return 7; echo never; }; v=out; f; echo $? $v
in 2
7 out
$ function g { for a in "$@"; do echo "[$a]"; done; }; g "x y" z
[x y]
[z]
$ g() { for a; do echo "<$a>"; done; shift; echo $1; }; g 1 2
<1>
<2>
2
$ type greet
greet is a function
greet () 
{ 
    echo "Hello $1, $# args: $@"
}
$ type -t greet; command -v greet; unset -f greet; greet
function
greet
bash: greet: command not found
[127]
$ r() { r; }; r
<endless-command-not-simulated>
[1]
$ return
bash: return: can only \`return' from a function or sourced script
[2]
$ local x
bash: local: can only be used in a function
[1]
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("aliases", () => {
  const transcript = `
$ alias ll='ls -1' la="ls -a1"
$ ll
a.log
b.txt
$ alias
alias la='ls -a1'
alias ll='ls -1'
$ alias ll
alias ll='ls -1'
$ alias nope
bash: alias: nope: not found
[1]
$ type ll
ll is aliased to \`ls -1'
$ command -v ll
alias ll='ls -1'
$ \\ll
bash: ll: command not found
[127]
$ alias e='echo ' w=whoami; e w
bash: e: command not found
[127]
$ alias ls='ls -1'; ls
a.log  b.txt
$ unalias ll; ll
a.log
b.txt
$ unalias ll
bash: unalias: ll: not found
[1]
$ unalias
unalias: usage: unalias [-a] name [name ...]
[2]
$ unalias -a; alias
$ alias 'a b=c'
bash: alias: \`a b': invalid alias name
[1]
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("read", () => {
  const transcript = `
$ read a b <<< "one two three"; echo "$a|$b"
one|two three
$ echo "x y" | read v; echo "[$v]"
[]
$ IFS=: read -r user _ uid rest < /etc/passwd; echo $user $uid
root 0
$ read < b.txt; echo $REPLY
b
$ read x < /dev/null; echo $? "[$x]"
1 []
$ read -n 3 k <<< abcdef; echo $k
abc
$ read -r p <<< 'a\\b'; echo "$p"; read p <<< 'a\\b'; echo "$p"
a\\b
ab
$ read -d , c <<< "1,2"; echo $c
1
$ read 1x <<< a
bash: read: \`1x': not a valid identifier
[1]
$ IFS=, read a b <<< "x,y,"; echo "$a|$b"
x|y
$ read x
<terminal-input-not-simulated>
[1]
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("typed input", () => {
  const transcript = `
$ read -p "Name: " name
Name: ⌨ Tux der Pinguin
$ echo "$name"
Tux der Pinguin
$ read -p "Name: " name
Name: ⌨^D
[1]
$ cat > note.txt
⌨ hello
⌨ world
⌨^D
$ cat note.txt
hello
world
$ cat
⌨ hi
hi
⌨ again
again
⌨^D
$ sort
⌨ b
⌨ a
⌨^D
a
b
$ rm -i note.txt
rm: remove regular file 'note.txt'? ⌨ n
$ rm -i note.txt
rm: remove regular file 'note.txt'? ⌨ y
$ ls note.txt
ls: cannot access 'note.txt': No such file or directory
[2]
$ while read x; do echo "got $x"; done
⌨ 1
got 1
⌨ 2
got 2
⌨^D
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("@differential eval and source", () => {
  const transcript = `
$ eval echo '$HOME'
/home/alice
$ c="x=5; echo hi"; eval "$c"; echo $x
hi
5
$ eval 'if'
bash: eval: line 1: syntax error: unexpected end of file
[2]
$ eval 'fi'
bash: eval: line 1: syntax error near unexpected token \`fi'
bash: eval: line 1: \`fi'
[2]
$ printf 'v=1\\nll() { echo from ll $1; }\\n' > lib.sh; source lib.sh; echo $v; ll 3
1
from ll 3
$ . ./nope.sh
bash: ./nope.sh: No such file or directory
[1]
$ source
bash: source: filename argument required
source: usage: source filename [arguments]
[2]
$ . /tmp
bash: .: /tmp: is a directory
[1]
$ echo 'echo $1 $#; return 4; echo no' > r.sh; . ./r.sh a b; echo $? $#
a 2
4 0
$ builtin cd /tmp; pwd; builtin ls
/tmp
bash: builtin: ls: not a shell builtin
[1]
$ set -- a "b c"; echo $# $2; shift; echo $1; shift 5; echo $?
2 b c
b c
1
$ exit
<last-shell-not-simulated>
[1]
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});
