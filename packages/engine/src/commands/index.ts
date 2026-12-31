// The simulated commands (ADR 0007, ADR 0053) and the game commands `help` and `hint`
// (ADR 0103). `COMMANDS` is the list that a game session registers with `createCommandLookup`;
// ROADMAP M1.8 to M1.10 add to it.

import { addgroup, adduser, delgroup, deluser } from "./adduser";
import { gpasswd, groupadd, groupdel, groupmod } from "./group-accounts";
import { passwd } from "./passwd";
import { su } from "./su";
import { sudo } from "./sudo";
import { useradd } from "./useradd";
import { userdel } from "./userdel";
import { usermod } from "./usermod";
import { nologin } from "./user-shell";
import type { RegisteredCommand } from "../command-registry";
import { alias, unalias } from "./alias";
import { awk, mawk } from "./awk";
import { base32, base64 } from "./base-encoding";
import { basename } from "./basename";
import { bash, dash, sh } from "./bash";
import { bc } from "./bc";
import { cal, ncal } from "./cal";
import { cat } from "./cat";
import { cd } from "./cd";
import { cksum, md5sum, sha1sum, sha224sum, sha256sum, sha384sum, sha512sum } from "./checksum";
import { chgrp } from "./chgrp";
import { chmod } from "./chmod";
import { chown } from "./chown";
import { clear } from "./clear";
import { cmp } from "./cmp";
import { column } from "./column";
import { comm } from "./comm";
import { command } from "./command";
import { cp } from "./cp";
import { cut } from "./cut";
import { date } from "./date";
import { df } from "./df";
import { diff } from "./diff";
import { dir, vdir } from "./dir";
import { dirname } from "./dirname";
import { dirs, popd, pushd } from "./dirs";
import { du } from "./du";
import { echo } from "./echo";
import { egrep, fgrep } from "./egrep-fgrep";
import { env } from "./env";
import { builtin, dot, evalCommand, source } from "./eval-source";
import { expand } from "./expand";
import { declare, exportCommand, local, readonlyCommand, typeset } from "./export";
import { expr } from "./expr";
import { factor } from "./factor";
import { file } from "./file";
import { find } from "./find";
import { fmt } from "./fmt";
import { fold } from "./fold";
import { free } from "./free";
import { getent } from "./getent";
import { grep } from "./grep";
import { head } from "./head";
import { createHelp } from "./help";
import { hint } from "./hint";
import { history } from "./history";
import { host, nslookup } from "./host";
import { hostname } from "./hostname";
import { groups, id } from "./id";
import { install } from "./install";
import { ip } from "./ip";
import { join } from "./join";
import { journalctl } from "./journalctl";
import { breakCommand, continueCommand, exitCommand, logout, returnCommand } from "./jump";
import { kill } from "./kill";
import { less } from "./less";
import { link, ln } from "./ln";
import { letCommand } from "./let";
import { ls } from "./ls";
import { dmesg, lsblk, lscpu } from "./lsblk";
import { mkdir } from "./mkdir";
import { mktemp } from "./mktemp";
import { mv } from "./mv";
import { nano } from "./nano";
import { nl } from "./nl";
import { nproc } from "./nproc";
import { numfmt } from "./numfmt";
import { paste } from "./paste";
import { pgrep, pidof, pkill } from "./pgrep";
import { ping, traceroute } from "./ping";
import { printenv } from "./printenv";
import { printf } from "./printf";
import { ps } from "./ps";
import { pwd } from "./pwd";
import { read } from "./read";
import { readlink } from "./readlink";
import { realpath } from "./realpath";
import { rev } from "./rev";
import { rm } from "./rm";
import { rmdir } from "./rmdir";
import { sed } from "./sed";
import { seq } from "./seq";
import { set } from "./set";
import { shift } from "./shift";
import { shuf } from "./shuf";
import { sleep } from "./sleep";
import { sort } from "./sort";
import { split } from "./split";
import { ss } from "./ss";
import { stat } from "./stat";
import { systemctl } from "./systemctl";
import { tac } from "./tac";
import { tail } from "./tail";
import { tee } from "./tee";
import { testBracket, testCommand } from "./test";
import { top } from "./top";
import { touch } from "./touch";
import { tr } from "./tr";
import { tree } from "./tree";
import { colon, falseCommand, trueCommand } from "./true-false";
import { truncate } from "./truncate";
import { tty } from "./tty";
import { type } from "./type";
import { umask } from "./umask";
import { arch, uname } from "./uname";
import { unexpand } from "./unexpand";
import { uniq } from "./uniq";
import { unlink } from "./unlink";
import { unset } from "./unset";
import { uptime, w } from "./uptime";
import { wc } from "./wc";
import { which } from "./which";
import { logname, users, who } from "./who";
import { whoami } from "./whoami";
import { xargs } from "./xargs";
import { yes } from "./yes";

