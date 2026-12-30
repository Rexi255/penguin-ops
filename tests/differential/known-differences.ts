// The cases in which the simulation does something else than a recorded system, and why that is
// right (ADR 0189). A difference that nobody can explain is a bug in the simulation.
//
// Git for Windows is close to Debian 13 but not the same: its Bash, sed, grep, find and awk are
// newer, its coreutils are older, and it runs on Windows. A recording of a real Debian 13 decides
// the cases whose reason names a version.

export interface KnownDifferences {
  /** The name of the recording. */
  readonly recording: string;
  readonly reason: string;
  /** Whether the game stops these cases with a notice about a feature that it does not simulate. */
  readonly notSimulated?: true;
  /** The cases as `<case file>: <script>`. */
  readonly cases: readonly string[];
}

export const KNOWN_DIFFERENCES: readonly KnownDifferences[] = [
  {
    recording: "git-bash",
    reason: "The game does not simulate the option or feature and says so.",
    notSimulated: true,
    cases: [
      "awk: awk 'BEGIN {\"echo hi\" | getline x; print x}'",
      "awk: awk '{print $1 | \"sort\"}' people",
      "awk: awk 'BEGIN { print system(\"exit 3\") }'",
      "diff: diff -e old new",
      "diff: diff -n old new",
      "diff: diff -B old <(echo; cat old)",
      "files: ls -m",
      "files: ls -Q",
      "files: ls --sort=foo",
      "files: touch -d foo x",
      "grep: grep --color=always ok app.log",
      "grep: grep -u ok app.log",
      "grep: grep --color=foo ok app.log",
      "grep: grep -P '\\d+%' app.log",
      "sed: sed '2e' lines",
      "shell: x=5; readonly x; x=6; echo $x",
      "shell: set -q",
      "shell: wait; echo $?",
      "shell: declare -i n=3+4; echo $n",
      "shell: declare -r c=1; c=2; echo x",
      "shell: declare -a a=(1 2)",
      "shell: time true > /dev/null",
      "shell: times > /dev/null",
      "shell: exec echo replaced; echo never",
      "shell: trap 'echo bye' EXIT",
      "shell: getopts a x",
      "shell: jobs",
      "shell: hash",
      "shell: ulimit -q",
      "shell: enable nosuch",
      "shell: fc",
      "shell: bind",
      "shell: nice nosuch; echo $?",
      "sort: sort -R --random-source=/dev/null docs",
      "text: od -c left",
      "text: od -An -tx1 left",
    ],
  },
  {
    recording: "git-bash",
    reason: "The engine reads all options before the command starts, so it joins or orders these.",
    cases: ["grep: grep -1 -2 Fri app.log", "grep: grep -e ok -f nofile -m x app.log"],
  },
  {
    recording: "git-bash",
    reason: "Bash 5.3 changed these messages, exit statuses and usage lines; Debian 13 has 5.2.37.",
    cases: [
      "files: cd docs sub",
      "files: cd ''; echo $?",
      "shell: unset 1a",
      "shell: [ 1 -eq a ]; echo $?",
      "shell: exit 3 4; echo $?",
      "shell: echo $((1+))",
      "shell: echo $((a b))",
      "shell: echo $((1.5 + 1))",
      "shell: let 'x = 3 *'; echo $?",
      "shell: source",
      "shell: eval 'if'",
      "shell: export -q",
      "shell: read -q x",
      "shell: shift x",
      "shell: shift 1 2",
      "shell: for i in 1; do break x; done; echo after",
      "shell: f() { return 1 2; }; f; echo $?",
      "shell: kill abc",
      "shell: if true; then",
      "shell: case x in a) echo",
      "shell: { echo a }",
      "shell: ( echo a",
      "shell: echo $(",
      "shell: echo $(echo a",
      "shell: echo ${",
    ],
  },
  {
    recording: "git-bash",
    reason:
      "sed 4.10 quotes with '…' where the 4.9 of Debian 13 has `…', and words some messages anew.",
    cases: [
      "sed: sed 's/o/x' lines",
      "sed: sed 'k' lines",
      "sed: sed '2,p' lines",
      "sed: sed 's/o/x/gg' lines",
      "sed: sed 's/o/x/0' lines",
      "sed: sed 's/o/x/pq' lines",
      "sed: sed 'b nolabel' lines",
      "sed: sed '{p' lines",
      "sed: sed 'p}' lines",
      "sed: sed 'y/abc/xy/' lines",
      "sed: sed 's/a/\\1/' lines",
      "sed: sed",
      "sed: sed -n",
      "sed: sed --foo p lines",
      "sed: sed 'a' lines",
    ],
  },
  {
    recording: "git-bash",
    reason:
      "Debian's awk is mawk 1.3.4, Git Bash's is GNU awk 5.4: other numbers, strings and bytes.",
    cases: [
      "awk: awk 'BEGIN {print 1/3, 1e6, 1e20, 0.1+0.2, 100000000, 1234567.8}'",
      'awk: awk \'BEGIN {print substr("hello", 0), substr("hello", -1, 3), substr("hello", 2, 100)}\'',
      'awk: awk \'BEGIN {print substr("x", 1.5), "3x"+1, "0x10"+0, ".5"+0, "+5"+0}\'',
      "awk: awk 'BEGIN { print length(\"äöü\") }'",
      "awk: awk 'BEGIN { print 010, 1e3, 1E-2, 0.10 }'",
      "awk: awk 'BEGIN { print log(0), -log(0) }'",
    ],
  },
  {
    recording: "git-bash",
    reason: "coreutils 9.0 words these messages differently from the 9.7 of Debian 13.",
    cases: [
      "files: cp a b nodir",
      "files: cp a b c",
      "files: cp a docs/sub/d/x",
      "files: cp -T a empty",
      "files: cp a b a",
      "files: mv a b nodir",
      "files: install -D a docs/c/x/y",
      "files: install -D a a/x/y",
      "files: install a a/x",
      "text: cut -c1 -f1 users",
    ],
  },
  {
    recording: "git-bash",
    reason: "findutils 4.11 names the failed command differently from the 4.10 of Debian 13.",
    cases: ["find: echo a | xargs nosuchcmd; echo $?"],
  },
  {
    recording: "git-bash",
    reason: "Recorded in C.UTF-8; Debian's en_US.UTF-8 sorts names without their punctuation.",
    cases: [
      "files: ls -a",
      "files: ls -A",
      "files: cp -rv docs copy | sort",
      "files: rm -rv docs | sort",
    ],
  },
  {
    recording: "git-bash",
    reason: "Windows: other file systems, system calls and checksum modes, and missing programs.",
    cases: [
      "files: mkdir -m 700 new; ls -ld new | cut -c1-10",
      "files: mkdir -m 700 n1; mkdir -m 755 n2; mkdir -m a=rx n3; mkdir -m go-rwx n4; stat -c '%a %n' n1 n2 n3 n4",
      "files: mkdir -pm 700 p1/p2; stat -c '%a %n' p1 p1/p2; mkdir -pm 755 p1/p2; stat -c %a p1/p2",
      "files: mkdir --mode=u=rwx,go= -v new; stat -c %a new",
      "files: mv a nodir/",
      "files: touch nofile/",
      "files: stat -c '%n %s %F' a docs",
      "files: stat nofile",
      "files: which ls nosuch; echo $?",
      "shell: ./lines",
      "shell: env -i bash -c 'echo [$HOME]'",
      "shell: hostname --foo",
      "shell: bc <<< '1+2'",
      "text: xxd left",
      "text: md5sum left",
      "text: sha256sum left right",
    ],
  },
];
