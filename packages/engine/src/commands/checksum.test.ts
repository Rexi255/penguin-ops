import { describe, expect, test } from "vitest";

import { cat } from "./cat";
import { cksum, md5sum, sha1sum, sha224sum, sha256sum, sha384sum, sha512sum } from "./checksum";
import { echo } from "./echo";
import { testShell } from "./test-shell";

const run = testShell(
  [cat, cksum, echo, md5sum, sha1sum, sha224sum, sha256sum, sha384sum, sha512sum],
  {
    "/home/alice/docs/": {},
    "/home/alice/f": "b 2\na 10\nc 1\n",
    "/home/alice/u1": "a\nb\n",
    "/home/alice/empty": "",
    "/home/alice/s30":
      "1\n2\n3\n4\n5\n6\n7\n8\n9\n10\n11\n12\n13\n14\n15\n16\n17\n18\n19\n20\n21\n22\n23\n24\n25\n26\n27\n28\n29\n30\n",
    "/home/alice/para":
      "This is a longer paragraph of text. It has several sentences, and some (parenthetical) remarks!  Does it wrap well?\nYes, it does; the lines are filled up to the width that was chosen by the user, or 75 columns.\n\n  Indented paragraph here with a number of words that go on and on until the line is full at last.\n  second line of it\nother indent now with more words\n\n\n- item one is a tagged thing with text\n  that continues on the next line with more words so that it is long\n- item two\n",
    "/home/alice/sums":
      "79a67a7e9c07993499a0e36ec2439727  f\ndd8c6a395b5dd36c56d23275028f526c  u1\n",
    "/home/alice/tags":
      "MD5 (f) = 79a67a7e9c07993499a0e36ec2439727\nMD5 (u1) = dd8c6a395b5dd36c56d23275028f526c\n",
    "/home/alice/bad":
      "09a67a7e9c07993499a0e36ec2439727 *f\n0d8c6a395b5dd36c56d23275028f526c *nofile\n",
    "/home/alice/mixed":
      "79a67a7e9c07993499a0e36ec2439727 *f\ndd8c6a395b5dd36c56d23275028f526c *u1\ngarbage\n",
    "/home/alice/junk": "x\n",
  },
);