export {
  cat,
  cd,
  clear,
  cp,
  echo,
  grep,
  head,
  hint,
  history,
  less,
  ls,
  mkdir,
  mv,
  nano,
  pwd,
  rm,
  rmdir,
  tail,
  touch,
  wc,
  whoami,
};

/** `help` describes every command of `COMMANDS`, itself included. */
const help = createHelp((name) => COMMANDS.some((command) => command.name === name));

/** All simulated commands and the game commands, sorted by name. */
export const COMMANDS: readonly RegisteredCommand[] = [
  dot,
  colon,
  testBracket,
  addgroup,
  adduser,
  alias,
  arch,
  awk,
  base32,
  base64,
  basename,
  bash,
  bc,
  breakCommand,
  builtin,
  cal,
  cat,
  cd,
  chgrp,
  chmod,
  chown,
  cksum,
  clear,
  cmp,
  column,
  comm,
  command,
  continueCommand,
  cp,
  cut,
  dash,
  date,
  declare,
  delgroup,
  deluser,
  df,
  diff,
  dir,
  dirname,
  dirs,
  dmesg,
  du,
  echo,
  egrep,
  env,
  evalCommand,
  exitCommand,
  expand,
  exportCommand,
  expr,
  factor,
  falseCommand,
  fgrep,
  file,
  find,
  fmt,
  fold,
  free,
  getent,
  gpasswd,
  grep,
  groupadd,
  groupdel,
  groupmod,
  groups,
  head,
  help,
  hint,
  history,
  host,
  hostname,
  id,
  install,
  ip,
  join,
  journalctl,
  kill,
  less,
  letCommand,
  link,
  ln,
  local,
  logname,
  logout,
  ls,
  lsblk,
  lscpu,
  mawk,
  md5sum,
  mkdir,
  mktemp,
  mv,
  nano,
  ncal,
  nl,
  nologin,
  nproc,
  nslookup,
  numfmt,
  passwd,
  paste,
  pgrep,
  pidof,
  ping,
  pkill,
  popd,
  printenv,
  printf,
  ps,
  pushd,
  pwd,
  read,
  readlink,
  readonlyCommand,
  realpath,
  returnCommand,
  rev,
  rm,
  rmdir,
  sed,
  seq,
  set,
  sh,
  sha1sum,
  sha224sum,
  sha256sum,
  sha384sum,
  sha512sum,
  shift,
  shuf,
  sleep,
  sort,
  source,
  split,
  ss,
  stat,
  su,
  sudo,
  systemctl,
  tac,
  tail,
  tee,
  testCommand,
  top,
  touch,
  tr,
  traceroute,
  tree,
  trueCommand,
  truncate,
  tty,
  type,
  typeset,
  umask,
  unalias,
  uname,
  unexpand,
  uniq,
  unlink,
  unset,
  uptime,
  useradd,
  userdel,
  usermod,
  users,
  vdir,
  w,
  wc,
  which,
  who,
  whoami,
  xargs,
  yes,
];
