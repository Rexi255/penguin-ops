# Changelog

All player-visible changes are listed here, per version. Technical changes are in the git
history. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the
project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- The editor `nano`: open, change and save files in the terminal, with cut and paste, undo, search, line
  numbers and several files at once.
- Chapter 4 "Pipes and redirection" with ten tickets: `|`, `>`, `>>`, `2>`, `/dev/null` and `tee`, with an
  entry for `tee` in the handbook, and an incident about somebody who hammers the intranet.
- Chapter 3 "Search and find" with ten tickets: `grep`, `find`, `sort`, `uniq` and `cut`, each with its
  entry in the handbook, and an incident about a presentation that has disappeared.
- `grep` can do more: `-A`, `-B` and `-C` show the lines around a match, `-o` shows only the match, `-m`
  stops after some lines, `-f` reads patterns from a file, and `--include`, `--exclude` and
  `--exclude-dir` choose the files for `-r`.
- Curly braces write several words at once: `mkdir {docs,logs}`, `cp notes.txt{,.bak}`, `echo {1..5}`.
- Variables can do more: `${name:-default}` and its relatives, `${#name}` for the length, `${file%.txt}` and
  `${path##*/}` to cut off a part, `${text/old/new}` to replace, `${text:0:3}` and `${name^^}`.
- `$'…'` with escapes such as `\n` and `\t`.
- `ls -F` and `ls -p` mark folders with `/`, and `-F` also programs and links; `cp` and `mv` keep existing
  files with `-n` and replace only older ones with `-u`; `mkdir -m` sets the permissions of a new folder.
- `readonly` and `declare -r` protect a variable from changes.

### Fixed

- Many small differences from a real Linux, found by comparing about 1,100 commands with real ones:
  - Several here-documents in one command no longer add an empty line, and a script may end inside
    a here-document; Bash only warns about it.
  - `!` works alone, and a `for` loop with an invalid name no longer stops the whole script.
  - `grep -E` takes a `)` without its `(` as an ordinary character.
  - `mkdir -p` and `install` name the part of the path that is in the way.
  - `xargs` still runs the items before an unmatched quote.
  - `local` without a name lists the variables of a function like the real one.
  - Clearer errors, like the real ones, for `find -size`, `chown` and `shift`.

## [0.1.0] - 2026-12-23

### Added

- Users and groups: `useradd`, `usermod`, `passwd`, `adduser` and their like manage accounts, `su` turns
  you into somebody else, and `/etc/passwd` and `/etc/group` list who is there.
- `sudo` runs commands as root, once you are promoted to junior Linux admin.
- Shell scripts: `if`, `for`, `while`, `case`, functions, `$(…)`, `$((…))`, `2>&1` and here-documents
  work, and you can run your own scripts with `./script.sh`, `bash script.sh` or `source`.
- Commands can wait for you to type: `read` asks a question, `cat > note.txt` takes your lines until
  Ctrl+D, and `rm -i`, `cp -i` and `mv -i` ask before they touch a file. Ctrl+C stops them.
- Short names for commands with `alias`, and a new shell with `bash`, which `exit` leaves again.
- Links: `ln` and `ln -s` create them, and `ls`, `cp`, `rm`, `find`, `stat` and the other commands
  treat them like a real Linux. `/dev/null` swallows what you do not want to see.
- `ls` knows `-d`, `-h`, `-R`, `-t`, `-S`, `-r`, `-A` and `-i`, and `cp` knows `-a` and `-p`.
- More than 100 new commands in the terminal, for example `find`, `sort`, `sed`, `awk`, `chmod`,
  `ps`, `kill`, `df`, `systemctl`, `journalctl`, `ip` and `ping`. `help` lists them all, and
  `help NAME` explains each one.
- Mails and achievements carry the time of your working day, the same as the clock in the top bar.
- "Start again" next to "Back to the inbox" starts the open ticket again when a file is gone: the
  files and the terminal go back to your last completed step, and everything you reached stays.
- The installed game contains the license texts of the open source packages it is built with,
  in `resources/licenses/third-party-notices.txt`.
- A browser version of the game: it runs in any current browser without installing anything,
  with its saves in the browser or, on claude.ai, in your account.
