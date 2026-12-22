// Transcripts of links and `/dev/null` (ADR 0186) in the commands that meet them.

import { expect, test } from "vitest";

import { replay } from "./transcript-testing";

const FILES = {
  "/home/alice/a.txt": "hello\n",
  "/home/alice/docs/one.txt": "one\n",
  "/home/alice/docs/sub/two.txt": "two\n",
  "/tmp/": { mode: 0o1777 },
  "/etc/hosts": "127.0.0.1 localhost\n",
};

test("/dev/null swallows output and is empty when read", () => {
  const transcript = String.raw`
$ echo hi > /dev/null
$ ls nothing 2> /dev/null
[2]
$ wc -l < /dev/null
0
$ cat /dev/null /dev/null
$ xargs echo < /dev/null

$ echo x | tee /dev/null
x
$ echo x >> /dev/null; ls -l /dev/null
crw-rw-rw- 1 root root 1, 3 Dec 22 10:30 /dev/null
$ cat a.txt > /dev/null 2>> /dev/null; cat < /dev/null > new; wc -c new
0 new
$ stat /dev/null
  File: /dev/null
  Size: 0         	Blocks: 0          IO Block: 4096   character special file
Device: 0,5	Inode: 1427168     Links: 1     Device type: 1,3
Access: (0666/crw-rw-rw-)  Uid: (    0/    root)   Gid: (    0/    root)
Access: 2026-12-22 10:30:00.000000000 +0000
Modify: 2026-12-22 10:30:00.000000000 +0000
Change: 2026-12-22 10:30:00.000000000 +0000
 Birth: 2026-12-22 10:30:00.000000000 +0000
$ stat -c '%t %T %r %d %m %f' /dev/null; stat -t /dev/null
1 3 259 5 /dev 21b6
/dev/null 0 0 21b6 0 0 5 1427168 1 1 3 1797935400 1797935400 1797935400 1797935400 4096
$ file /dev/null; file -i /dev/null
/dev/null: character special (1/3)
/dev/null: inode/chardevice; charset=binary
$ [ -c /dev/null ] && echo C; [ -f /dev/null ] || echo F; [ -s /dev/null ] || echo S
C
F
S
$ less /dev/null
/dev/null is not a regular file (use -f to see it)
[1]
$ rm /dev/null
rm: cannot remove '/dev/null': Permission denied
[1]
$ find /dev -type c -ls
  1427168      0 crw-rw-rw-   1 root     root       1,   3 Dec 22 10:30 /dev/null
$ diff a.txt /dev/null
1d0
< hello
[1]
$ cp a.txt /dev/null; cp /dev/null empty; ls -l empty; cp -r /dev/null special
-rw-rw-r-- 1 alice alice 0 Dec 22 10:30 empty
cp: cannot create special file 'special': Operation not permitted
[1]
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("ls shows links", () => {
  const transcript = String.raw`
$ ln -s a.txt link; ln -s docs d; ln -s missing broken; ln a.txt hard
$ ls
a.txt  broken  d  docs	hard  link
$ ls -l
total 12
-rw-r--r-- 2 alice alice    6 Dec 22 10:30 a.txt
lrwxrwxrwx 1 alice alice    7 Dec 22 10:30 broken -> missing
lrwxrwxrwx 1 alice alice    4 Dec 22 10:30 d -> docs
drwxr-xr-x 3 alice alice 4096 Dec 22 10:30 docs
-rw-r--r-- 2 alice alice    6 Dec 22 10:30 hard
lrwxrwxrwx 1 alice alice    5 Dec 22 10:30 link -> a.txt
$ ls -li a.txt hard link
 354925 -rw-r--r-- 2 alice alice 6 Dec 22 10:30 a.txt
 354925 -rw-r--r-- 2 alice alice 6 Dec 22 10:30 hard
1032260 lrwxrwxrwx 1 alice alice 5 Dec 22 10:30 link -> a.txt
$ ls d
one.txt  sub
$ ls -l d
lrwxrwxrwx 1 alice alice 4 Dec 22 10:30 d -> docs
$ ls -d d; ls -ld d/; ls -H d; ls -lH d
d
drwxr-xr-x 3 alice alice 4096 Dec 22 10:30 d/
one.txt  sub
total 8
-rw-r--r-- 1 alice alice    4 Dec 22 10:30 one.txt
drwxr-xr-x 2 alice alice 4096 Dec 22 10:30 sub
$ ls -L broken link
ls: cannot access 'broken': No such file or directory
link
[2]
$ ls -lL
ls: cannot access 'broken': No such file or directory
total 20
-rw-r--r-- 2 alice alice    6 Dec 22 10:30 a.txt
l????????? ? ?     ?        ?            ? broken
drwxr-xr-x 3 alice alice 4096 Dec 22 10:30 d
drwxr-xr-x 3 alice alice 4096 Dec 22 10:30 docs
-rw-r--r-- 2 alice alice    6 Dec 22 10:30 hard
-rw-r--r-- 2 alice alice    6 Dec 22 10:30 link
[1]
$ ls -LR
.:
ls: cannot access 'broken': No such file or directory
a.txt  broken  d  docs	hard  link

./d:
one.txt  sub

./d/sub:
two.txt

./docs:
one.txt  sub

./docs/sub:
two.txt
[1]
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("@differential ls -R -L does not go around in circles", () => {
  const transcript = String.raw`
$ ln -s .. docs/up
$ ls -LR docs
docs:
one.txt  sub  up

docs/sub:
two.txt

docs/up:
a.txt  docs
ls: docs/up/docs: not listing already-listed directory
[2]
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("cat and redirections follow links", () => {
  const transcript = String.raw`
$ ln -s a.txt link; ln -s missing broken; ln -s loop loop; ln a.txt hard
$ echo more >> link; cat hard
hello
more
$ cat broken loop
cat: broken: No such file or directory
cat: loop: Too many levels of symbolic links
[1]
$ echo new > broken; cat missing
new
$ echo x > loop
bash: loop: Too many levels of symbolic links
[1]
$ rm a.txt; cat link hard
cat: link: No such file or directory
hello
more
[1]
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("cd and pwd keep the name of the link, pwd -P does not", () => {
  const transcript = String.raw`
$ ln -s docs dl
$ cd dl/sub; pwd; pwd -P
/home/alice/dl/sub
/home/alice/docs/sub
$ cd ..; pwd; ls ..
/home/alice/dl
a.txt  dl  docs
$ cd -; cd ../..; pwd
/home/alice/dl/sub
/home/alice
$ cd -P dl; pwd; cd
/home/alice/docs
$ ln -s /tmp t; cd t; pwd -P; cd
/tmp
$ cd ..; pwd; ln -s nope broken; cd broken; ln -s loop loop; cd loop
/home
ln: failed to create symbolic link 'broken': Permission denied
bash: cd: broken: No such file or directory
ln: failed to create symbolic link 'loop': Permission denied
bash: cd: loop: No such file or directory
[1]
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("readlink and realpath", () => {
  const transcript = String.raw`
$ ln -s a.txt link; ln -s docs/sub d; ln -s missing broken; ln -s loop loop; ln -s docs/ slash
$ readlink link d broken a.txt
a.txt
docs/sub
missing
[1]
$ readlink -v a.txt nope
readlink: a.txt: Invalid argument
readlink: nope: No such file or directory
[1]
$ readlink -f link d/two.txt broken nope/x; readlink -e broken; readlink -m broken/x/../y loop
/home/alice/a.txt
/home/alice/docs/sub/two.txt
/home/alice/missing
/home/alice/missing/y
/home/alice/loop
$ realpath link d/../one.txt loop
/home/alice/a.txt
/home/alice/docs/one.txt
realpath: loop: Too many levels of symbolic links
[1]
$ realpath -s link d/../a.txt; realpath -L d/../a.txt; realpath -s broken nope; realpath -L -P d/..
/home/alice/link
/home/alice/a.txt
/home/alice/a.txt
/home/alice/broken
/home/alice/nope
/home/alice/docs
$ realpath slash/one.txt a.txt/ a.txt/..
/home/alice/docs/one.txt
realpath: a.txt/: Not a directory
realpath: a.txt/..: Not a directory
[1]
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("rm, rmdir and unlink remove the link, not its target", () => {
  const transcript = String.raw`
$ ln -s docs dl; ln -s a.txt link; ln -s nope broken; ln a.txt hard
$ rmdir dl; rmdir dl/
rmdir: failed to remove 'dl': Not a directory
rmdir: failed to remove 'dl/': Symbolic link not followed
[1]
$ rm link broken; rm -r dl; ls
a.txt  docs  hard
$ ln -s docs dl; rm -rv dl/; ls docs
removed 'dl/one.txt'
removed 'dl/sub/two.txt'
removed directory 'dl/sub'
rm: cannot remove 'dl/': Not a directory
$ unlink dl; rm a.txt; cat hard; stat -c %h hard
hello
1
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("mv moves the link itself", () => {
  const transcript = String.raw`
$ ln -s a.txt link; ln -s docs d; ln a.txt hard; echo x > other
$ mv link link2; readlink link2
a.txt
$ mv a.txt hard
mv: 'a.txt' and 'hard' are the same file
[1]
$ mv other link2; cat link2 a.txt
x
hello
$ mv link2 d; ls docs; mv -T d e; readlink e
link2  one.txt	sub
docs
$ ln -s hard h; mv h hard; ls -l hard
lrwxrwxrwx 1 alice alice 4 Dec 22 10:30 hard -> hard
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("cp follows links without -r and copies them with it", () => {
  const transcript = String.raw`
$ ln -s a.txt link; ln -s missing broken; ln -s ../a.txt docs/up
$ cp link c1; ls -l c1
-rw-r--r-- 1 alice alice 6 Dec 22 10:30 c1
$ cp -r link c2; cp -P link c3; ls -l c2 c3
lrwxrwxrwx 1 alice alice 5 Dec 22 10:30 c2 -> a.txt
lrwxrwxrwx 1 alice alice 5 Dec 22 10:30 c3 -> a.txt
$ cp broken c4; cp a.txt broken
cp: cannot stat 'broken': No such file or directory
cp: not writing through dangling symlink 'broken'
[1]
$ cp a.txt link; cp link a.txt; cp -P link link
cp: 'a.txt' and 'link' are the same file
cp: 'link' and 'a.txt' are the same file
cp: 'link' and 'link' are the same file
[1]
$ cp -r docs copy; ls -l copy
total 8
-rw-r--r-- 1 alice alice    4 Dec 22 10:30 one.txt
drwxr-xr-x 2 alice alice 4096 Dec 22 10:30 sub
lrwxrwxrwx 1 alice alice    8 Dec 22 10:30 up -> ../a.txt
$ cp -rL docs real; ls -l real
total 12
-rw-r--r-- 1 alice alice    4 Dec 22 10:30 one.txt
drwxr-xr-x 2 alice alice 4096 Dec 22 10:30 sub
-rw-r--r-- 1 alice alice    6 Dec 22 10:30 up
$ cp -rH docs/up up; ls -l up; cp -v -P link c1; ls -l c1
-rw-r--r-- 1 alice alice 6 Dec 22 10:30 up
removed 'c1'
'link' -> 'c1'
lrwxrwxrwx 1 alice alice 5 Dec 22 10:30 c1 -> a.txt
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("cp -a and -p keep attributes and hard links", () => {
  const transcript = String.raw`
$ mkdir k; echo 1 > k/1; ln k/1 k/2; chmod 640 k/1; ln -s 1 k/link
$ cp -a k k2; ls -l k2; cp -r k k3; stat -c '%n %h %a' k3/1 k3/2
total 8
-rw-r----- 2 alice alice 2 Dec 22 10:30 1
-rw-r----- 2 alice alice 2 Dec 22 10:30 2
lrwxrwxrwx 1 alice alice 1 Dec 22 10:30 link -> 1
k3/1 1 640
k3/2 1 640
$ chmod 4755 k/1; cp -p k/1 p; ls -l p; cp -p /etc/hosts .; ls -l hosts
-rwsr-xr-x 1 alice alice 2 Dec 22 10:30 p
-rw-r--r-- 1 alice alice 20 Dec 22 10:30 hosts
$ cp -d k/link l; readlink l; cp -a k/. k2; ls k2; cp -a k/1 k/2 docs; stat -c %h docs/1
1
1  2  link
2
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("cp -l and -s create links", () => {
  const transcript = String.raw`
$ cp -l a.txt h; stat -c %h a.txt; cp -l a.txt h; cp -l docs/one.txt h; cp -lf docs/one.txt h; cat h
2
cp: cannot create hard link 'h' to 'docs/one.txt': File exists
one
$ cp -s a.txt s; readlink s; cp -s a.txt s; cp -s a.txt docs/; cp -sf /etc/hosts s; readlink s
a.txt
cp: cannot create symbolic link 's' to 'a.txt': File exists
cp: docs/a.txt: can make relative symbolic links only in current directory
/etc/hosts
$ cp -rl docs dlinks; stat -c '%n %h' dlinks/one.txt dlinks; cp -l -s a.txt x
dlinks/one.txt 3
dlinks 3
cp: cannot make both hard and symbolic links
Try 'cp --help' for more information.
[1]
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("find and links", () => {
  const transcript = String.raw`
$ ln -s a.txt link; ln -s docs d; ln -s missing broken; ln a.txt hard
$ find . -type l; find . -xtype l; find . -xtype f
./link
./d
./broken
./broken
./a.txt
./docs/one.txt
./docs/sub/two.txt
./link
./hard
$ find -L . -type f; find -L . -type l
./a.txt
./docs/one.txt
./docs/sub/two.txt
./link
./d/one.txt
./d/sub/two.txt
./hard
./broken
$ find d; find -H d -maxdepth 1; find d/ -maxdepth 1
d
d
d/one.txt
d/sub
d/
d/one.txt
d/sub
$ find . -lname 'D*'; find . -ilname 'D*'
./d
$ find . -samefile a.txt; find . -links 2 -type f; find -L . -samefile a.txt
./a.txt
./hard
./a.txt
./hard
./a.txt
./link
./hard
$ find . -printf '%y %Y %p %l\n'
d d . 
f f ./a.txt 
d d ./docs 
f f ./docs/one.txt 
d d ./docs/sub 
f f ./docs/sub/two.txt 
l f ./link a.txt
l d ./d docs
l N ./broken missing
f f ./hard 
$ find link -ls
  1032260      0 lrwxrwxrwx   1 alice    alice           5 Dec 22 10:30 link -> a.txt
$ find . -type l -delete; ls
a.txt  docs  hard
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("@differential find -L reports loops", () => {
  const transcript = String.raw`
$ ln -s .. docs/up
$ find -L docs -name one.txt
docs/one.txt
find: File system loop detected; the following directory is part of the cycle: ‘docs/up/docs’
[1]
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("stat, file, test and tree", () => {
  const transcript = String.raw`
$ ln -s a.txt link; ln -s docs d; ln -s missing broken; ln a.txt hard
$ stat link
  File: link -> a.txt
  Size: 5         	Blocks: 0          IO Block: 4096   symbolic link
Device: 8,1	Inode: 1032260     Links: 1
Access: (0777/lrwxrwxrwx)  Uid: ( 1000/   alice)   Gid: ( 1000/   alice)
Access: 2026-12-22 10:30:01.000000000 +0000
Modify: 2026-12-22 10:30:01.000000000 +0000
Change: 2026-12-22 10:30:01.000000000 +0000
 Birth: 2026-12-22 10:30:01.000000000 +0000
$ stat -c '%N %F %s %f' link a.txt; stat -L -c '%N %F %h' link
'link' -> 'a.txt' symbolic link 5 a1ff
'a.txt' regular file 6 81a4
'link' regular file 2
$ file link d broken; file -L link; file -i link
link:   symbolic link to a.txt
d:      symbolic link to docs
broken: broken symbolic link to missing
link: ASCII text
link: inode/symlink; charset=binary
$ test -L link && echo L; test -e broken || echo B; [ -h broken ] && echo H; [ -h a.txt ] || echo N
L
B
H
N
$ [ a.txt -ef hard ] && echo same; [ a.txt -ef link ] && echo same; [ a.txt -ef d ] || echo other
same
same
other
$ tree -F -L 1
./
├── a.txt
├── broken -> missing
├── d -> docs/
├── docs/
├── hard
└── link -> a.txt

3 directories, 4 files
$ tree --dirsfirst -L 1; tree -d -L 1; tree -L 1 -P '*.txt'
.
├── d -> docs
├── docs
├── a.txt
├── broken -> missing
├── hard
└── link -> a.txt

3 directories, 4 files
.
├── d -> docs
└── docs

3 directories
.
├── a.txt
├── d -> docs
└── docs

3 directories, 1 file
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("chmod, chown and touch", () => {
  const transcript = String.raw`
$ ln -s docs dl; ln -s nope broken; ln -s loop loop
$ chmod 700 dl; ls -ld dl docs
lrwxrwxrwx 1 alice alice    4 Dec 22 10:30 dl -> docs
drwx------ 3 alice alice 4096 Dec 22 10:30 docs
$ chmod 600 broken; chmod -v 600 broken; chmod 600 loop
chmod: cannot operate on dangling symlink 'broken'
chmod: cannot operate on dangling symlink 'broken'
'broken' could not be accessed
chmod: cannot access 'loop': Too many levels of symbolic links
[1]
$ chmod -Rv 755 .
mode of '.' retained as 0755 (rwxr-xr-x)
mode of './a.txt' changed from 0644 (rw-r--r--) to 0755 (rwxr-xr-x)
mode of './docs' changed from 0700 (rwx------) to 0755 (rwxr-xr-x)
mode of './docs/one.txt' changed from 0644 (rw-r--r--) to 0755 (rwxr-xr-x)
mode of './docs/sub' retained as 0755 (rwxr-xr-x)
mode of './docs/sub/two.txt' changed from 0644 (rw-r--r--) to 0755 (rwxr-xr-x)
neither symbolic link './dl' nor referent has been changed
neither symbolic link './broken' nor referent has been changed
neither symbolic link './loop' nor referent has been changed
$ chown alice broken; chown -h alice broken; chgrp -v staff dl; chgrp -hv staff dl; chgrp -R --dereference staff .
chown: cannot dereference 'broken': No such file or directory
changed group of 'dl' from alice to staff
changed group of 'dl' from alice to staff
chgrp: -R --dereference requires either -H or -L
[1]
$ touch -h dl broken; touch broken; ls nope
nope
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("du counts a file with several names once", () => {
  const transcript = String.raw`
$ ln a.txt hard; ln -s docs dl; ln -s a.txt link
$ du -a .; du -al .; du dl dl/; du -L dl; du -D dl; du -P dl
4	./a.txt
4	./docs/one.txt
4	./docs/sub/two.txt
8	./docs/sub
16	./docs
0	./dl
0	./link
24	.
4	./a.txt
4	./docs/one.txt
4	./docs/sub/two.txt
8	./docs/sub
16	./docs
4	./hard
0	./dl
0	./link
28	.
0	dl
8	dl/sub
16	dl/
8	dl/sub
16	dl
8	dl/sub
16	dl
0	dl
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("grep, sed and other commands", () => {
  const transcript = String.raw`
$ ln -s docs dl; ln -s docs/one.txt link; ln -s nope docs/broken; ln -s .. docs/up
$ grep -r one .; grep -r one dl; grep -R two docs
./docs/one.txt:one
dl/one.txt:one
docs/sub/two.txt:two
grep: docs/broken: No such file or directory
grep: docs/up/docs: warning: recursive directory loop
grep: docs/up/dl: warning: recursive directory loop
[2]
$ sed -i s/one/ONE/ dl/one.txt; cat docs/one.txt; sed -i --follow-symlinks s/ONE/three/ link; cat docs/one.txt
ONE
three
$ sed -i s/three/four/ link; ls -l link; cat docs/one.txt
-rw-r--r-- 1 alice alice 5 Dec 22 10:30 link
three
$ tee dl/new < link > /dev/null; cat docs/new; wc -l dl/new; mkdir dl; mkdir dl/x; ls docs
four
1 dl/new
mkdir: cannot create directory ‘dl’: File exists
broken	new  one.txt  sub  up  x
$ diff docs dl; echo d*; echo d*/; echo docs/b*; echo d*/broken
Common subdirectories: docs/sub and dl/sub
Common subdirectories: docs/up and dl/up
Common subdirectories: docs/x and dl/x
dl docs
dl/ docs/
docs/broken
dl/broken docs/broken
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("install replaces links", () => {
  const transcript = String.raw`
$ ln -s a.txt link; ln a.txt hard; ln -s nope broken
$ install a.txt link; ls -l link; install -v a.txt hard broken docs; install a.txt hard; stat -c %h a.txt
-rwxr-xr-x 1 alice alice 6 Dec 22 10:30 link
'a.txt' -> 'docs/a.txt'
'hard' -> 'docs/hard'
install: cannot stat 'broken': No such file or directory
1
$ ln -sf a.txt link; install link a.txt; install a.txt a.txt
install: 'link' and 'a.txt' are the same file
install: 'a.txt' and 'a.txt' are the same file
[1]
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("only the owner follows a link in /tmp", () => {
  const transcript = String.raw`
$ ln -s /home/alice/a.txt /tmp/mine; cat /tmp/mine; ls -l /tmp
hello
total 0
lrwxrwxrwx 1 alice alice 17 Dec 22 10:30 mine -> /home/alice/a.txt
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});