describe("checksum", () => {
  // Compared with the output of GNU coreutils and util-linux in the C.UTF-8 locale.
  test.each([
    [
      "md5sum --tag f u1 para s30 empty",
      "MD5 (f) = 79a67a7e9c07993499a0e36ec2439727\nMD5 (u1) = dd8c6a395b5dd36c56d23275028f526c\nMD5 (para) = b09fc996685c49ea3d07b8fc162eedf3\nMD5 (s30) = da89770dab7dcab843f2ce109bb879ca\nMD5 (empty) = d41d8cd98f00b204e9800998ecf8427e\n",
      "",
      0,
    ],
    ["md5sum -b f", "79a67a7e9c07993499a0e36ec2439727 *f\n", "", 0],
    [
      "md5sum --tag -t f",
      "",
      "md5sum: --tag does not support --text mode\nTry 'md5sum --help' for more information.\n",
      1,
    ],
    ["md5sum -b --tag f", "MD5 (f) = 79a67a7e9c07993499a0e36ec2439727\n", "", 0],
    ["md5sum -c sums", "f: OK\nu1: OK\n", "", 0],
    ["md5sum -c tags", "f: OK\nu1: OK\n", "", 0],
    [
      "md5sum -c bad",
      "f: FAILED\nnofile: FAILED open or read\n",
      "md5sum: nofile: No such file or directory\nmd5sum: WARNING: 1 listed file could not be read\nmd5sum: WARNING: 1 computed checksum did NOT match\n",
      1,
    ],
    ["md5sum -c mixed", "f: OK\nu1: OK\n", "md5sum: WARNING: 1 line is improperly formatted\n", 0],
    [
      "md5sum -cw mixed",
      "f: OK\nu1: OK\n",
      "md5sum: mixed: 3: improperly formatted MD5 checksum line\nmd5sum: WARNING: 1 line is improperly formatted\n",
      0,
    ],
    [
      "md5sum -c --strict mixed",
      "f: OK\nu1: OK\n",
      "md5sum: WARNING: 1 line is improperly formatted\n",
      1,
    ],
    [
      "md5sum -c --quiet bad",
      "f: FAILED\nnofile: FAILED open or read\n",
      "md5sum: nofile: No such file or directory\nmd5sum: WARNING: 1 listed file could not be read\nmd5sum: WARNING: 1 computed checksum did NOT match\n",
      1,
    ],
    ["md5sum -c --status bad", "", "md5sum: nofile: No such file or directory\n", 1],
    [
      "md5sum -c --ignore-missing bad",
      "f: FAILED\n",
      "md5sum: WARNING: 1 computed checksum did NOT match\nmd5sum: bad: no file was verified\n",
      1,
    ],
    ["md5sum -c junk", "", "md5sum: junk: no properly formatted checksum lines found\n", 1],
    ["md5sum -c nofile", "", "md5sum: nofile: No such file or directory\n", 1],
    ["md5sum -c < sums", "f: OK\nu1: OK\n", "", 0],
    ["md5sum f | md5sum -c -", "f: OK\n", "", 0],
    [
      "md5sum --quiet f",
      "",
      "md5sum: the --quiet option is meaningful only when verifying checksums\nTry 'md5sum --help' for more information.\n",
      1,
    ],
    [
      "md5sum --status f",
      "",
      "md5sum: the --status option is meaningful only when verifying checksums\nTry 'md5sum --help' for more information.\n",
      1,
    ],
    [
      "md5sum -w f",
      "",
      "md5sum: the --warn option is meaningful only when verifying checksums\nTry 'md5sum --help' for more information.\n",
      1,
    ],
    [
      "md5sum --strict f",
      "",
      "md5sum: the --strict option is meaningful only when verifying checksums\nTry 'md5sum --help' for more information.\n",
      1,
    ],
    [
      "md5sum --ignore-missing f",
      "",
      "md5sum: the --ignore-missing option is meaningful only when verifying checksums\nTry 'md5sum --help' for more information.\n",
      1,
    ],
    [
      "md5sum --strict --quiet f",
      "",
      "md5sum: the --quiet option is meaningful only when verifying checksums\nTry 'md5sum --help' for more information.\n",
      1,
    ],
    [
      "md5sum -c --tag sums",
      "",
      "md5sum: the --tag option is meaningless when verifying checksums\nTry 'md5sum --help' for more information.\n",
      1,
    ],
    [
      "md5sum -c -b sums",
      "",
      "md5sum: the --binary and --text options are meaningless when verifying checksums\nTry 'md5sum --help' for more information.\n",
      1,
    ],
    [
      "md5sum -cz sums",
      "",
      "md5sum: the --zero option is not supported when verifying checksums\nTry 'md5sum --help' for more information.\n",
      1,
    ],
    [
      "echo 'd41d8cd98f00b204e9800998ecf8427e  nofile' | md5sum -c --ignore-missing",
      "",
      "md5sum: 'standard input': no file was verified\n",
      1,
    ],
    ["sha256sum -c sums", "", "sha256sum: sums: no properly formatted checksum lines found\n", 1],
    [
      "sha256sum -c --warn sums",
      "",
      "sha256sum: sums: 1: improperly formatted SHA256 checksum line\nsha256sum: sums: 2: improperly formatted SHA256 checksum line\nsha256sum: sums: no properly formatted checksum lines found\n",
      1,
    ],
    [
      "cat bad bad | md5sum -c",
      "f: FAILED\nnofile: FAILED open or read\nf: FAILED\nnofile: FAILED open or read\n",
      "md5sum: nofile: No such file or directory\nmd5sum: nofile: No such file or directory\nmd5sum: WARNING: 2 listed files could not be read\nmd5sum: WARNING: 2 computed checksums did NOT match\n",
      1,
    ],
    [
      "echo -e 'x\\ny' | cat sums - | md5sum -c",
      "f: OK\nu1: OK\n",
      "md5sum: WARNING: 2 lines are improperly formatted\n",
      0,
    ],
    [
      "echo -e '# x\\n\\n  ' | cat sums - | md5sum -c -w",
      "f: OK\nu1: OK\n",
      "md5sum: 'standard input': 5: improperly formatted MD5 checksum line\nmd5sum: WARNING: 1 line is improperly formatted\n",
      0,
    ],
    ["echo 'D41D8CD98F00B204E9800998ECF8427E *empty' | md5sum -c", "empty: OK\n", "", 0],
    ["echo 'd41d8cd98f00b204e9800998ecf8427e empty' | md5sum -c", "empty: OK\n", "", 0],
    [
      "echo '\\d41d8cd98f00b204e9800998ecf8427e  em\\xpty' | md5sum -c",
      "",
      "md5sum: 'standard input': no properly formatted checksum lines found\n",
      1,
    ],
    ["echo 'MD5(empty)= d41d8cd98f00b204e9800998ecf8427e' | md5sum -c", "empty: OK\n", "", 0],
    [
      "echo 'MD5 (empty) = d41d8cd98f00b204e9800998ecf842' | md5sum -c",
      "",
      "md5sum: 'standard input': no properly formatted checksum lines found\n",
      1,
    ],
    [
      "sha1sum --tag f para s30 empty",
      "SHA1 (f) = a81052e3434139bb443c9b81835df2041a97314e\nSHA1 (para) = 83342d9222e0f30e2a8aeadce3272c65a3c1a8d4\nSHA1 (s30) = 31db9994df40cb599f6436beb46ff4d9c2249e24\nSHA1 (empty) = da39a3ee5e6b4b0d3255bfef95601890afd80709\n",
      "",
      0,
    ],
    [
      "sha224sum --tag f para s30 empty",
      "SHA224 (f) = 7e4d0d9aff45993a05713411633b03dcb7968044e7c6e26455878e35\nSHA224 (para) = 147ea7842584db4131fc1d0b7e9c436ff2763295f639733260f72615\nSHA224 (s30) = b533255f8eb18788b057f8301553487c16e91f40db6e49d21581df16\nSHA224 (empty) = d14a028c2a3a2bc9476102bb288234c415a2b01f828ea62ac5b3e42f\n",
      "",
      0,
    ],
    [
      "sha256sum --tag f para s30 empty",
      "SHA256 (f) = f5fb77b35f75e65450f76a64fb1f9233259d448c4fe81a6c3d4aa492066d3b30\nSHA256 (para) = fbf2060880b751de11180776e9571b677819c3104e8fef2084372dd60727b8d2\nSHA256 (s30) = 4becb4afc4bbb0706eb8df24e32b8924925961ef48a2ac0e4a95cd7da10e97a5\nSHA256 (empty) = e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855\n",
      "",
      0,
    ],
    [
      "sha384sum --tag f para s30 empty",
      "SHA384 (f) = 9d9238b8e994752398fe49eb7b17f2a663e7bf13856fccc2c8a0b46bf212f1caa67b748bf7c4bbfe4036d386506708b5\nSHA384 (para) = 33b0bafb01426dd6270e62b81d50cb0c664530f49cb76c3a94fadc32071448bb37f83171d239989e882728c11a004fb8\nSHA384 (s30) = 9115a80b8698a8d9f095b444771a2a6e2bed650b3627392d3a1e91d4f7ac5812835da607ecdcba8f98a78b7bc544ce97\nSHA384 (empty) = 38b060a751ac96384cd9327eb1b1e36a21fdb71114be07434c0cc7bf63f6e1da274edebfe76f65fbd51ad2f14898b95b\n",
      "",
      0,
    ],
    [
      "sha512sum --tag f para s30 empty",
      "SHA512 (f) = fd325207b1c0caa3fcca6219cc7815ee07c435f27a777edb7e41d4ae5acba8e4d5422eff2c651800758ff84043ff21fc3eaa01908b17abae86255e6c380dc363\nSHA512 (para) = 5efa9e62dc2ffadce6851818b9f86ddcbc1f6efb782ac8bf7e7367bfb40dac98bdafaf852d578f8808ef7836de062a7feb3c4acb0f7b52c6a1fd1ef742eb54ab\nSHA512 (s30) = bd257597a6e59f5ffa3be1ef76ba1d288ddf45d6573986ff6ea97076311cc4120af8919e42effdda331e877ef5d6ce58b34c930114edc383d65e2e5168263f25\nSHA512 (empty) = cf83e1357eefb8bdf1542850d66d8007d620e4050b5715dc83f4a921d36ce9ce47d0d13c5d85f2b0ff8318d2877eec2f63b931bd47417a81a538327af927da3e\n",
      "",
      0,
    ],
    [
      "cksum f empty para s30 nofile",
      "3964315203 13 f\n4294967295 0 empty\n2372116761 485 para\n2398169153 81 s30\n",
      "cksum: nofile: No such file or directory\n",
      1,
    ],
    ["cksum < f", "3964315203 13\n", "", 0],
    ["cksum - < f", "3964315203 13 -\n", "", 0],
    ["cksum -a md5 f", "MD5 (f) = 79a67a7e9c07993499a0e36ec2439727\n", "", 0],
    ["cksum -a md5 --untagged f", "79a67a7e9c07993499a0e36ec2439727  f\n", "", 0],
    [
      "cksum -a sha256 f",
      "SHA256 (f) = f5fb77b35f75e65450f76a64fb1f9233259d448c4fe81a6c3d4aa492066d3b30\n",
      "",
      0,
    ],
    [
      "cksum -a bsd f u1 para s30",
      "32986     1 f\n41033     1 u1\n35667     1 para\n06905     1 s30\n",
      "",
      0,
    ],
    ["cksum -a sysv f u1 para s30", "616 1 f\n215 1 u1\n43172 1 para\n2916 1 s30\n", "", 0],
    ["cksum -a bsd < f", "32986     1\n", "", 0],
    ["cksum -a sysv < f", "616 1\n", "", 0],
    ["cksum -c sums", "", "cksum: sums: no properly formatted checksum lines found\n", 1],
    ["cksum -c tags", "f: OK\nu1: OK\n", "", 0],
    ["cksum -a md5 -c sums", "f: OK\nu1: OK\n", "", 0],
    ["cksum --tag f", "3964315203 13 f\n", "", 0],
    ["cksum --untagged f", "3964315203 13 f\n", "", 0],
    [
      "cksum --quiet f",
      "",
      "cksum: the --quiet option is meaningful only when verifying checksums\nTry 'cksum --help' for more information.\n",
      1,
    ],
    ["cksum -a crc --untagged f", "3964315203 13 f\n", "", 0],
    ["cksum -c nofile", "", "cksum: nofile: No such file or directory\n", 1],
    [
      "cksum -cw sums",
      "",
      "cksum: sums: 1: improperly formatted CRC checksum line\ncksum: sums: 2: improperly formatted CRC checksum line\ncksum: sums: no properly formatted checksum lines found\n",
      1,
    ],
    ["cksum -c mixed", "", "cksum: mixed: no properly formatted checksum lines found\n", 1],
    [
      "echo -e 'MD5 (empty) = d41d8cd98f00b204e9800998ecf8427e\\nSHA1 (empty) = da39a3ee5e6b4b0d3255bfef95601890afd80709' | cksum -c",
      "empty: OK\nempty: OK\n",
      "",
      0,
    ],
    [
      "md5sum -cw junk tags",
      "f: OK\nu1: OK\n",
      "md5sum: junk: 1: improperly formatted MD5 checksum line\nmd5sum: junk: no properly formatted checksum lines found\n",
      1,
    ],
  ])("%s", (input, out, err, status) => {
    expect(run(input)).toMatchObject({ out, err, status, notice: undefined });
  });
});

