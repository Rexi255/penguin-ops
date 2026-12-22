import { expect, test } from "vitest";

import { replay } from "./transcript-testing";

const FILES = {
  "/home/alice/a.txt": "hello\n",
  "/home/alice/b.txt": "b\n",
  "/home/alice/docs/one.txt": "one\n",
  "/home/alice/docs/sub/": {},
  "/home/alice/locked/": { mode: 0o555 },
  "/etc/hosts": "127.0.0.1 localhost\n",
  "/srv/open.txt": { mode: 0o666, content: "open\n" },
};

test("ln gives a file a second name", () => {
  const transcript = String.raw`
$ ln a.txt hard; ls -l a.txt hard; echo more >> hard; cat a.txt
-rw-r--r-- 2 alice alice 6 Dec 22 10:30 a.txt
-rw-r--r-- 2 alice alice 6 Dec 22 10:30 hard
hello
more
$ ln -v a.txt docs; ln -v a.txt b.txt docs/sub; ln -vt docs/sub docs/one.txt
'docs/a.txt' => 'a.txt'
'docs/sub/a.txt' => 'a.txt'
'docs/sub/b.txt' => 'b.txt'
'docs/sub/one.txt' => 'docs/one.txt'
$ ln docs/one.txt; ls -l one.txt
-rw-r--r-- 3 alice alice 4 Dec 22 10:30 one.txt
$ ln /srv/open.txt mine; ls -l mine
-rw-rw-rw- 2 root root 5 Dec 22 10:30 mine
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("ln -s creates a symbolic link to any text", () => {
  const transcript = String.raw`
$ ln -s a.txt link; ls -l link; cat link
lrwxrwxrwx 1 alice alice 5 Dec 22 10:30 link -> a.txt
hello
$ ln -sv nope broken; ln -s /etc; ls -l etc
'broken' -> 'nope'
lrwxrwxrwx 1 alice alice 4 Dec 22 10:30 etc -> /etc
$ ln -sv a.txt b.txt docs; ln -s ../a.txt docs/up; cat docs/up
'docs/a.txt' -> 'a.txt'
'docs/b.txt' -> 'b.txt'
hello
$ ln -sv docs d; ln -s a.txt d; ls -l docs/a.txt
'd' -> 'docs'
ln: failed to create symbolic link 'd/a.txt': File exists
lrwxrwxrwx 1 alice alice 5 Dec 22 10:30 docs/a.txt -> a.txt
$ ln -s '' empty
ln: failed to create symbolic link 'empty' -> '': No such file or directory
[1]
$ ln -s 'a b' 'c d'; ls -l 'c d'
lrwxrwxrwx 1 alice alice 3 Dec 22 10:30 'c d' -> 'a b'
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("errors", () => {
  const transcript = String.raw`
$ ln
ln: missing file operand
Try 'ln --help' for more information.
[1]
$ ln -s
ln: missing file operand
Try 'ln --help' for more information.
[1]
$ ln a.txt b.txt; ln -s a.txt b.txt; ln -s a.txt
ln: failed to create hard link 'b.txt': File exists
ln: failed to create symbolic link 'b.txt': File exists
ln: failed to create symbolic link './a.txt': File exists
[1]
$ ln nope new; ln docs new; ln -L nope new
ln: failed to access 'nope': No such file or directory
ln: docs: hard link not allowed for directory
ln: failed to access 'nope': No such file or directory
[1]
$ ln a.txt b.txt nope; ln -s a.txt b.txt docs/one.txt; ln -t nope a.txt; ln -t docs -t docs a.txt
ln: target 'nope': No such file or directory
ln: target 'docs/one.txt': Not a directory
ln: target 'nope': No such file or directory
ln: multiple target directories specified
[1]
$ ln /etc/hosts hosts; ln a.txt locked/x; ln -s a.txt locked/x; ln a.txt new/
ln: failed to create hard link 'hosts' => '/etc/hosts': Operation not permitted
ln: failed to create hard link 'locked/x' => 'a.txt': Permission denied
ln: failed to create symbolic link 'locked/x': Permission denied
ln: failed to create hard link 'new/' => 'a.txt': No such file or directory
[1]
$ ln -T a.txt; ln -T a.txt b.txt c; ln -T -t docs a.txt; ln -r a.txt new
ln: missing destination file operand after 'a.txt'
Try 'ln --help' for more information.
ln: extra operand 'c'
Try 'ln --help' for more information.
ln: cannot combine --target-directory and --no-target-directory
ln: cannot do --relative without --symbolic
[1]
$ ln -q
ln: invalid option -- 'q'
Try 'ln --help' for more information.
[1]
$ ln --help
<option-not-simulated --help>
[1]
$ ln -b a.txt x
<option-not-simulated -b>
[1]
$ ln -d docs x
<option-not-simulated -d>
[1]
$ ln -S .bak a.txt x
<option-not-simulated -S>
[1]
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("-f and -i replace an existing name", () => {
  const transcript = String.raw`
$ ln -f a.txt b.txt; ls -l b.txt; ln -sf docs/one.txt b.txt; cat b.txt
-rw-r--r-- 2 alice alice 6 Dec 22 10:30 b.txt
one
$ ln -f a.txt a.txt; ln -f a.txt ./a.txt; ln -sfT a.txt docs; ln -f nope a.txt; ln -sf a.txt new; readlink new
ln: 'a.txt' and 'a.txt' are the same file
ln: 'a.txt' and './a.txt' are the same file
ln: docs: cannot overwrite directory
ln: failed to access 'nope': No such file or directory
a.txt
$ ln -sf a.txt docs/../a.txt; ln -f a.txt docs/a.txt a.txt locked; ln -sf a.txt locked/x
ln: 'a.txt' and 'docs/../a.txt' are the same file
ln: failed to create hard link 'locked/a.txt' => 'a.txt': Permission denied
ln: failed to access 'docs/a.txt': No such file or directory
ln: failed to create hard link 'locked/a.txt' => 'a.txt': Permission denied
ln: failed to create symbolic link 'locked/x': Permission denied
[1]
$ ln -f docs/one.txt docs/sub; ln -sf a.txt ./a.txt docs/sub; readlink docs/sub/a.txt
ln: will not overwrite just-created 'docs/sub/a.txt' with './a.txt'
a.txt
$ ln -i a.txt b.txt
ln: replace 'b.txt'? <terminal-input-not-simulated>
[1]
$ ln -i a.txt other; ls other; ln -sf x a.txt/y
other
ln: failed to access 'a.txt/y': Not a directory
[1]
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("-n and -T treat a link to a directory as a name", () => {
  const transcript = String.raw`
$ ln -s docs d; ln -sfn locked d; readlink d; ln -sfT docs d; readlink d
locked
docs
$ ln -sn a.txt d; ln -sn a.txt docs; readlink docs/a.txt
ln: failed to create symbolic link 'd': File exists
a.txt
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("-r works out the way from the link", () => {
  const transcript = String.raw`
$ ln -sr a.txt docs/sub/up; readlink docs/sub/up; cat docs/sub/up
../../a.txt
hello
$ ln -srv docs/one.txt b.txt docs/sub; ln -srv /etc/hosts .; ln -srf a.txt hosts; readlink hosts
'docs/sub/one.txt' -> '../one.txt'
'docs/sub/b.txt' -> '../../b.txt'
'./hosts' -> '../../etc/hosts'
a.txt
$ ln -s docs d; ln -sr d/sub/up again; readlink again; ln -srT a.txt d/new; readlink docs/new
a.txt
../a.txt
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("-L and -P decide about a symbolic link as the target", () => {
  const transcript = String.raw`
$ ln -s a.txt link; ln link p; ls -l p; ln -L link l; ls -l l; ln -P -L link l2; ln -L -P link p2; ls -l l2 p2
lrwxrwxrwx 2 alice alice 5 Dec 22 10:30 p -> a.txt
-rw-r--r-- 2 alice alice 6 Dec 22 10:30 l
-rw-r--r-- 3 alice alice 6 Dec 22 10:30 l2
lrwxrwxrwx 3 alice alice 5 Dec 22 10:30 p2 -> a.txt
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("link", () => {
  const transcript = String.raw`
$ link a.txt z; ls -l z; link a.txt z; link nope y; link docs y
-rw-r--r-- 2 alice alice 6 Dec 22 10:30 z
link: cannot create link 'z' to 'a.txt': File exists
link: cannot create link 'y' to 'nope': No such file or directory
link: cannot create link 'y' to 'docs': Operation not permitted
[1]
$ link; link a; link a b c; link --help
link: missing operand
Try 'link --help' for more information.
link: missing operand after 'a'
Try 'link --help' for more information.
link: extra operand 'c'
Try 'link --help' for more information.
<option-not-simulated --help>
[1]
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});
