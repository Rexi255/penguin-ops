// Which existing files `cp` and `mv` replace: `-n` and `-u`, following copy.c 9.7.

import { expect, test } from "vitest";

import { TEST_TIME } from "./test-shell";
import { replay } from "./transcript-testing";

const HOUR = 3_600_000;

const FILES = {
  "/home/alice/old": { content: "old\n", mtime: TEST_TIME - 2 * HOUR },
  "/home/alice/mid": { content: "mid\n", mtime: TEST_TIME - HOUR },
  "/home/alice/same": { content: "same\n", mtime: TEST_TIME - HOUR },
  "/home/alice/new": { content: "new\n", mtime: TEST_TIME },
  "/home/alice/from/mid": { content: "from\n", mtime: TEST_TIME },
  "/home/alice/from/only": { content: "only\n", mtime: TEST_TIME },
  "/home/alice/to/mid": { content: "to\n", mtime: TEST_TIME - HOUR },
};

test("cp -n keeps every existing file and is no error", () => {
  const transcript = String.raw`
$ cp -n new old; cat old
old
$ cp -nv new old copy
cp: target 'copy': No such file or directory
[1]
$ cp -nv new copy; cp -n new new
'new' -> 'copy'
$ cp -rn from/. to; cat to/mid to/only
to
only
$ cp -i -n new old; cat old
old
$ cp -n -f new old; cat old
old
$ cp -un new old; cat old
old
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("cp -u replaces only older files", () => {
  const transcript = String.raw`
$ cp -uv new old; cp -uv mid new; cp -uv mid same
'new' -> 'old'
$ cat old new same
new
new
same
$ cp -u mid mid
cp: 'mid' and 'mid' are the same file
[1]
$ cp -uv mid fresh; cp -ruv from/. to
'mid' -> 'fresh'
'from/./mid' -> 'to/./mid'
'from/./only' -> 'to/./only'
$ cp --update=older mid new; cat new
new
$ cp --update=all mid new; cat new
mid
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("--update=none and none-fail keep existing files", () => {
  const transcript = String.raw`
$ cp --update=none new old; cat old
old
$ cp --update=none-fail new old
cp: not replacing 'old'
[1]
$ mv --update=none-fail new old; cat new old
mv: not replacing 'old'
new
old
$ cp --update=no new old
cp: ambiguous argument ‘no’ for ‘--update’
Valid arguments are:
  - ‘all’
  - ‘none’
  - ‘none-fail’
  - ‘older’
Try 'cp --help' for more information.
[1]
$ mv --update=x new old
mv: invalid argument ‘x’ for ‘--update’
Valid arguments are:
  - ‘all’
  - ‘none’
  - ‘none-fail’
  - ‘older’
Try 'mv --help' for more information.
[1]
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("mv -n and -u leave both files if they do not move", () => {
  const transcript = String.raw`
$ mv -n new old; cat new old
new
old
$ mv -n from/mid from/only to; ls from to
from:
mid

to:
mid  only
$ mv -uv mid new; mv -uv new old; ls mid new
renamed 'new' -> 'old'
ls: cannot access 'new': No such file or directory
mid
[2]
$ mv -n -f mid old; cat old
mid
$ mv -nv old same; mv -nv old free
renamed 'old' -> 'free'
$ mv -n nothing free
mv: cannot stat 'nothing': No such file or directory
[1]
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});