const more = testShell(
  [cat, cksum, echo, md5sum, sha1sum, sha224sum, sha256sum, sha384sum, sha512sum],
  {
    "/home/alice/docs/": {},
    "/home/alice/a": "größe\n",
    "/home/alice/back\\slash": "",
    "/home/alice/secret": { content: "top\n", owner: "root", mode: 0o600 },
    "/home/alice/line\nbreak": "",
  },
);

describe("the checksum commands in the game", () => {
  test.each([
    ["echo -n | md5sum", "d41d8cd98f00b204e9800998ecf8427e  -\n", "", 0],
    ["echo -n abc | md5sum", "900150983cd24fb0d6963f7d28e17f72  -\n", "", 0],
    ["echo -n abc | sha1sum", "a9993e364706816aba3e25717850c26c9cd0d89d  -\n", "", 0],
    [
      "echo -n abc | sha224sum",
      "23097d223405d8228642a477bda255b32aadbce4bda0b3f7e36c9da7  -\n",
      "",
      0,
    ],
    [
      "echo -n abc | sha256sum",
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad  -\n",
      "",
      0,
    ],
    [
      "echo -n abc | sha384sum",
      "cb00753f45a35e8bb5a03d699ac65007272c32ab0eded1631a8b605a43ff5bed8086072ba1e7cc2358baeca134c825a7  -\n",
      "",
      0,
    ],
    [
      "echo -n abc | sha512sum",
      "ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f  -\n",
      "",
      0,
    ],
    ["echo -n 123456789 | cksum -a crc32b", "3421780262 9\n", "", 0],
    ["echo -n 123456789 | cksum", "930766865 9\n", "", 0],
  ])("the test vector %s", (input, out, err, status) => {
    expect(more(input)).toMatchObject({ out, err, status });
  });

  test.each([
    [
      "md5sum 'back\\slash' secret",
      "\\d41d8cd98f00b204e9800998ecf8427e  back\\\\slash\n",
      "md5sum: secret: Permission denied\n",
      1,
    ],
    [
      "md5sum --tag 'back\\slash'",
      "\\MD5 (back\\\\slash) = d41d8cd98f00b204e9800998ecf8427e\n",
      "",
      0,
    ],
    ["md5sum -z 'back\\slash'", "d41d8cd98f00b204e9800998ecf8427e  back\\slash\u0000", "", 0],
    ["md5sum 'back\\slash' | md5sum -c", "\\back\\\\slash: OK\n", "", 0],
    ["md5sum -b a", "ae11a544f316c2f6de4992dec3fe06c1 *a\n", "", 0],
    [
      "sha256sum a > sums; echo x > a; sha256sum -c sums",
      "a: FAILED\n",
      "sha256sum: WARNING: 1 computed checksum did NOT match\n",
      1,
    ],
    [
      "sha256sum a > sums; sha256sum -c sums secret",
      "a: OK\n",
      "sha256sum: secret: Permission denied\n",
      1,
    ],
    ["cksum -a md5 -z a", "MD5 (a) = ae11a544f316c2f6de4992dec3fe06c1\u0000", "", 0],
  ])("%s", (input, out, err, status) => {
    expect(more(input)).toMatchObject({ out, err, status });
  });

  test.each([
    ["md5sum -c docs", "", "md5sum: docs: Is a directory\n", 1],
    ["cksum docs", "", "cksum: docs: Is a directory\n", 1],
    [
      "cksum -a crc -c a",
      "",
      "cksum: --check is not supported with --algorithm={bsd,sysv,crc,crc32b}\n",
      1,
    ],
    [
      "cksum -a foo a",
      "",
      "cksum: invalid argument ‘foo’ for ‘--algorithm’\nValid arguments are:\n  - ‘bsd’\n  - ‘sysv’\n  - ‘crc’\n  - ‘crc32b’\n  - ‘md5’\n  - ‘sha1’\n  - ‘sha224’\n  - ‘sha256’\n  - ‘sha384’\n  - ‘sha512’\n  - ‘blake2b’\n  - ‘sm3’\nTry 'cksum --help' for more information.\n",
      1,
    ],
  ])("@differential %s", (input, out, err, status) => {
    expect(more(input)).toMatchObject({ out, err, status });
  });

  test.each([
    ["md5sum", { key: "terminal-input-not-simulated" }],
    ["sha1sum -c", { key: "terminal-input-not-simulated" }],
    ["cksum", { key: "terminal-input-not-simulated" }],
    [
      "echo 'd41d8cd98f00b204e9800998ecf8427e  -' > sums; md5sum -c sums",
      { key: "terminal-input-not-simulated" },
    ],
    ["cksum -a sm3 a", { key: "option-not-simulated", option: "--algorithm=sm3" }],
    ["cksum --raw a", { key: "option-not-simulated", option: "--raw" }],
    ["md5sum --help", { key: "option-not-simulated", option: "--help" }],
  ])("%s stops with a notice", (input, notice) => {
    expect(more(input).notice).toEqual(notice);
  });
});