- The chapter map: the "Chapter map" button in the inbox shows Gnomefield's building, one floor per
  chapter, with a light in every window of a solved ticket, the locked chapters still ahead and
  "You are here" on your floor. Choose a floor to jump to its next ticket.
- The playground: Kai's practice workstation, a row in the inbox, open from the start in Sandbox
  mode and after the first chapter in Story mode. Files to try every command of chapters 0 to 2
  wait in `~/practice/`. Nothing there counts or is saved, and every visit starts fresh.
- Chapter 0 "First day" has all its eight tickets now: Kai shows you around the screen and the
  terminal (`pwd`, `ls`, `cd`), you find your forms with `cd ..` and `cd`, look into `/etc` and
  `/var/log` with absolute paths, and let Tab complete Kai's very long folder names. Jana wants
  everything on record (`history` and the arrow keys), Kai shows you the game's own commands
  `help` and `hint`, Herbert Zwerg looks for "the company folder", and at the end of the day you
  find the checklist that Kai lost somewhere below `/tmp/kai`. Mails from Herbert, Jana and Kai
  come with the day.
- Chapter 1 "What others left behind" has nine tickets: on your second day you read files with
  `cat`, page through Bernd's long notes with `less`, check the backup log with `head` and
  `tail`, count the inventory with `wc`, find Bernd's hidden folder with `ls -a` and the owner of
  a folder with `ls -l`, count Herbert's newsletter readers and finally put Bernd's hidden
  handover back together. Herbert thanks you by mail.
- Chapter 2 "Tidying up" has eight tickets: Jana's day of tidying up, with `rmdir` for empty
  folders, `mv` and `cp` with the patterns `*`, `?` and `[1-3]`, Kai's folder finally renamed,
  Herbert's desktop folder and the full disk. Completing it promotes you to trainee.
- The handbook explains every command of chapters 0 to 2, now also `history`, `help`, `hint`,
  `less`, `head`, `tail`, `wc` and `rmdir`, and shows patterns such as `*.log` with `cp`, `mv`
  and `rm`.
- Twelve achievements to unlock in the Dossier, from "First ticket closed" to "Clean desk", and
  eight extra goals in the tickets of chapters 0 to 2.
- A new game starts as an intern; the promotion to trainee comes after chapter 2 "Tidying up",
  with Herbert Zwerg's congratulations.
- Your workstation is now called `it-pc03`, in the domain `gnomefield.internal`. Your
  colleagues Kai, Jana and Herbert and your predecessor Bernd have accounts on it, so you cannot
  take their user names.
- The penguin comes by for a few seconds when you ask for a hint and tells you which hint it is.
- The monitor around the terminal is brushed metal, with a sheen of light on its top edge.
- The top bar shows the clock of your workstation: every chapter is a working day from 08:30 to
  17:30, and every solved ticket moves the clock on. The top bar and the footer warm from
  morning to evening.
- A promotion fills the whole window: Herbert Zwerg congratulates you while the badge printer
  prints your new employee badge with your new rank. "Reduce motion" shows the badge at once.
- New command `less`: it shows files page by page on the whole terminal. Space and `b` turn the
  pages, `/` searches, `:n` goes to the next file and `q` quits.
- New command `wc`: it counts the lines, words and bytes of files, `wc -l` only the lines.
- New command `rmdir`: it deletes empty directories, with `-p` also the empty directories above
  them.
- The save slots are Gnomefield employee badges, with the penguin as your photo, your rank on
  label tape and the company's logo.
- Kai Brenner, Jana Petersen and Herbert Zwerg have their own portraits: on the tickets and mails
  they send, and Herbert on every promotion.
- The dossier is a sheet of paper in a file folder with a tab.
- The open ticket lies as a sheet of paper on a clipboard; a solved ticket is stamped in stamp
  ink, and its steps are printed on the paper.
- The terminal sits inside a monitor bezel with rounded corners and keeps as many columns as
  before.
- Buttons and the keys in the hints at the bottom look like key caps and sink a little when you
  click them.
- The penguin in the logo on the start screen blinks now and then. It stays still with "Reduce
  motion".
- The top bar shows the floor of Gnomefield's building that belongs to your chapter, with one
  window per ticket. Solving a ticket switches on its window's light; solved tickets stay lit.
