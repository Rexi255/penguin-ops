// The commands for users and groups (ADR 0188): `useradd`, `usermod`, `userdel`, their kin for groups,
// `adduser`, `passwd` and the files in `/etc` that they write.

import { expect, test } from "vitest";

import { replay } from "./transcript-testing";
const FILES = {
  "/etc/skel/.profile": "# profile\n",
  "/etc/skel/bin/run": { content: "x\n", mode: 0o755 },
  "/etc/skel/link": { linkTo: ".profile" },
};
test("@differential useradd: a new account", () => {
  const transcript = `
$ useradd tux; getent passwd tux; getent group tux; id tux; ls -a /home
tux:x:1002:1002::/home/tux:/bin/sh
tux:x:1002:
uid=1002(tux) gid=1002(tux) groups=1002(tux)
.  ..  alice  bob
$ cat /etc/passwd; tail -n 2 /etc/group; useradd x1; userdel x1; ls -l /etc/passwd /etc/shadow; tail -n 1 /etc/shadow
root:x:0:0:root:/root:/bin/bash
alice:x:1000:1000::/home/alice:/bin/bash
bob:x:1001:1001::/home/bob:/bin/bash
tux:x:1002:1002::/home/tux:/bin/sh
staff:x:1100:alice,bob
tux:x:1002:
-rw-r--r-- 1 root root 145 Dec 22 10:30 /etc/passwd
-rw-r----- 1 root root 103 Dec 22 10:30 /etc/shadow
tux:!:20809:0:99999:7:::
$ useradd -m -s /bin/bash -c "Tux Penguin" -G sudo,staff gnu; id gnu; getent passwd gnu; ls -lA /home/gnu
uid=1003(gnu) gid=1003(gnu) groups=1003(gnu),27(sudo),1100(staff)
gnu:x:1003:1003:Tux Penguin:/home/gnu:/bin/bash
total 8
drwxr-xr-x 2 gnu gnu 4096 Dec 22 10:30 bin
lrwxrwxrwx 1 gnu gnu    8 Dec 22 10:30 link -> .profile
-rw-r--r-- 1 gnu gnu   10 Dec 22 10:30 .profile
$ useradd -r -s /usr/sbin/nologin backup; id backup; useradd -r -g staff -M web; id web
uid=999(backup) gid=999(backup) groups=999(backup)
uid=998(web) gid=1100(staff) groups=1100(staff)
$ useradd -u 1500 -g 1100 -b /srv -m far; getent passwd far; ls -ld /srv/far; useradd next; id next
far:x:1500:1100::/srv/far:/bin/sh
drwx------ 3 far staff 4096 Dec 22 10:30 /srv/far
uid=1501(next) gid=1501(next) groups=1501(next)
$ useradd -N -d /home/bob -m lone; id lone
useradd: warning: the home directory /home/bob already exists.
useradd: Not copying any file from skel directory into it.
uid=1502(lone) gid=100 groups=100
$ useradd -s /bin/zsh2 odd
useradd: Warning: missing or non-executable shell '/bin/zsh2'
`;
  expect(replay(transcript, FILES, "root")).toBe(transcript);
});

