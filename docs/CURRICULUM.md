# Curriculum

What the game teaches, in which order. Reasons: [ADR 0024](decisions/0024-curriculum-and-editor.md).

## Principles

1. **Read before change:** players look around and read files before they create, move or
   delete anything.
2. **One host before many:** everything up to chapter 8 happens on one computer; chapters 9 and
   10 introduce the network and other servers.
3. **Every chapter builds on the previous one** and reuses earlier commands in review tickets.
4. The simulated system is **Debian 13**; output and errors follow it (ADR 0004).
5. `man` pages are English like in real Linux; German explanations go into the in-game
   handbook.

Each chapter has about 5–8 main tickets, an incident at the end, review tickets and a few
optional side tickets (ADR 0017). Chapters 6–13 are the core of system integration work.

## Chapters

| # | Chapter (story hook) | Commands and concepts | Example incident |
|---|---|---|---|
| 0 | First day (onboarding) | `pwd`, `ls`, `cd`; absolute and relative paths, `~ . ..`; tab completion, history, `help`, `hint` | Find the trainer's checklist |
| 1 | What others left behind | `cat`, `less`, `head`, `tail`, `wc`; `ls -a`, `ls -l`, hidden files | Reconstruct the predecessor's handover |
| 2 | Tidying up | `mkdir`, `touch`, `cp`, `mv`, `rm`, `rmdir`; globs `*`, `?`, `[ ]` | "Disk full!" |
| 3 | Search and find | `grep` (`-i -r -n -v -c`), `find`, `sort`, `uniq`, `cut` | Who "accidentally" moved the company presentation? |
| 4 | Pipes and redirection | `\|`, `>`, `>>`, `2>`, `/dev/null`, `tee` | Log analysis after an outage: which IP hammers the server? |
| 5 | Editing files | `nano`, `echo`; editing config files | A typo in a config takes down the intranet |
| 6 | Users, groups, permissions | `id`, `groups`, `chmod` (rwx and octal), `chown`, `sudo`, `useradd`, `usermod`, `passwd`, `/etc/passwd` | The new colleague can suddenly read the salary list |
| 7 | Processes and resources | `ps`, `top`, `kill`, `df`, `du`, `free`, `uptime`, `uname` | Something eats the CPU (the coffee machine?) |
| 8 | Services and logs | `systemctl`, `journalctl`, `/var/log`, `cron`, `crontab` | The web server is dead after an update |
| 9 | Network basics | `ip`, `ping`, `ss`, `/etc/hosts`, `dig`, `host`, `curl` | "The internet is broken" (it's DNS) |
| 10 | Remote access (more servers join) | `ssh`, `scp`, `ssh-keygen`, `authorized_keys`, `~/.ssh/config`, `rsync` | A server nobody can log in to anymore |
| 11 | Software and updates | `apt` (`update`, `upgrade`, `install`, `remove`, `search`), `dpkg -l` | An update that brings half the company to a halt |
| 12 | Archives and backup | `tar`, `gzip`, `zip`, backups with `rsync`, restore | Data recovery after an `rm -rf` |
| 13 | Bash scripts | shebang, variables, `$1`, `if` and `test`, `for` and `while`, exit codes, functions, automation with `cron` | The predecessor hid his work in scripts |
| 14 | Putting it together | everything combined across several servers | Open (chapter 14 is no longer a finale, ADR 0132) |

The game aims at about 50 chapters for version 1.0; the chapters after chapter 13 are planned
later, and the mystery about the predecessor is solved only then (ADR 0132).

## MVP (version 0.1): chapters 0–2

About 25–30 tickets. Commands needed by the engine: everything from the prototype (`pwd`, `ls`,
`cd`, `cat`, `mkdir`, `touch`, `cp`, `mv`, `rm`, `echo`, `head`, `tail`, `grep`, `history`,
`whoami`, `clear`, plus the game commands `help` and `hint`), and new for chapters 1–2: `less`
(full-screen program), `wc`, `rmdir`, `ls -l` details and glob brackets `[ ]`.

The prototype's five levels map to the MVP as follows (they are ported in M2.6 as test
content and rewritten as real tickets in M4):