- Your XP in the top bar count up to the new value when you earn some, and notifications of new
  mail and achievements slide softly into place instead of printing out. "Reduce motion" shows
  both at once.
- A solved ticket is stamped "SOLVED" ("GELÖST"): in the inbox, and in the ticket itself, where
  the stamp lands with a short thump when you solve it. "Reduce motion" shows the stamp at once.
- "Continue" ("Weiterspielen") on the start screen plays the game you played last, straight
  away. It is the first entry of the menu, a light paper button, and has the keyboard focus, so
  Enter takes you back to work; Play still opens the save slots. Without a save the menu is as
  before.
- The start screen shows the IT office of Gnomefield GmbH at night: the server rack with its
  blinking LEDs, garden gnomes on the shelf, the coffee machine with its IP address, the printer
  and the penguin at its desk. The menu stands on the left under the logo and the line "IT
  department, Gnomefield GmbH". The LEDs and the penguin's blink stop with "Reduce motion", every
  colour scheme recolours the picture, and in a narrow window the menu stands alone.
- A Linux career with six ranks: Intern, Trainee, Junior Linux Admin, Linux Admin, Senior Linux
  Admin and Lead Linux Engineer (Praktikant, Azubi, Junior Linux-Admin, Linux-Admin, Senior
  Linux-Admin, Lead Linux Engineer). Promotions are rare, so each one counts.
- The game opens on a start screen with the PenguinOps logo, a main menu and the version. The
  menu has Play, Settings and Quit; Play has the keyboard focus, so Enter works at once. The game
  is in German when the system's language is German and in English otherwise, until you choose a
  language in the settings.
- Settings, in the main menu and in the pause menu, let you choose the language (your system's
  language, English or Deutsch) and switch fullscreen on and off. Every change applies at once
  and is remembered for the next start. Changing the language during a game asks first: your
  tickets then start again in the new language from their last checkpoint, and your progress is
  kept.
- The game starts in fullscreen, or in a window if you switched fullscreen off. F11 switches
  fullscreen on and off on every screen, and the settings remember it.
- The settings have a font size slider from 80 % to 200 %, which makes the whole interface
  larger or smaller, the terminal included, and a "Reduce motion" choice: like your system, on or
  off.
- Four colour schemes in the settings: the default one, Retro CRT (green phosphor on dark glass),
  Solarized (dark) and High contrast. A scheme applies at once to every screen and is remembered.
- Two optional effects for the terminal in the settings: a soft glow around its text and
  scanlines like an old monitor. Both are off by default, and "Reduce motion" turns them off.
- The settings fill the whole window like the game itself: a list of categories (General,
  Display, Sound) on the left, the settings of the chosen category next to it, and a footer with
  Back, which is always on screen, also at a large font size. Esc still goes back. In the game,
  the settings cover the whole window as well.
- Sounds: a quiet click for buttons, choices and sliders in the menus and dialogs, a soft
  notification when a ticket shows a new hint, tip or finished step, a rising figure for a
  reached extra goal and a small fanfare when you solve a ticket. Typing stays silent.
- The settings have a Sound group with sliders for the master volume, the music and the sound
  effects. A slider clicks at its new volume while you move it. There is no music yet; its volume
  is kept for when it arrives.
- Play opens the save slot screen with three save slots. An empty slot starts a new game; a slot
  with a game shows your name, the mode, how many tickets you have solved, how long you have
  played and when you last played, and continues the game. Back or Esc returns to the start
  screen.
- The game saves itself: when a game starts, after every solved ticket, finished step, hint and
  ticket you open, when you go back to the main menu and when you close the window. A ticket with
  several steps continues after the last finished step; the terminal starts empty. If saving
  fails, the footer says so. A damaged save, or one from a newer version of PenguinOps, is
  shown as such and left alone.
- The button with three dots next to a slot opens its menu. Export saves the slot's game as a
  file wherever you choose, for a backup or another PC; Import loads such a file into the slot,
  after asking if it would replace a game. Delete removes the game after you confirm it.
- The game screen shows the workplace: a top bar, the side panel, the terminal and a footer
  with key hints. The side panel has the tabs Tickets, Mail, Handbook and Dossier: click
  one, or press Shift+Tab in the terminal twice and switch with the arrow keys. The footer shows
  keys such as "F1 Hint", "Tab Complete" and "Esc Menu".
