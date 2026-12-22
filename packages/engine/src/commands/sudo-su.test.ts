// `sudo`, `su` and `passwd` for users other than root (ADR 0188).

import { expect, test } from "vitest";

import { COMMANDS } from ".";
import { testShell } from "./test-shell";
import { replay } from "./transcript-testing";
const FILES = {
  "/etc/": {},
  "/home/alice/note": "hi\n",
  "/home/alice/s.sh": { content: "whoami; echo $1\n", mode: 0o755 },
};
test("@differential sudo runs commands as root", () => {
  const transcript = `
$ sudo whoami; sudo id; sudo cat /etc/shadow | head -n 1; whoami
root
uid=0(root) gid=0(root) groups=0(root)
cat: /etc/shadow: No such file or directory
alice
$ sudo touch /etc/x; ls -l /etc/x; sudo mkdir /srv/new && ls -ld /srv/new
-rw-r--r-- 1 root root 0 Dec 22 10:30 /etc/x
mkdir: cannot create directory ‘/srv/new’: No such file or directory
[1]
$ echo a > /etc/y; echo a | sudo tee /etc/y; sudo rm /etc/y /etc/x; ls /etc
bash: /etc/y: Permission denied
a
$ sudo env
TERM=xterm-256color
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
HOME=/root
LOGNAME=root
USER=root
SHELL=/bin/bash
MAIL=/var/mail/root
SUDO_COMMAND=env
SUDO_USER=alice
SUDO_UID=1000
SUDO_GID=1000
$ sudo A=1 B= env | grep '^[AB]='; X=1 sudo env | grep ^X; export X=1; sudo -E env | grep '^X\\|^HOME'; sudo -E -H env | grep ^HOME
A=1
B=
HOME=/home/alice
X=1
HOME=/root
$ sudo -u bob whoami; sudo -u '#1001' id; sudo -u bob ls /home/bob; sudo -g staff ls
bob
uid=1001(bob) gid=1001(bob) groups=1001(bob),1100(staff)
<option-not-simulated -g>
[1]
$ sudo ./s.sh a; sudo sh -c 'whoami; exit 3'; echo $?
root
a
root
3
$ sudo -s whoami; sudo -i pwd; sudo -i echo 'a  b' '$HOME'; sudo -n true; sudo -k; sudo -K; sudo -v
root
/root
a  b /root
$ sudo -l; sudo -l | cat
Matching Defaults entries for alice on ws01:
    env_reset, mail_badpass,
    secure_path=/usr/local/sbin\\:/usr/local/bin\\:/usr/sbin\\:/usr/bin\\:/sbin\\:/bin,
    use_pty

User alice may run the following commands on ws01:
    (ALL : ALL) NOPASSWD: ALL
Matching Defaults entries for alice on ws01:
    env_reset, mail_badpass, secure_path=/usr/local/sbin\\:/usr/local/bin\\:/usr/sbin\\:/usr/bin\\:/sbin\\:/bin, use_pty

User alice may run the following commands on ws01:
    (ALL : ALL) NOPASSWD: ALL
$ sudo useradd tux; id tux; sudo passwd -d tux; su -c whoami tux
uid=1002(tux) gid=1002(tux) groups=1002(tux)
passwd: password changed.
tux
$ sudo -u root sudo -l
Matching Defaults entries for root on ws01:
    env_reset, mail_badpass,
    secure_path=/usr/local/sbin\\:/usr/local/bin\\:/usr/sbin\\:/usr/bin\\:/sbin\\:/bin,
    use_pty

User root may run the following commands on ws01:
    (ALL : ALL) ALL
$ sudo systemctl restart cron; echo $?
0
$ sudo -S -p x ls
<option-not-simulated -S>
[1]
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("@differential sudo: errors", () => {
  const transcript = `
$ sudo
usage: sudo -h | -K | -k | -V
usage: sudo -v [-ABkNnS] [-g group] [-h host] [-p prompt] [-u user]
usage: sudo -l [-ABkNnS] [-g group] [-h host] [-p prompt] [-U user]
            [-u user] [command [arg ...]]
usage: sudo [-ABbEHkNnPS] [-r role] [-t type] [-C num] [-D directory]
            [-g group] [-h host] [-p prompt] [-R directory] [-T timeout]
            [-u user] [VAR=value] [-i | -s] [command [arg ...]]
usage: sudo -e [-ABkNnS] [-r role] [-t type] [-C num] [-D directory]
            [-g group] [-h host] [-p prompt] [-R directory] [-T timeout]
            [-u user] file ...
[1]
$ sudo nope
sudo: nope: command not found
[1]
$ sudo cd /root
sudo: cd: command not found
sudo: "cd" is a shell built-in command, it cannot be run directly.
sudo: the -s option may be used to run a privileged shell.
sudo: the -D option may be used to run a command in a specific directory.
[1]
$ sudo ./note; sudo ./nope
sudo: ./note: Permission denied
sudo: ./nope: command not found
[1]
$ sudo -u nope ls
sudo: unknown user nope
[1]
$ sudo -x 2>&1 | head -n 2
sudo: invalid option -- 'x'
usage: sudo -h | -K | -k | -V
$ sudo -l ls
<option-not-simulated -l COMMAND>
[1]
$ sudo nano
<command-not-simulated>
[1]
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("sudo and su start a new shell", () => {
  const transcript = `
$ sudo -i
$ pwd; whoami; echo $HOME $USER $SUDO_USER; useradd -m -s /bin/bash tux
/root
root
/root root alice
$ exit
logout
$ sudo -s
$ pwd; whoami; cd /; exit 4
/home/alice
root
exit
[4]
$ pwd; sudo su -
/home/alice
$ su tux
$ pwd; echo $USER $HOME; whoami; su - alice
/root
tux /home/tux
tux
Password: ⌨ x
su: Authentication failure
[1]
$ exit
exit
[1]
$ su - tux
$ pwd; echo $USER; logout
/home/tux
tux
logout
$ logout
logout
$ sudo bash
$ su bob -c 'whoami; pwd'; su - bob -c pwd; su -s /bin/sh bob -c 'echo $0'; su -p bob -c 'echo $HOME'
bob
/home/alice
/home/bob
/bin/sh
/root
$ exit
exit
$ sudo -u bob -i
$ sudo whoami
bob is not in the sudoers file.
[1]
$ exit
logout
[1]
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("@differential accounts without an interactive bash", () => {
  const transcript = `
$ sudo useradd -s /usr/sbin/nologin web; sudo su web; sudo su web -c ls; sudo su - web
This account is currently not available.
This account is currently not available.
su: warning: cannot change directory to /home/web: No such file or directory
This account is currently not available.
[1]
$ sudo useradd tux; sudo su tux
<shell-not-simulated /bin/sh>
[1]
$ sudo su; whoami
<unsupported input-after-new-shell>
[1]
$ echo whoami | sudo su; echo 'whoami; pwd' | sudo -i
root
root
/root
$ sudo usermod -s /bin/none tux; sudo su tux -c ls
usermod: Warning: missing or non-executable shell '/bin/none'
su: failed to execute /bin/none: No such file or directory
[127]
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("@differential su: passwords and errors", () => {
  const transcript = `
$ su
Password: ⌨ guess
su: Authentication failure
[1]
$ su nope
su: user nope does not exist or the user entry does not contain all the required fields
[1]
$ su -x
su: invalid option -- 'x'
Try 'su --help' for more information.
[1]
$ su --help | head -n 3

Usage:
 su [options] [-] [<user> [<argument>...]]
$ echo guess | su
Password: su: Authentication failure
[1]
$ sudo passwd bob
New password: ⌨ hunter22
Retype new password: ⌨ hunter22
passwd: password updated successfully
$ su bob -c whoami
Password: ⌨ hunter22
bob
$ su bob
Password: ⌨ hunter22
$ passwd
Changing password for bob.
Current password: ⌨ wrong
passwd: Authentication token manipulation error
passwd: password unchanged
[10]
$ passwd
Changing password for bob.
Current password: ⌨ hunter22
New password: ⌨ hunter22
The password has not been changed.
New password: ⌨ abc
You must choose a longer password.
New password: ⌨ correct1
Retype new password: ⌨ correct1
passwd: password updated successfully
$ passwd alice
passwd: You may not view or modify password information for alice.
[1]
$ exit
exit
[1]
$ echo correct1 | su bob -c whoami
Password: bob
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test("@differential without the right to be root", () => {
  const transcript = `
$ useradd x; adduser x; reboot
bash: useradd: command not found
bash: adduser: command not found
bash: reboot: command not found
[127]
$ sudo su bob
$ sudo ls
bob is not in the sudoers file.
[1]
$ sudo -l
Sorry, user bob may not run sudo on ws01.
[1]
$ sudo -v
Sorry, user bob may not run sudo on ws01.
[1]
$ useradd x
useradd: Permission denied.
useradd: cannot lock /etc/passwd; try again later.
[1]
$ /usr/sbin/useradd x
useradd: Permission denied.
useradd: cannot lock /etc/passwd; try again later.
[1]
$ /usr/sbin/usermod -aG sudo bob
usermod: Permission denied.
usermod: cannot lock /etc/passwd; try again later.
[1]
$ /usr/sbin/userdel nope; /usr/sbin/groupadd x; /usr/sbin/groupmod -n x staff; /usr/sbin/groupdel staff
userdel: user 'nope' does not exist
groupadd: Permission denied.
groupadd: cannot lock /etc/group; try again later.
groupmod: Permission denied.
groupmod: cannot lock /etc/group; try again later.
groupdel: Permission denied.
groupdel: cannot lock /etc/group; try again later.
[10]
$ /usr/sbin/adduser x; /usr/sbin/addgroup x; /usr/sbin/deluser bob; /usr/sbin/delgroup staff
fatal: Only root may add a user or group to the system.
fatal: Only root may add a user or group to the system.
fatal: Only root may remove a user or group from the system.
fatal: Only root may remove a user or group from the system.
[1]
$ gpasswd -a bob sudo; passwd -d bob; cat /etc/shadow
gpasswd: Permission denied.
passwd: Permission denied.
cat: /etc/shadow: No such file or directory
[1]
`;
  expect(replay(transcript, FILES)).toBe(transcript);
});

test.each(["su", "passwd", "sudo passwd bob", "sudo adduser tux", "sudo adduser"])(
  "%s stops with a notice if nobody can type",
  (input) => {
    const outcome = testShell(COMMANDS)(input);
    expect(outcome.notice).toEqual({ key: "terminal-input-not-simulated" });
    expect(outcome.status).toBe(1);
  },
);

test.each(["userdel", "/usr/sbin/groupadd"])(
  "%s refuses other options with a notice",
  (command) => {
    const { notice } = testShell(COMMANDS)(`sudo ${command} -R /mnt x`);
    expect(notice).toEqual({ key: "option-not-simulated", option: "-R" });
  },
);

test("a user who no longer exists may use neither sudo nor passwd", () => {
  const run = testShell(COMMANDS);
  const { session, world } = run("sudo userdel -f alice");
  expect(run("sudo ls", { session, world }).err).toBe(
    "sudo: you do not exist in the passwd database\n",
  );
  expect(run("passwd", { session, world }).err).toBe("passwd: Cannot determine your user name.\n");
});
