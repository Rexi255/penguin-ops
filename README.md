<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/svg/logo-horizontal-dark.svg">
    <img src="assets/brand/svg/logo-horizontal-light.svg" alt="PenguinOps" width="420">
  </picture>
</h1>

A relaxed learning game for Linux commands. You start as an intern in the IT department of
Gnomefield GmbH and solve support tickets in a simulated terminal: find a lost file, read the
logs, clean up a full disk, and slowly uncover what your predecessor left behind. No time
pressure, no game over, only hints. In English and German.

> **Status: v0.1 is on its way.** Chapters 0–2 are built and are being play-tested before the
> first release. Until then there is no download yet. See [docs/ROADMAP.md](docs/ROADMAP.md).

![The start screen: the PenguinOps logo and the menu next to a penguin at a desk in a small server room at night](docs/screenshots/start-screen.png)

## What you get in v0.1

- **Three chapters, 25 tickets:** your first day (`pwd`, `ls`, `cd`, paths, Tab completion,
  history), what others left behind (`cat`, `less`, `head`, `tail`, `wc`, hidden files) and
  tidying up (creating, copying, moving and deleting files and folders).
- **A simulated Debian system** that feels real: pipes, redirection, wildcards, tab completion
  and command history. Nothing you type touches your own computer.
- **Hints instead of failure:** every ticket has hints that cost nothing, and the handbook
  explains every command you have met.
- **A career:** extra goals, achievements and promotions from intern upwards, mail from your
  colleagues and a chapter map of the Gnomefield building.
- **Two game modes:** _Career_ tells the story chapter by chapter; _Sandbox_ opens every ticket
  from the start. A playground lets you try every command without a ticket.
- **Made to be comfortable:** three save slots with automatic saving, four colour schemes
  (including high contrast), adjustable font size, "reduce motion", and play with the keyboard
  alone.

![The game screen: a ticket from Kai with an open hint on the left, the terminal on the right](docs/screenshots/game-screen.png)

## Install

PenguinOps runs on 64-bit Windows 10 and 11 and on 64-bit Linux. It needs no internet
connection. The downloads will be on the [Releases](https://github.com/Rexi255/penguin-ops/releases)
page with the first version.

### Windows

1. Download `PenguinOps-Setup-<version>.exe`.
2. Run it. The installer asks whether to install for you alone (no administrator rights needed)
   or for everyone on the computer, and where to install.
3. Start PenguinOps from the desktop shortcut or the Start menu.

**Windows SmartScreen:** the installer is not code-signed yet, because a certificate costs money
every year. Windows may therefore show "Windows protected your PC". Choose **More info**, check
that the app is `PenguinOps-Setup-<version>.exe`, and choose **Run anyway**. Only do this for a
file you downloaded from this repository's Releases page.

To uninstall, use "Apps" in the Windows settings. Your saves stay on the computer (see below).

### Linux

1. Download `PenguinOps-<version>.AppImage`.
2. Make it executable and start it:

   ```bash
   chmod +x PenguinOps-*.AppImage
   ./PenguinOps-*.AppImage
   ```

If it does not start, your system may lack FUSE 2, which AppImages need; on Debian and Ubuntu
install the package `libfuse2` (on Ubuntu 24.04 and later `libfuse2t64`).

**Ubuntu 24.04 and later:** Ubuntu blocks a kernel feature (unprivileged user namespaces) that
the game's sandbox needs, so the game stops at start with a message about the sandbox. Allow
the feature for PenguinOps alone with an AppArmor profile. You need administrator rights, and
only once:

1. Keep the AppImage somewhere in your home folder and do not rename it.
2. Create the profile:

   ```bash
   sudo tee /etc/apparmor.d/penguin-ops > /dev/null <<'EOF'
   abi <abi/4.0>,
   include <tunables/global>

   profile penguin-ops @{HOME}/{,**/}PenguinOps-*.AppImage flags=(unconfined) {
     userns,
   }
   EOF
   ```

3. Load it, then start the game as above:

   ```bash
   sudo apparmor_parser -r /etc/apparmor.d/penguin-ops
   ```

The profile also covers later versions. To remove it:

```bash
sudo apparmor_parser -R /etc/apparmor.d/penguin-ops
sudo rm /etc/apparmor.d/penguin-ops
```

Please do not start the game with `--no-sandbox` and do not switch Ubuntu's restriction off for
the whole system: both remove more protection than the game needs.

## Playing

Start a new game in a free slot, choose your name, your Linux user name and a game mode. The
ticket is on the left, the terminal on the right: read the ticket, type commands, and the
ticket checks itself when the job is done.

| Key | What it does |
|---|---|
| F1 | Shows the next hint for the current ticket |
| F2 | Opens the handbook |
| F3 | Switches between ticket and terminal when the window is small |
| F11 | Switches fullscreen on and off |
| Esc | Opens the menu |
| Tab | Completes commands, files and folders, as in bash |
| Up / Down | Brings back earlier commands |
| Ctrl+C / Ctrl+L | Cancels the line / clears the screen |

In the terminal, `help` lists the commands you can use and `hint` gives a hint, like F1.

![The chapter map: three floors of the Gnomefield building, one per chapter, with a light in every window of a solved ticket](docs/screenshots/chapter-map.png)

### Saves

The game saves automatically. The saves and the settings are in your user folder:

- Windows: `%APPDATA%\PenguinOps`
- Linux: `~/.config/PenguinOps`

Every slot can be exported to a file and imported again from the save slot menu, for example to
move a game to another computer.

## Feedback

Found a bug, a confusing ticket or a typo? Please open an
[issue](https://github.com/Rexi255/penguin-ops/issues) and say which ticket and which language.

## Development

See [CONTRIBUTING.md](CONTRIBUTING.md). The project is built with
[Claude Code](https://claude.com/claude-code); [CLAUDE.md](CLAUDE.md) contains the project rules.

## License

[MIT](LICENSE). Third-party content: [THIRD-PARTY-LICENSES.md](THIRD-PARTY-LICENSES.md).
"Linux" is a registered trademark of Linus Torvalds; PenguinOps is not affiliated with it.