- The Tickets tab shows the ticket you are working on: its title, its text and, for a ticket
  with several steps, one tape segment per step with "Step 1 of 2". When you finish a step or
  make a typical mistake, a message or a tip appears under the ticket in "Updates". A solved
  ticket says "Solved". The top bar always shows the ticket's title and its step or state.
- Stuck? Press F1 or click "F1 Hint" for a hint. Each press shows one more, up to three: a tip, a
  concrete tip and the solution. Hints are free, you keep typing in the terminal, and the Tickets
  tab comes to the front to show them.
- Colleagues send you mail: a welcome on your first day and a thank-you after the printer
  works again. The Mail tab lists your mails, newest first, with the sender, the time and the
  subject; unread ones say so, and the tab shows how many there are. Click a mail to read it.
  Your mails and what you have read are saved with your game. Mail belongs to Career mode:
  in Sandbox mode no mail arrives, and the Mail tab says so.
- A new mail pops up as a small note in the top right corner of the terminal, with a soft
  notification sound, while you keep typing. Click it to read the mail, or close it; it goes away
  by itself after a few seconds, but waits while your mouse or keyboard focus is on it.
- The Handbook tab explains every command you have learned: what it does, its options and
  examples. A command appears there as soon as you open a ticket that teaches it. Search it by
  name or description; press F2, click "F2 Handbook" or choose Handbook in the pause menu to jump
  straight to the search.
- Your rank and XP are shown at the top right of the game: you start as an intern, and finishing
  every ticket of a chapter can promote you. Next to the rank, one strip per ticket shows how far
  you are in the chapter, then your XP: every solved ticket gives its XP and every extra goal its
  bonus, and asking for hints never costs any. A save slot shows the game's rank too.
- Achievements: solving your first ticket, finishing a chapter, reaching extra goals, collecting
  XP or trying a command can unlock one. It prints out as a yellow note over the terminal; click it
  to open the new Dossier tab, which shows your rank, your XP, your solved tickets and every
  achievement, with when you unlocked it or "Not yet".
- Finishing a chapter can earn you a promotion: in Career mode the Head of IT congratulates you on
  a card with your new rank, and "Back to work" (or Esc) returns you to the terminal. In Sandbox
  mode a note tells you your new rank.
- At a large font size in a small window the game uses a compact layout: the terminal takes the
  whole width, and F3 (or the "F3 Side panel" key hint) shows the side panel in its place; F1,
  F2 and the toasts open it too. The key hints in the footer wrap into a second row, and toasts
  scroll instead of covering the footer.
- Screen readers announce a hint once: a hint of the `hint` command is read by the terminal, a
  hint of F1 by the Tickets tab.
- Type `help` in the terminal for an overview of the game commands, the keys and every command
  you can use, and `help ls` (or any other command) for what a command does. `hint` shows the
  ticket's next hint right in the terminal and in the Tickets tab; it counts together with F1.
- A solved ticket explains what you learned: a short explanation, useful variants of the command
  and a command to try.
- Some tickets have optional extra goals for bonus XP. The Tickets tab lists them under the
  ticket's text with their XP and whether you have reached them; reaching one, also after
  solving, adds "Extra goal reached" to the ticket's updates.
- The Tickets tab has an inbox: "Back to the inbox" lists the tickets of every open chapter with
  their state (New, In progress, Solved) and how many of each chapter you have solved. Click a
  ticket to work on it; a ticket you left goes on where you left it, terminal included. In Career
  mode the next chapter opens once every ticket of the chapter is solved; in Sandbox mode every
  chapter is open. A solved ticket offers the next one and says when it opened a new chapter.
  The top bar now also shows the chapter.
- The terminal works like bash on Debian: type commands after the prompt `you@it-pc03:~$` and
  see their output. The first ticket's files are there. Up and Down bring back earlier
  commands, Tab completes commands and file names (twice lists the choices), Ctrl+C cancels
  the line, Ctrl+L clears the screen, Ctrl+A and Ctrl+E jump to the start and the end, and
  Shift+PageUp and Shift+PageDown scroll back. An open quote continues on the next line. When
  you use something the game does not simulate yet, a note in the terminal says what it was (the
  option, the variable or the shell feature, such as brace expansion `{a,b}`). Ctrl+V
  pastes, and Ctrl+C copies selected text. The prompt and the block cursor have the colours of Debian's
  terminal.