test("@differential useradd: errors", () => {
  const transcript = `
$ useradd
Usage: useradd [options] LOGIN
       useradd -D
       useradd -D [options]

Options:
      --badname                 do not check for bad names
  -b, --base-dir BASE_DIR       base directory for the home directory of the
                                new account
  -c, --comment COMMENT         GECOS field of the new account
  -d, --home-dir HOME_DIR       home directory of the new account
  -D, --defaults                print or change default useradd configuration
  -e, --expiredate EXPIRE_DATE  expiration date of the new account
  -f, --inactive INACTIVE       password inactivity period of the new account
  -g, --gid GROUP               name or ID of the primary group of the new
                                account
  -G, --groups GROUPS           list of supplementary groups of the new
                                account
  -h, --help                    display this help message and exit
  -k, --skel SKEL_DIR           use this alternative skeleton directory
  -K, --key KEY=VALUE           override /etc/login.defs defaults
  -l, --no-log-init             do not add the user to the lastlog and
                                faillog databases
  -m, --create-home             create the user's home directory
  -M, --no-create-home          do not create the user's home directory
  -N, --no-user-group           do not create a group with the same name as
                                the user
  -o, --non-unique              allow to create users with duplicate
                                (non-unique) UID
  -p, --password PASSWORD       encrypted password of the new account
  -r, --system                  create a system account
  -R, --root CHROOT_DIR         directory to chroot into
  -P, --prefix PREFIX_DIR       prefix directory where are located the /etc/* files
  -s, --shell SHELL             login shell of the new account
  -u, --uid UID                 user ID of the new account
  -U, --user-group              create a group with the same name as the user
  -Z, --selinux-user SEUSER     use a specific SEUSER for the SELinux user mapping
      --selinux-range SERANGE   use a specific MLS range for the SELinux user mapping

[2]
$ useradd a b 2>&1 | head -n 1
Usage: useradd [options] LOGIN
$ useradd bob
useradd: user 'bob' already exists
[9]
$ useradd 'x y'
useradd: invalid user name 'x y': use --badname to ignore
[3]
$ useradd 1234
useradd: invalid user name '1234': use --badname to ignore
[3]
$ useradd -u x tux
useradd: invalid user ID 'x'
[3]
$ useradd -u 1000 tux
useradd: UID 1000 is not unique
[4]
$ useradd -g nope tux
useradd: group 'nope' does not exist
[6]
$ useradd -G sudo,nope,none tux
useradd: group 'nope' does not exist
useradd: group 'none' does not exist
[6]
$ useradd -s bash tux
useradd: invalid shell 'bash'
[3]
$ useradd -c a:b tux
useradd: invalid comment 'a:b'
[3]
$ useradd -d home tux
useradd: invalid home directory 'home'
[3]
$ useradd staff
useradd: group staff exists - if you want to add this user to that group, use -g.
[9]
$ useradd -p x tux
<option-not-simulated -p>
[1]
$ useradd --nope tux 2>&1 | head -n 2
useradd: unrecognized option '--nope'
Usage: useradd [options] LOGIN
$ useradd --help | head -n 3
Usage: useradd [options] LOGIN
       useradd -D
       useradd -D [options]
`;
  expect(replay(transcript, FILES, "root")).toBe(transcript);
});

