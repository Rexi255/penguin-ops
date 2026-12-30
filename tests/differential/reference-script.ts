// Writes the Bash script that runs the cases of the differential tests on a real system
// (ADR 0189). It is plain Bash without further files, so that it can be read, copied to a Debian
// machine and run there.
import type { DifferentialCase } from "./case-files.ts";

/** The directory of the real and of the simulated system in which the cases run. */
export const PLAY_DIRECTORY = "/tmp/penguin-ops-differential";

/** The working directory and home of every case. Its parent holds the scripts and the output. */
export const WORK_DIRECTORY = `${PLAY_DIRECTORY}/work`;

export const SETUP_LINE = "bash ../setup.sh > ../out 2> ../err < /dev/null";
export const CASE_LINE = "bash ../case.sh > ../out 2> ../err < /dev/null";

/** The line that ends a case inside the reference script. */
const END = "END_OF_DIFFERENTIAL_CASE";

/** Ends a case that hangs, such as one that waits for input. */
const withTimeout = (line: string) => `timeout 10 ${line}`;

const head = (locale: string) => `#!/bin/bash
# Runs the cases of PenguinOps' differential tests and writes what they did to standard output.
# Written by "npm run differential:record -- --script <file>". It needs a normal user, not root,
# and works only in ${PLAY_DIRECTORY}, which it deletes at the end.
# Usage: bash differential.sh > recording.txt
if [ "$(id -u)" = 0 ]; then
  echo "Run this script as a normal user, not as root." >&2
  exit 1
fi
if [ -z "$DIFFERENTIAL_CHILD" ]; then
  if ! locale -a | grep -i -q '^${locale.replace("UTF-8", "utf-\\?8")}$'; then
    echo "This system has no locale ${locale}." >&2
    exit 1
  fi
  exec env -i DIFFERENTIAL_CHILD=1 LANG=${locale} TERM=xterm-256color \\
    PATH=/usr/local/bin:/usr/bin:/bin:/usr/local/games:/usr/games \\
    HOME=${WORK_DIRECTORY} bash "$0"
fi
unset DIFFERENTIAL_CHILD
umask 022
mkdir ${PLAY_DIRECTORY} || exit 1
trap 'cd / && rm -rf ${PLAY_DIRECTORY}' EXIT

setup() {
  IFS= read -r -d '' setup
}

run() {
  local script number=$1
  IFS= read -r -d '' script
  cd ${PLAY_DIRECTORY} || exit 1
  rm -rf work
  mkdir work
  printf '%s' "$setup" > setup.sh
  printf '%s' "$script" > case.sh
  cd work || exit 1
  if ! ${withTimeout(SETUP_LINE)} || [ -s ../err ]; then
    echo "The setup of case $number fails: $(cat ../err)" >&2
    exit 1
  fi
  ${withTimeout(CASE_LINE)}
  echo "case $number $? out:$(base64 -w 0 ../out) err:$(base64 -w 0 ../err)"
}

echo "system $( (. /etc/os-release && echo "$PRETTY_NAME") 2> /dev/null || uname -s), $LANG"
for tool in bash ls grep sed find diff awk; do
  echo "system $("$tool" --version 2> /dev/null < /dev/null | head -n 1)"
done
`;

/** The reference script for `cases`, which names each case by its index. */
export function referenceScript(cases: readonly DifferentialCase[], locale: string): string {
  let text = head(locale);
  let currentSetup: string | undefined;
  for (const [index, { topic, setup, script }] of cases.entries()) {
    if (`${setup}${script}`.includes(END)) {
      throw new Error(`a case of "${topic}" contains ${END}`);
    }
    if (setup !== currentSetup) {
      text += `\n# ${topic}\nsetup << '${END}'\n${setup}${END}\n`;
      currentSetup = setup;
    }
    text += `run ${String(index)} << '${END}'\n${script}${END}\n`;
  }
  return text;
}