- A new game starts on the "New game" screen: type your name, and your Linux user name is
  filled in from it ("Jörg Müller" becomes `joerg-mueller`); you can change it. If a name
  cannot be used, the screen says why. Choose the mode on one of two cards, Career or Sandbox;
  the chosen card is framed in orange. The save slot then shows your name and the mode.
- Esc in the game, or a click on the "Esc Menu" hint, opens the pause menu: Continue (or Esc
  again) returns to the game, Settings opens the settings, Main menu returns to the start screen.
- The game ships its own fonts and works the same on Windows and Linux: Inter for the
  interface, JetBrains Mono for the terminal and Barlow Condensed for label tape. The start
  screen uses them; their licenses are in the installed app's `resources/licenses/fonts` folder.
- Windows installer wizard (choice of folder, desktop and Start menu shortcuts, uninstaller
  that keeps save games) and a Linux AppImage.
- PenguinOps logo and app icon: the installer, the app, its shortcuts and the AppImage show
  the penguin with the shell prompt instead of the default Electron icon. Its black and white
  match the game's terminal background and text colour. At 16 to 24 px the
  icon is a simpler drawing with a larger eye and beak, so it stays readable in the title bar.

### Fixed

- The "Try it" commands of seven tickets failed once the ticket was solved; now every one works.
- Tips in 17 tickets are better: they say so when you do a step too early, when a folder's name is
  right but its place is not, and how to go on when a file was renamed or deleted by mistake. In
  "Herbert's desktop" the game no longer says that the catalogue is gone when `mv` renamed it.
- After a message in `less` such as "Pattern not found", a key such as `q` works at once, as in the
  real `less`, instead of only closing the message.
- `grep` refuses a range that starts or ends at a character class, such as `[[:alpha:]-z]`, with
  "Invalid range end", as the real grep does; `[[:alpha:]-]` still matches a hyphen.
- `ls` and patterns such as `*` sort `ß` like `ss`, as Linux does in English, instead of after
  `t`.
- The browser version saves your game when you close its tab, switch to another tab or minimise
  the browser, so the play time and the last moments are no longer lost.
- The browser version imports every save file the desktop app can import; before, a save with
  many umlauts could be refused as too large.
- The backup copy of a save is written to the disk at once, like the save itself, so a power
  cut right after saving cannot leave an empty backup.
- A `grep` or `less` search with a pattern of exactly the size the game allows now stops with the
  notice that the pattern is too complex, instead of an error of the game.
- `mkdir {a,b}`, `cp notes.txt{,.bak}` and other words with brace expansion now stop with a notice
  that PenguinOps does not simulate it yet, instead of creating a file or folder with braces in its
  name.
- If a screen of the game fails, an error screen now says so, saves your game and leads back to
  the main menu, instead of leaving an empty window.
- An input that the game itself fails to run now says so in the terminal instead of doing
  nothing, and stays in the history. Words, variables and the output of a command longer than a
  million characters stop the input with a notice instead of freezing the game.
- `grep` and searches in `less` no longer freeze the game on patterns with nested repetitions
  such as `([a-z]+ ?)+:`; they answer at once, like the real grep. A pattern far too complex for
  the game stops with a notice instead.
- A command that stops with a notice of the game, such as `less` with an option the game does
  not simulate yet, no longer counts as used and unlocks no achievement.
- After you remove the directory you are standing in, `cd ..` takes you to its parent directory
  as on Linux, and `ls ..` or `cat ../file` work too. Before, the terminal said "No such file or
  directory" and only `cd` or an absolute path helped.
- A real Linux command that the game does not simulate yet, such as `nano`,
  no longer claims "command not found". The terminal now says that PenguinOps does not simulate
  the command yet, as it already does for options.
- When a save slot's file is broken and its backup cannot be put back in its place, the slot is
  shown as damaged until the next start instead of being played. Before, the next save could
  write the broken file over the good backup.