test("@differential usermod: groups, shell, names and locks", () => {
  const transcript = `
$ useradd -m tux; usermod -aG sudo tux; usermod -aG staff tux; id tux
uid=1002(tux) gid=1002(tux) groups=1002(tux),27(sudo),1100(staff)
$ usermod -G staff tux; id -nG tux; usermod -rG staff tux; id -nG tux
tux staff
tux
$ usermod -s /bin/bash -c "Tux" tux; getent passwd tux; usermod -g staff tux; id tux
tux:x:1002:1002:Tux:/home/tux:/bin/bash
uid=1002(tux) gid=1100(staff) groups=1100(staff)
$ usermod -l gnu tux; getent passwd gnu; mkdir -p /srv/home; usermod -d /srv/home/gnu -m gnu; ls -ld /srv/home /srv/home/gnu; ls /home
gnu:x:1002:1100:Tux:/home/tux:/bin/bash
drwxr-xr-x 3 root root 4096 Dec 22 10:30 /srv/home
drwx------ 3 gnu  tux  4096 Dec 22 10:30 /srv/home/gnu
alice  bob
$ usermod -u 2000 gnu; ls -lA /srv/home/gnu | head -n 2; id gnu
total 8
drwxr-xr-x 2 gnu tux 4096 Dec 22 10:30 bin
uid=2000(gnu) gid=1100(staff) groups=1100(staff)
$ usermod -d /home/alice -m gnu; usermod -d /srv/home/gnu gnu; usermod -d /nope/x -m gnu; getent passwd gnu; usermod -d /home/gnu -m gnu
usermod: directory /home/alice exists
usermod: cannot rename directory /srv/home/gnu to /nope/x
gnu:x:2000:1100:Tux:/nope/x:/bin/bash
usermod: The previous home directory (/nope/x) does not exist or is inaccessible. Move cannot be completed.
[12]
$ usermod -L bob; usermod -U bob; tail -n 2 /etc/shadow | cut -c 1-6
usermod: unlocking the user's password would result in a passwordless account.
You should set a password with usermod -p to unlock this user's password.
bob:!:
gnu:!:
$ usermod bob
usermod: no changes
$ usermod 2>&1 | head -n 1
Usage: usermod [options] LOGIN
$ usermod -a bob 2>&1 | head -n 1
Usage: usermod [options] LOGIN
$ usermod -aG nope bob
usermod: group 'nope' does not exist
[6]
$ usermod -aG staff nobody
usermod: user 'nobody' does not exist
[6]
$ usermod -l alice bob
usermod: user 'alice' already exists
[9]
$ usermod -l 'a b' bob
usermod: invalid user name 'a b': use --badname to ignore
[3]
$ usermod -u 1000 bob
usermod: UID '1000' already exists
[4]
$ usermod -u x bob
usermod: invalid user ID 'x'
[3]
$ usermod -g nope bob
usermod: group 'nope' does not exist
[6]
$ usermod -s sh bob
usermod: invalid shell 'sh'
[3]
$ usermod -l al alice
usermod: user alice is currently used by process 1071
[8]
$ usermod -s /bin/none bob
usermod: Warning: missing or non-executable shell '/bin/none'
$ usermod -e 1 bob
<option-not-simulated -e>
[1]
$ usermod --help | head -n 1
Usage: usermod [options] LOGIN
`;
  expect(replay(transcript, FILES, "root")).toBe(transcript);
});

test("@differential userdel", () => {
  const transcript = `
$ useradd -m tux; userdel tux; getent passwd tux; getent group tux; ls -l /home | tail -n 1
drwx------ 3  1002  1002 4096 Dec 22 10:30 tux
$ useradd gnu; usermod -aG gnu bob; userdel gnu; useradd -g gnu gnu; userdel gnu; getent group gnu
userdel: group gnu not removed because it has other members.
userdel: group gnu not removed because it has other members.
gnu:x:1002:bob
$ useradd -m tux; mkdir -p /home/x; userdel -r tux; ls /home; useradd wo; userdel -r wo
useradd: warning: the home directory /home/tux already exists.
useradd: Not copying any file from skel directory into it.
userdel: tux mail spool (/var/mail/tux) not found
alice  bob  x
userdel: wo mail spool (/var/mail/wo) not found
userdel: wo home directory (/home/wo) not found
$ useradd -d /etc thief; userdel -r thief; ls -d /etc
userdel: thief mail spool (/var/mail/thief) not found
userdel: /etc not owned by thief, not removing
/etc
$ userdel alice; userdel -f alice; id alice
userdel: user alice is currently used by process 1071
id: ‘alice’: no such user
[1]
$ userdel nope
userdel: user 'nope' does not exist
[6]
$ userdel 2>&1 | head -n 1
Usage: userdel [options] LOGIN
$ userdel --help | head -n 1
Usage: userdel [options] LOGIN
`;
  expect(replay(transcript, FILES, "root")).toBe(transcript);
});

