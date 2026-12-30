// The options of `ls` that ROADMAP M5.10e added: `-A`, `-d`, `-h`, `-i`, `-r`, `-R`, `-S` and `-t`.

import { expect, test } from "vitest";

import { TEST_TIME } from "./test-shell";
import { replay } from "./transcript-testing";

const DAY = 86_400_000;

const FILES = {
  "/home/alice/big.log": { content: "x".repeat(2_500_000), mtime: TEST_TIME - DAY },
  "/home/alice/mid.log": { content: "x".repeat(10_100), mtime: TEST_TIME - 2 * DAY },
  "/home/alice/small.txt": { content: "x".repeat(1023), mtime: TEST_TIME - 300 * DAY },
  "/home/alice/exact.txt": { content: "x".repeat(1024), mtime: TEST_TIME - DAY },
  "/home/alice/.hidden": { content: "", mtime: TEST_TIME - 3 * DAY },
  "/home/alice/docs/b.txt": { content: "b\n", mtime: TEST_TIME - 5 * DAY },
  "/home/alice/docs/a.txt": { content: "aa\n", mtime: TEST_TIME - 6 * DAY },
  "/home/alice/docs/deep/.dot": "",
  "/home/alice/docs/deep/c.txt": "c\n",
  "/home/alice/docs/empty/": {},
  "/home/bob/closed/": { mode: 0o700 },
  "/srv/a/": { mode: 0o700 },
  "/srv/b/x": "",
  "/srv/read/x": "",
  "/srv/read/": { mode: 0o744 },
};