| Prototype level | Level ID | Chapter |
|---|---|---|
| 1 First working day (`pwd`, `ls`, `cd`) | `first-steps` | 0 (`first-day`) |
| 2 The printer on the 2nd floor (`cat`) | `printer-floor2` | 1 (`left-behind`) |
| 3 New project folders (`mkdir`, `touch`) | `project-folders` | 2 (`tidying-up`) |
| 4 Backup before the switch update (`cp`, `mv`) | `switch-backup` | 2 (`tidying-up`) |
| 5 Disk full (`rm`) | `disk-full` | 2 (`tidying-up`, incident) |

### Chapter 0 "First day": ticket plan

Agreed with the owner in M4.3b ([ADR 0157](decisions/0157-the-ticket-plan-of-chapter-0-and-a-text-based-ui-tour.md));
the levels were written in M4.3c; ticket 6 checks `help` and `hint` with the rule `game_output`
([ADR 0161](decisions/0161-a-rule-on-the-game-commands-texts.md)). One working day, Monday 08:30 to 17:30.

| # | Level ID | Kind | Sender | Content |
|---|---|---|---|---|
| 1 | `first-steps` | main | Kai | Welcome and the tour of the screen (as text); `pwd` and `ls` in the home directory |
| 2 | `welcome-folder` | main | Kai | `cd welcome`, `cd ..` back; `cd` alone and `~` lead home |
| 3 | `absolute-paths` | main | Kai | Where are the logs? Absolute paths, `ls /etc`, `cd /var/log` |
| 4 | `long-names` | main | Kai | Kai's long folder names; tab completion instead of typing |
| 5 | `what-did-i-do` | main | Jana | Jana wants everything on record: `history` and the arrow keys |
| 6 | `ask-for-help` | side | Kai | The game commands `help` and `hint` |
| 7 | `herbert-folder` | review | Herbert | Herbert looks for "the company folder": `..`, `.`, relative and absolute paths |
| 8 | `lost-checklist` | incident | Kai | Kai mislaid the checklist of your first day below `/tmp/kai/` (`stuff`, `stuff-old`, `misc`, ...); find it with `ls` and `cd` alone. It is read the next day with `cat` |

Mails: Herbert's welcome when ticket 1 opens, Jana's rules of the IT department when ticket 5
opens, Kai's thanks after the incident ("tomorrow I'll show you how to read files").

### Chapter 1 "What others left behind": ticket plan

Written in M4.4 without a workshop, for the owner's review
([ADR 0162](decisions/0162-the-ticket-plan-of-chapter-1.md)). The second working day, Tuesday.

| # | Level ID | Kind | Sender | Content |
|---|---|---|---|---|
| 1 | `badge-office` | main | Kai | `cat` on yesterday's checklist: the badge office is in room `0.12` |
| 2 | `printer-floor2` | main | (office) | `cat` on Bernd's handover and the printer's file: its IP address |
| 3 | `bernds-notes` | main | Jana | `less` on Bernd's long notes, which name the folder of the switch configs that work |
| 4 | `backup-log` | main | Jana | `head` and `tail` on the backup log: the backup to `nas02` failed |
| 5 | `inventory-count` | main | Jana | `wc -l` counts the lines of the inventory |
| 6 | `hidden-files` | main | Kai | `ls -a` finds Bernd's hidden folder `.scripts` |
| 7 | `whose-folder` | side | Kai | `ls -l` shows which scanner folder belongs to `jana` |
| 8 | `newsletter-subscribers` | review | Herbert | `wc -l` and `tail` on the newsletter's subscribers |
| 9 | `handover` | incident | Kai | Bernd's handover in three parts: `ls -a` and `cat`, `tail`, `head` |

Mails: the office's thanks after the printer ticket, Herbert's thanks after the incident.