test("@differential groupadd, groupmod and groupdel", () => {
  const transcript = `
$ groupadd devs; groupadd -g 2000 ops; groupadd -r sys; tail -n 3 /etc/group
devs:x:1101:
ops:x:2000:
sys:x:999:
$ groupadd devs
groupadd: group 'devs' already exists
[9]
$ groupadd -f devs; groupadd -g 2000 x
groupadd: GID '2000' already exists
[4]
$ groupadd -f -g 2000 more; getent group more
more:x:2001:
$ groupadd -g x y
groupadd: invalid group ID 'x'
[3]
$ groupadd 'a b'
groupadd: 'a b' is not a valid group name
[3]
$ groupadd
Usage: groupadd [options] GROUP

Options:
  -f, --force                   exit successfully if the group already exists,
                                and cancel -g if the GID is already used
  -g, --gid GID                 use GID for the new group
  -h, --help                    display this help message and exit
  -K, --key KEY=VALUE           override /etc/login.defs defaults
  -o, --non-unique              allow to create groups with duplicate
                                (non-unique) GID
  -p, --password PASSWORD       use this encrypted password for the new group
  -r, --system                  create a system account
  -R, --root CHROOT_DIR         directory to chroot into
  -P, --prefix PREFIX_DIR       directory prefix
  -U, --users USERS             list of user members of this group

[2]
$ groupmod -n dev devs; groupmod -g 1100 dev; groupmod -g 3000 -n team staff; getent group team dev
groupmod: GID '1100' already exists
team:x:3000:alice,bob
dev:x:1101:
$ groupmod -n dev team; groupmod -n 'a b' team; groupmod -g x team; groupmod nope
groupmod: group 'dev' already exists
groupmod: invalid group name 'a b'
groupmod: invalid group ID 'x'
groupmod: group 'nope' does not exist
[6]
$ groupmod -g 1234 alice; id alice
uid=1000(alice) gid=1234(alice) groups=1234(alice),27(sudo),3000(team)
$ groupmod
Usage: groupmod [options] GROUP

Options:
  -a, --append                  append the users mentioned by -U option to the group
                                without removing existing user members
  -g, --gid GID                 change the group ID to GID
  -h, --help                    display this help message and exit
  -n, --new-name NEW_GROUP      change the name to NEW_GROUP
  -o, --non-unique              allow to use a duplicate (non-unique) GID
  -p, --password PASSWORD       change the password to this (encrypted)
                                PASSWORD
  -R, --root CHROOT_DIR         directory to chroot into
  -P, --prefix PREFIX_DIR       prefix directory where are located the /etc/* files
  -U, --users USERS             list of user members of this group

[2]
$ groupdel dev; groupdel dev
groupdel: group 'dev' does not exist
[6]
$ groupdel alice; groupdel -f alice; id alice
groupdel: cannot remove the primary group of user 'alice'
uid=1000(alice) gid=1234 groups=1234,27(sudo),3000(team)
$ groupdel
Usage: groupdel [options] GROUP

Options:
  -h, --help                    display this help message and exit
  -R, --root CHROOT_DIR         directory to chroot into
  -P, --prefix PREFIX_DIR       prefix directory where are located the /etc/* files
  -f, --force                   delete group even if it is the primary group of a user

[2]
$ groupadd --help | head -n 1; groupmod --help | head -n 1; groupdel --help | head -n 1
Usage: groupadd [options] GROUP
Usage: groupmod [options] GROUP
Usage: groupdel [options] GROUP
`;
  expect(replay(transcript, FILES, "root")).toBe(transcript);
});

test("@differential gpasswd", () => {
  const transcript = `
$ gpasswd -a bob sudo; id -nG bob; gpasswd -d bob sudo; id -nG bob
Adding user bob to group sudo
bob sudo staff
Removing user bob from group sudo
bob staff
$ gpasswd -d bob sudo
Removing user bob from group sudo
gpasswd: user 'bob' is not a member of 'sudo'
[3]
$ gpasswd -M alice,bob sudo; getent group sudo
sudo:x:27:alice,bob
$ gpasswd -a nope sudo
gpasswd: user 'nope' does not exist
[3]
$ gpasswd -a bob nope
gpasswd: group 'nope' does not exist in /etc/group
[1]
$ gpasswd -a bob -d bob sudo 2>&1 | head -n 1
Usage: gpasswd [option] GROUP
$ gpasswd
Usage: gpasswd [option] GROUP

Options:
  -a, --add USER                add USER to GROUP
  -d, --delete USER             remove USER from GROUP
  -h, --help                    display this help message and exit
  -Q, --root CHROOT_DIR         directory to chroot into
  -r, --delete-password         remove the GROUP's password
  -R, --restrict                restrict access to GROUP to its members
  -M, --members USER,...        set the list of members of GROUP
  -A, --administrators ADMIN,...
                                set the list of administrators for GROUP
Except for the -A and -M options, the options cannot be combined.
[2]
$ gpasswd sudo
<command-not-simulated>
[1]
$ gpasswd --help | head -n 1
Usage: gpasswd [option] GROUP
`;
  expect(replay(transcript, FILES, "root")).toBe(transcript);
});