test("ls -h writes sizes that people can read", () => {
  const transcript = String.raw`
$ ls -lh
total 2.5M
-rw-r--r-- 1 alice alice 2.4M Dec 21 10:30 big.log
drwxr-xr-x 4 alice alice 4.0K Dec 22 10:30 docs
-rw-r--r-- 1 alice alice 1.0K Dec 21 10:30 exact.txt
-rw-r--r-- 1 alice alice 9.9K Dec 20 10:30 mid.log
-rw-r--r-- 1 alice alice 1023 Feb 25  2026 small.txt
$ ls -lh big.log docs
-rw-r--r-- 1 alice alice 2.4M Dec 21 10:30 big.log

docs:
total 16K
-rw-r--r-- 1 alice alice    3 Dec 16 10:30 a.txt
-rw-r--r-- 1 alice alice    2 Dec 17 10:30 b.txt
drwxr-xr-x 2 alice alice 4.0K Dec 22 10:30 deep
drwxr-xr-x 2 alice alice 4.0K Dec 22 10:30 empty
$ ls -h
big.log  docs  exact.txt  mid.log  small.txt
$ ls -l --human-readable small.txt
-rw-r--r-- 1 alice alice 1023 Feb 25  2026 small.txt
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("ls -t sorts by time, the newest first, and equal times by name", () => {
  const transcript = String.raw`
$ ls -t
docs  big.log  exact.txt  mid.log  small.txt
$ ls -lt
total 2468
drwxr-xr-x 4 alice alice    4096 Dec 22 10:30 docs
-rw-r--r-- 1 alice alice 2500000 Dec 21 10:30 big.log
-rw-r--r-- 1 alice alice    1024 Dec 21 10:30 exact.txt
-rw-r--r-- 1 alice alice   10100 Dec 20 10:30 mid.log
-rw-r--r-- 1 alice alice    1023 Feb 25  2026 small.txt
$ ls -tr; ls -t docs big.log small.txt
small.txt  mid.log  exact.txt  big.log	docs
big.log  small.txt

docs:
deep  empty  b.txt  a.txt
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("ls -S sorts by size, the largest first", () => {
  const transcript = String.raw`
$ ls -S
big.log  mid.log  docs	exact.txt  small.txt
$ ls -lSr
total 2468
-rw-r--r-- 1 alice alice    1023 Feb 25  2026 small.txt
-rw-r--r-- 1 alice alice    1024 Dec 21 10:30 exact.txt
drwxr-xr-x 4 alice alice    4096 Dec 22 10:30 docs
-rw-r--r-- 1 alice alice   10100 Dec 20 10:30 mid.log
-rw-r--r-- 1 alice alice 2500000 Dec 21 10:30 big.log
$ ls -St; ls -tS; ls -S docs/a.txt docs/b.txt mid.log
docs  big.log  exact.txt  mid.log  small.txt
big.log  mid.log  docs	exact.txt  small.txt
mid.log  docs/a.txt  docs/b.txt
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("ls -r reverses the names", () => {
  const transcript = String.raw`
$ ls -r; ls -ar; ls --reverse docs mid.log big.log
small.txt  mid.log  exact.txt  docs  big.log
small.txt  mid.log  .hidden  exact.txt	docs  big.log  ..  .
mid.log  big.log

docs:
empty  deep  b.txt  a.txt
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("ls -d lists directories themselves", () => {
  const transcript = String.raw`
$ ls -d; ls -d docs; ls -ld docs /; ls -d docs/*; ls -d nope .*
.
docs
drwxr-xr-x 6 root  root  4096 Dec 22 10:30 /
drwxr-xr-x 4 alice alice 4096 Dec 22 10:30 docs
docs/a.txt  docs/b.txt	docs/deep  docs/empty
ls: cannot access 'nope': No such file or directory
.hidden
[2]
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("ls -R lists the directories below too", () => {
  const transcript = String.raw`
$ ls -R
.:
big.log  docs  exact.txt  mid.log  small.txt

./docs:
a.txt  b.txt  deep  empty

./docs/deep:
c.txt

./docs/empty:
$ ls -aR docs/deep; ls -lR docs
docs/deep:
.  ..  c.txt  .dot
docs:
total 16
-rw-r--r-- 1 alice alice    3 Dec 16 10:30 a.txt
-rw-r--r-- 1 alice alice    2 Dec 17 10:30 b.txt
drwxr-xr-x 2 alice alice 4096 Dec 22 10:30 deep
drwxr-xr-x 2 alice alice 4096 Dec 22 10:30 empty

docs/deep:
total 4
-rw-r--r-- 1 alice alice 2 Dec 22 10:30 c.txt

docs/empty:
total 0
$ ls -R docs/deep big.log; ls -Rr docs; ls -Rd docs
big.log

docs/deep:
c.txt
docs:
empty  deep  b.txt  a.txt

docs/empty:

docs/deep:
c.txt
docs
$ ls -R /srv
/srv:
a  b  read
ls: cannot open directory '/srv/a': Permission denied

/srv/b:
x

/srv/read:
x
[2]
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("ls -A hides . and ..", () => {
  const transcript = String.raw`
$ ls -A; ls -lA docs/deep; ls -aA docs/deep; ls -Aa docs/deep
big.log  docs  exact.txt  .hidden  mid.log  small.txt
total 4
-rw-r--r-- 1 alice alice 2 Dec 22 10:30 c.txt
-rw-r--r-- 1 alice alice 0 Dec 22 10:30 .dot
c.txt  .dot
.  ..  c.txt  .dot
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("ls -i shows the inode numbers", () => {
  const transcript = String.raw`
$ ls -i docs; ls -di /; ls -li docs/a.txt; ls -i docs/a.txt docs/b.txt
1824139 a.txt   956436 b.txt  1059072 deep  1862463 empty
2 /
1824139 -rw-r--r-- 1 alice alice 3 Dec 16 10:30 docs/a.txt
1824139 docs/a.txt   956436 docs/b.txt
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("errors keep their exit status with the new options", () => {
  const transcript = String.raw`
$ ls -lh nope; ls -R nope docs/empty; ls -t docs/nope/
ls: cannot access 'nope': No such file or directory
ls: cannot access 'nope': No such file or directory
docs/empty:
ls: cannot access 'docs/nope/': No such file or directory
[2]
$ ls -l /srv/read; ls -i /srv/read; ls -t /srv/read
ls: cannot access '/srv/read/x': Permission denied
total 0
-????????? ? ? ? ?            ? x
1862208 x
ls: cannot access '/srv/read/x': Permission denied
x
[1]
$ ls -lh --sort=time
<option-not-simulated --sort>
[1]
$ ls -lQ
<option-not-simulated -Q>
[1]
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

// The expected output follows `get_type_indicator` and `print_long_format` in ls.c 9.7.
test("ls -F, --file-type and -p mark the kinds of files", () => {
  const files = {
    "/home/alice/run.sh": { content: "", mode: 0o755 },
    "/home/alice/plain": "",
    "/home/alice/dir/in": "",
    "/home/alice/to-dir": { linkTo: "dir" },
    "/home/alice/to-run": { linkTo: "run.sh" },
    "/home/alice/broken": { linkTo: "nowhere" },
    "/srv/read/x": "",
    "/srv/read/": { mode: 0o744 },
  };
  const transcript = String.raw`
$ ls -F
broken@  dir/  plain  run.sh*  to-dir@	to-run@
$ ls --file-type
broken@  dir/  plain  run.sh  to-dir@  to-run@
$ ls -p
broken	dir/  plain  run.sh  to-dir  to-run
$ ls -1F | head -n 2
broken@
dir/
$ ls -p to-dir
in
$ ls -F to-dir
to-dir@
$ ls -FH to-dir; ls -FL to-run dir
in
to-run*

dir:
in
$ ls -lF | sed '/^total/d; s/.*:30 //'
broken -> nowhere
dir/
plain
run.sh*
to-dir -> dir/
to-run -> run.sh*
$ ls -l --file-type to-run to-dir | sed '/^total/d; s/.*:30 //'
to-dir -> dir/
to-run -> run.sh
$ ls -lp to-dir | sed '/^total/d; s/.*:30 //'
to-dir -> dir
$ ls -pL | cat
ls: cannot access 'broken': No such file or directory
broken
dir/
plain
run.sh
to-dir/
to-run
$ ls --classify=auto run.sh; ls --classify=auto run.sh | cat
run.sh*
run.sh
$ ls -F --classify=never run.sh; ls -Fp run.sh; ls -F --indicator-style=none run.sh
run.sh*
run.sh
run.sh
$ ls -F /srv/read
ls: cannot access '/srv/read/x': Permission denied
x
[1]
$ ls --indicator-style=x
ls: invalid argument ‘x’ for ‘--indicator-style’
Valid arguments are:
  - ‘none’
  - ‘slash’
  - ‘file-type’
  - ‘classify’
Try 'ls --help' for more information.
[1]
`;
  expect(replay(transcript, files)).toBe(transcript);
});