### Chapter 2 "Tidying up": ticket plan

Written in M4.5 without a workshop, for the owner's review
([ADR 0163](decisions/0163-the-ticket-plan-of-chapter-2.md)). The third working day, Wednesday;
completing it promotes the intern to trainee.

| # | Level ID | Kind | Sender | Content |
|---|---|---|---|---|
| 1 | `project-folders` | main | (marketing) | `mkdir` and `touch` |
| 2 | `empty-folders` | main | Jana | `rmdir`, `rmdir -p` |
| 3 | `switch-backup` | main | Jana | `cp` and `mv` |
| 4 | `sort-scans` | main | Jana | `mv` with `*` |
| 5 | `quarter-reports` | main | Jana | `cp` with `?` and `[1-3]` |
| 6 | `rename-files` | side | Kai | `mv` renames, `rm -r` |
| 7 | `herbert-desktop` | review | Herbert | `mkdir`, `mv`, `rm` and globs |
| 8 | `disk-full` | incident | – | `rm` with a glob |

### Chapter 3 "Search and find": ticket plan

Written in M7.1 without a workshop, for the owner's review
([ADR 0193](decisions/0193-the-ticket-plan-of-chapter-3.md)). The fourth working day, Thursday.
Pipes come in chapter 4, so every ticket needs one command at a time.

| # | Level ID | Kind | Sender | Content |
|---|---|---|---|---|
| 1 | `room-list` | main | Kai | `grep` |
| 2 | `scanner-errors` | main | Jana | `grep -i`, `-c`, `-n` |
| 3 | `coffee-monitoring` | main | Kai | `grep -r` |
| 4 | `label-printer` | main | Kai | `find -name`, `-type` |
| 5 | `best-sellers` | main | Herbert | `sort -n`, `-r`, `-k` |
| 6 | `server-room-door` | main | Jana | `uniq -c`, `-u` |
| 7 | `device-labels` | main | Jana | `cut -d`, `-f` |
| 8 | `bernds-comments` | side | Kai | `grep -v` |
| 9 | `gnome-of-the-year` | review | Herbert | `grep -c`, `find` |
| 10 | `lost-presentation` | incident | Jana | `find`, `grep`, `mv` |

Mails: Kai's "Today we search" when ticket 1 opens, Herbert's confession after the incident.

### Chapter 4 "Pipes and redirection": ticket plan

Written in M7.2 without a workshop, for the owner's review
([ADR 0194](decisions/0194-the-ticket-plan-of-chapter-4.md)). The fifth working day, Friday.

| # | Level ID | Kind | Sender | Content |
|---|---|---|---|---|
| 1 | `server-room-week` | main | Jana | `\|` with `sort` and `uniq -c` |
| 2 | `printer-again` | main | Kai | `grep` and `tail` in a pipe, and their order |
| 3 | `chart-poster` | main | Herbert | `>` |
| 4 | `weekly-report` | main | Jana | `>>` |
| 5 | `cable-plan` | main | Kai | `2>`, `/dev/null` |
| 6 | `server-room-list` | main | Jana | `tee`, `tee -a` |
| 7 | `weekly-orders` | main | Herbert | `cut`, `sort` and `uniq -c` in one pipe |
| 8 | `kais-files` | side | Kai | `find` and `wc -l` in a pipe |
| 9 | `one-newsletter-list` | review | Herbert | `sort`, `uniq` and `>` |
| 10 | `intranet-down` | incident | Kai | log analysis: `cut`, `sort`, `uniq -c`, `grep`, `>` |

Mails: Kai's "Today we lay pipes" when ticket 1 opens, Herbert's explanation after the incident.

## Later (ideas, not planned)

Firewall (`ufw`, `nftables`), web server configuration (nginx), Docker basics, disks (`lsblk`,
`mount`, `fstab`), `sed` and `awk`, `git`, a `vim` side chapter, a Rocky Linux side chapter,
the small simulated internet.