test("@differential passwd as root", () => {
  const transcript = `
$ passwd bob
New password: ⌨ secret1
Retype new password: ⌨ secret1
passwd: password updated successfully
$ passwd bob
New password: ⌨ a
Retype new password: ⌨ b
Sorry, passwords do not match.
passwd: Authentication token manipulation error
passwd: password unchanged
[10]
$ passwd bob
New password: ⌨ 
No password has been supplied.
New password: ⌨ b
Retype new password: ⌨ b
passwd: password updated successfully
$ passwd bob
New password: ⌨^D
No password has been supplied.
passwd: Authentication token manipulation error
passwd: password unchanged
[10]
$ grep -cF 'bob:$y$j9T$' /etc/shadow; passwd -l bob; grep -c '^bob:!$y' /etc/shadow; passwd -u bob; passwd -d bob; grep ^bob /etc/shadow
1
passwd: password changed.
1
passwd: password changed.
passwd: password changed.
bob::20809:0:99999:7:::
$ passwd -l bob; passwd -q -l bob; passwd -u bob
passwd: password changed.
passwd: unlocking the password would result in a passwordless account.
You should set a password with usermod -p to unlock the password of this account.
[3]
$ passwd nope
passwd: user 'nope' does not exist
[1]
$ passwd -S bob
<option-not-simulated -S>
[1]
$ passwd -l -u bob 2>&1 | head -n 1
Usage: passwd [options] [LOGIN]
$ printf 'x\\nx\\n' | passwd bob
New password: Retype new password: passwd: password updated successfully
$ passwd --help | head -n 1
Usage: passwd [options] [LOGIN]
`;
  expect(replay(transcript, FILES, "root")).toBe(transcript);
});

test("@differential adduser and deluser", () => {
  const transcript = `
$ adduser tux
info: Adding user \`tux' ...
info: Selecting UID/GID from range 1000 to 59999 ...
info: Adding new group \`tux' (1002) ...
info: Adding new user \`tux' (1002) with group \`tux (1002)' ...
info: Creating home directory \`/home/tux' ...
info: Copying files from \`/etc/skel' ...
New password: ⌨ secret1
Retype new password: ⌨ secret1
passwd: password updated successfully
Changing the user information for tux
Enter the new value, or press ENTER for the default
	Full Name []: ⌨ Tux Penguin
	Room Number []: ⌨ 
	Work Phone []: ⌨ 
	Home Phone []: ⌨ 
	Other []: ⌨ 
Is the information correct? [Y/n] ⌨ n
	Full Name [Tux Penguin]: ⌨ 
	Room Number []: ⌨ 1
	Work Phone []: ⌨ 
	Home Phone []: ⌨ 
	Other []: ⌨ 
Is the information correct? [Y/n] ⌨ y
$ getent passwd tux; ls -A /home/tux
tux:x:1002:1002:Tux Penguin,1,,,:/home/tux:/bin/bash
bin  link  .profile
$ groupadd users; adduser --disabled-password --comment "" gnu; id gnu
info: Adding user \`gnu' ...
info: Selecting UID/GID from range 1000 to 59999 ...
info: Adding new group \`gnu' (1003) ...
info: Adding new user \`gnu' (1003) with group \`gnu (1003)' ...
info: Creating home directory \`/home/gnu' ...
info: Copying files from \`/etc/skel' ...
info: Adding new user \`gnu' to supplemental / extra groups \`users' ...
info: Adding user \`gnu' to group \`users' ...
uid=1003(gnu) gid=1003(gnu) groups=1003(gnu),1101(users)
$ adduser gnu sudo; adduser gnu sudo; deluser gnu sudo; deluser gnu sudo
info: Adding user \`gnu' to group \`sudo' ...
info: The user \`gnu' is already a member of \`sudo'.
info: Removing user \`gnu' from group \`sudo' ...
fatal: The user \`gnu' is not a member of group \`sudo'.
[1]
$ adduser --ingroup staff --shell /bin/sh --home /srv/a --no-create-home --uid 1700 a
info: Adding user \`a' ...
info: Adding new user \`a' (1700) with group \`staff (1100)' ...
info: Not creating \`/srv/a'.
New password: ⌨ x
Retype new password: ⌨ y
Sorry, passwords do not match.
passwd: Authentication token manipulation error
passwd: password unchanged
Try again? [y/N] ⌨ y
New password: ⌨ x
Retype new password: ⌨ x
passwd: password updated successfully
Changing the user information for a
Enter the new value, or press ENTER for the default
	Full Name []: ⌨ A
	Room Number []: ⌨ 
	Work Phone []: ⌨ 
	Home Phone []: ⌨ 
	Other []: ⌨ 
Is the information correct? [Y/n] ⌨ 
info: Adding new user \`a' to supplemental / extra groups \`users' ...
info: Adding user \`a' to group \`users' ...
$ getent passwd a
a:x:1700:1100:A,,,,:/srv/a:/bin/sh
$ adduser
Enter a username to add: ⌨ Big
fatal: Please enter a username matching the regular expression
            configured via the NAME_REGEX configuration variable.  Use the \`--allow-bad-names'
            option to relax this check or reconfigure NAME_REGEX in configuration.
[1]
$ adduser alice; adduser staff; adduser --ingroup nope b; adduser --uid 1000 b; adduser a b c; adduser nope sudo; adduser bob nope
fatal: The user \`alice' already exists.
fatal: The group \`staff' already exists.
fatal: The group \`nope' does not exist.
fatal: The UID 1000 is already in use.
fatal: Only one or two names allowed.
fatal: The user \`nope' does not exist.
fatal: The group \`nope' does not exist.
[1]
$ adduser --system s
<option-not-simulated --system>
[1]
$ addgroup devs; addgroup --gid 1800 ops; addgroup ops; addgroup --gid 1800 x; addgroup X; addgroup; addgroup bob devs
info: Selecting GID from range 1000 to 59999 ...
info: Adding group \`devs' (GID 1004) ...
info: Adding group \`ops' (GID 1800) ...
fatal: The group \`ops' already exists.
fatal: The GID 1800 is already in use.
fatal: Please enter a groupname matching the regular expression
            configured via the NAME_REGEX configuration variable.  Use the \`--allow-bad-names'
            option to relax this check or reconfigure NAME_REGEX in configuration.
fatal: Only one or two names allowed.
info: Adding user \`bob' to group \`devs' ...
$ delgroup bob devs; delgroup devs; delgroup devs; delgroup bob; delgroup; deluser; deluser bob bob; deluser nope; deluser nope a; deluser bob nope
info: Removing user \`bob' from group \`devs' ...
info: Removing group \`devs' ...
fatal: The group \`devs' does not exist.
fatal: \`bob' still has \`bob' as their primary group!
fatal: Only one or two names allowed.
fatal: Only one or two names allowed.
fatal: You may not remove the user from their primary group.
fatal: The user \`nope' does not exist.
fatal: The user \`nope' does not exist.
fatal: The group \`nope' does not exist.
[1]
$ deluser --remove-home gnu; ls /home; deluser tux; deluser alice
info: Looking for files to backup/remove ...
info: Removing files ...
info: Removing crontab ...
info: Removing user \`gnu' ...
alice  bob  tux
info: Removing crontab ...
info: Removing user \`tux' ...
info: Removing crontab ...
info: Removing user \`alice' ...
userdel: user alice is currently used by process 1071
fatal: \`/sbin/userdel alice' returned error code 8. Exiting.
[1]
`;
  expect(replay(transcript, FILES, "root")).toBe(transcript);
});
