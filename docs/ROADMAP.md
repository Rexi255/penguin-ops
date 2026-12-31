# Roadmap

Milestones lead to version 0.1 (MVP: chapters 0–2 with the complete game frame, see
[ADR 0022](decisions/0022-mvp-scope.md)). Milestones have acceptance criteria instead of dates.
Each checkbox is one small work package (one or a few commits on `main`, ADR 0027). If a
package turns out too big, split it here first.

Rules: tick a box in the same commit that completes it. New ideas go to
[Ideas](#ideas-not-planned), not into a milestone, unless the owner agrees.

## M0 Foundation

- [x] M0.1 Repo settings (owner, guided by Claude): enable GitHub email privacy ("Keep my email
      addresses private", "Block command line pushes that expose my email"); make the
      repository public.
- [x] M0.2 Monorepo skeleton: root `package.json` with npm workspaces; `packages/engine`,
      `packages/content`, `packages/gameplay`, `apps/ui`, `apps/desktop`; strict TypeScript
      configs (engine and gameplay without DOM and Node types); Node LTS pinned.
- [x] M0.3 Formatting and linting: Prettier; ESLint with strict type-checked rules,
      `switch-exhaustiveness-check`, package boundary rules (TypeScript alone does not enforce
      the dependency direction for package-name imports, ADR 0026), no focused or skipped
      tests.
- [x] M0.4 Test setup: Vitest with coverage (engine threshold 90 %) and a first test (the seeded
      random generator); lint rule tests moved to Vitest (ADR 0030). Playwright moved to M0.7.
- [x] M0.5 License check: a tool that enforces `license-policy.json` for all npm dependencies
      (SPDX expressions, dev/runtime scope), as an npm script.
- [x] M0.6 `npm run check` (format, lint, types, tests, licenses); update the Commands section in
      `CLAUDE.md` and `CONTRIBUTING.md`.
- [x] M0.7 Electron window: electron-vite, React placeholder screen "PenguinOps", security
      baseline (ADR 0014), typed preload stub; `npm run dev` works on Windows; Playwright
      configuration with a first test against the window (ADR 0030).
- [x] M0.8 Packaging: electron-builder with NSIS installer wizard (install folder, shortcuts,
      uninstaller) and AppImage; `npm run package`.
- [x] M0.9 CI on every push to `main` and on outside pull requests: Linux job (all checks),
      Windows job (unit and content tests, installer build), documentation duty check, pull
      request template for outside contributors, Dependabot configuration.
- [x] ~~M0.10 Branch protection on `main` (owner, guided by Claude): block force pushes and
      deletion (ADR 0027).~~ Dropped: `main` stays unprotected (ADR 0037).
- [x] M0.11 `/adr` skill: new decision record from `docs/decisions/template.md` with the next
      number and supersede handling.

**Done when:** `npm run check` is green locally on Windows and in CI; `npm run dev` opens the
placeholder window; CI builds the installer.

## M1 Engine core

- [x] M1.1 Core types: world, host, file system node, user, group, session; multi-host-ready
      data model with one host (ADR 0009, ADR 0041).
- [x] M1.2 Virtual file system: paths (absolute, relative, `~`, `.`, `..`), owner, group, mode,
      mtime, lookup errors (ENOENT, ENOTDIR, EACCES), permission checks; a session starts in
      `/` when the user's home directory does not exist (ADR 0041, ADR 0042).
- [x] M1.3 Determinism: injected game clock, world builder from a spec (ADR 0008, ADR 0043).
      The seeded random generator was added in M0.4.
- [x] M1.4 Lexer: words, single and double quotes, escapes, operators, variables, `~`
      (ADR 0044).
- [x] M1.5 Parser: AST for simple commands, pipelines, lists (`;`, `&&`, `||`), redirections
      (`>`, `>>`, `2>`, `<`); bash-like syntax errors (ADR 0045).
- [x] M1.6a Interpreter, part 1, word expansion: shell variables in the session, tilde,
      parameters (`$?`), field splitting, pathname expansion, quote removal; sort order of the
      default English locale (ADR 0046).
- [x] M1.6b Interpreter, part 2, execution: lists (`;`, `&&`, `||`), pipelines, exit codes and
      `$?` through a minimal command interface; assignments; decide who advances the game clock
      (ADR 0047).
- [x] M1.6c-1 Interpreter, part 3a: write side of the file system (`writeFile` like `open(2)`
      for `>` and `>>`, session umask of Debian 13) (ADR 0048).
- [x] M1.6c-2 Interpreter, part 3b: redirections (`<`, `>`, `>>`, `2>`) on top of `writeFile`
      (ADR 0049).
- [x] M1.7a Command framework, part 1: shared option parser like GNU `getopt_long` (clusters,
      option arguments, abbreviations, `--`, permutation) with glibc's and coreutils' error
      messages (ADR 0051).
- [x] M1.7b Command framework, part 2: registry of commands with their option tables, reporting
      of unsimulated options and other game notices from commands as structured events
      (ADR 0007, ADR 0052).
- [x] M1.8a Commands batch 1, part 1: `pwd`, `cd`, `whoami`, `echo`, with the usage error
      format of bash builtins (ADR 0053).
- [x] M1.8b-1 Commands batch 1, part 2a: `ls` with `-a` and `-1`: several operands, columns for
      the terminal's width, shell quoting of names, errors (ADR 0054).
- [x] M1.8b-2 Commands batch 1, part 2b: `ls -l` (long format, `total`, owner and group names,
      dates), with `-g`, `-o`, `-G`, `-n` (ADR 0055).
- [x] M1.8c-1 Commands batch 1, part 3a: `clear` with the screen clear event, escape sequences
      into pipes and files, `TERM` in the session (ADR 0056).
- [x] M1.8c-2 Commands batch 1, part 3b: `history` (session history, `-c`, `-d`,
      `HISTCONTROL`, `HISTSIZE`) and option arguments for builtins (ADR 0057).
- [x] M1.9a Commands batch 2, part 1: `cat` with all its formatting options, standard input,
      errors and "input file is output file"; commands learn the files of their standard
      streams (ADR 0058).
- [x] M1.9b Commands batch 2, part 2: `head` and `tail` (`-n`, `-c`, headers for several
      files), with their obsolete forms and gnulib's counts (ADR 0059).
- [x] M1.9c Commands batch 2, part 3: `mkdir` (`-p`, `-v`) and `touch` (`-a`, `-c`, `-h`, `-m`,
      `-r`), with mkdir(2) and utimensat(2) in the file system (ADR 0060).
- [x] M1.10a Commands batch 3, part 1: `rm` (`-r`, `-f`, `-d`, `-v`), unlink(2) and rmdir(2) in
      the file system, questions on the terminal as a notice (ADR 0061).
- [x] M1.10b Commands batch 3, part 2: `cp` (`-r`, `-f`, `-v`, `-t`, `-T`), new files with the
      source's permission bits, copies of a directory into itself (ADR 0062).
- [x] M1.10c Commands batch 3, part 3: `mv` (`-f`, `-v`, `-t`, `-T`), rename(2) in the file
      system (ADR 0063).
- [x] M1.10d Commands batch 3, part 4: `grep` (`-i`, `-v`, `-n`, `-c`, `-r`, `-l` and the basic
      options around them), GNU patterns translated into JavaScript (ADR 0064).
- [x] M1.11a Tab completion API: file names, commands, variables and user names, quoted like
      bash, with readline's list for the second Tab (ADR 0065).
- [x] M1.11b History navigation API: Up and Down like readline, with the kept edits of history
      entries that `history` marks with `*` (ADR 0066).
- [x] M1.12 Rule engine: `cwd_is`, `exists`, `file_exists`, `dir_exists`, `file_contains`,
      `same_content`, `output_contains`, `output_matches`; `all`, `any`, `not` (ADR 0011,
      ADR 0067).

**Done when:** all commands of the prototype work with English names and messages; engine
coverage ≥ 90 %; the engine cannot import DOM or Node APIs (enforced).

## M2 Level system

- [x] M2.1 Level schema v1 (zod) and generated JSON Schema for VS Code (ADR 0068).
- [x] M2.2 Loader: `content/levels/*`, `content/chapters.yaml`, validation errors with file and
      line.
  - [x] M2.2a Load one YAML file from its text: YAML 1.2, problems with file, line, column and
        path, readable zod issues (ADR 0069).
  - [x] M2.2b `content/chapters.yaml` schema and loading all levels from a list of files, with
        cross-checks (folder name is the level ID, every level in exactly one chapter) (ADR 0070).
- [x] M2.3 Translations: level catalogs and `content/ui/<lang>.yaml`, ICU formatting, text markup
      (code, bold, lists, paragraphs) without HTML; English fallback for extra languages.
  - [x] M2.3a Catalog files: schemas of level and UI catalogs, loading them with the content,
        checks of file names and mandatory languages (ADR 0071).
  - [x] M2.3b ICU MessageFormat with `intl-messageformat`: syntax checked when loading,
        formatting with values and plurals (ADR 0072).
  - [x] M2.3c Text markup (`code`, **bold**, lists, paragraphs) parsed into a tree without HTML
        (ADR 0073).
  - [x] M2.3d English fallback for further languages; missing texts reported, not errors
        (ADR 0074).
- [x] M2.4 Content tests: schema, German/English completeness, reference solutions per language
      and with two user names, not solved at start, no tips on reference solutions.
  - [x] M2.4a Completeness checks in the loader: catalog keys against `level.yaml`, German
        against English, the same commands and placeholders in every language (ADR 0075).
  - [x] M2.4b Content test of `content/`: load it, report missing texts of further languages,
        play every reference solution per language and with two user names (ADR 0078); with
        the standard world `office` and the first prototype level `first-steps`.
- [x] M2.5 Gameplay core: level session (start, run command, evaluate goal, tips), steps and
      checkpoints, extra goals.
  - [x] M2.5a Base worlds: format of `content/worlds/<world-id>.yaml`, loading with the content,
        checks of a level's world, start host and start file owners (ADR 0076).
  - [x] M2.5b Level session core: build the level's world with the player's account, run an
        input (syntax errors, incomplete input, unsupported syntax), evaluate the goal.
  - [x] M2.5c Steps and checkpoints: steps in order, step messages, resuming at a checkpoint.
  - [x] M2.5d Tips and extra goals: each tip once while the ticket is open, extra goals once
        (ADR 0077 for M2.5b to M2.5d).
- [x] M2.6 Port the five prototype levels with English names and the prose/technical split as
      test content: `first-steps` (M2.4b), `printer-floor2`, `project-folders`, `switch-backup`
      and `disk-full` in the chapters `first-day`, `left-behind` and `tidying-up`.
- [x] M2.7 Developer mode API: load any level or step, auto-play a reference solution, inspect
      rule states (ADR 0079).
- [x] M2.8 `/new-level` skill.

**Done when:** adding a level means one folder with three files, and `npm run check` proves it
complete and solvable in both languages.

## M3 Game frame

The design language comes first (M3.0a–f), so that the screens are built on it instead of
inventing it along the way.

- [x] M3.0a Set up the impeccable design skill: project install of the skill only, pinned
      version, no design hook, telemetry off, live mode not used, `.gitignore` entries; check
      that it works in cloud sessions and on Windows.
- [x] M3.0b-1 Visual tone: `PRODUCT.md` and a seed `DESIGN.md` with `/impeccable init` and the
      direction workshop; the owner chose "Label Tape & Patch Cable" (ADR 0081).
- [x] M3.0b-2 Design tokens: semantic tokens for colours (default dark scheme, designed so
      that the colour schemes of M3.9 only swap values), spacing, radii, shadows and motion in
      `apps/ui`, following `DESIGN.md`; a test that text and background token pairs meet WCAG
      AA contrast; `DESIGN.md` regenerated from the tokens with `/impeccable document`.
- [x] M3.0c Styleguide page: a page outside the packaged app that renders all tokens with the
      real styles, opened by an npm script; Playwright test with axe check.
- [x] M3.0d-1 Typeface choice: JetBrains Mono and Inter (ADR 0020) and a tape face checked
      against alternatives and their licenses; the owner chose Barlow Condensed, Inter and
      JetBrains Mono (ADR 0084).
- [x] M3.0d-2 Typography: bundle the chosen fonts for offline use (weights, format, source,
      licenses), type scale tokens, the font tokens switched to the bundled faces; shown in the
      styleguide; checked by the owner on Windows (ADR 0085).
- [x] M3.0e-1 Icon style: rules (grid, stroke, corners) and the choice between three icon sets
      with allowed licenses (Lucide, Phosphor, Carbon) and own SVG icons, compared in a specimen
      page and a side panel mock-up; the owner chose own icons (ADR 0086).
- [x] M3.0e-2 Icons: the own icons as SVG files with tests of the rules (view box, stroke, caps,
      joins, `currentColor`), the first icons for the side panel tabs; shown in the styleguide
      (ADR 0087).
- [x] M3.0f-1 Logo take-over (done early, ADR 0040): the owner's brand package in
      `assets/brand/` (own penguin, not Tux, ADR 0021), clean SVGs with variants for dark and
      light backgrounds, logo in the README, test of the brand files.
- [x] M3.0f-2a Logo colours: the logo compared in three colour variants on the surface tokens
      and on light backgrounds; the owner chose the interface tokens `surface-terminal` and
      `text`, orange stays `player` (ADR 0088).
- [x] M3.0f-2b Logo files: regenerate the colour SVGs, the web icons and the app icons in the
      colours of ADR 0088 (brand README and brand test updated); show the logo in the
      styleguide; the raster files are drawn from the SVGs by `npm run brand:rasters` (ADR 0089).
- [x] M3.1 App screens: start screen with the logo, save slot screen, game screen, pause menu.
  - [x] M3.1a Start screen: the logo, the main menu with Quit and the version; the content
        bundled into the renderer and the UI texts in the system's language (ADR 0090).
  - [x] M3.1b Save slot screen with three empty slots until M3.7, Play in the main menu and the
        navigation between screens (ADR 0091).
  - [x] M3.1c Game screen frame and pause menu (Esc); empty slots start the game until M3.2
        (ADR 0092).
- [x] M3.2 New game flow: name, derived Linux user name (validation, editing), Story or Sandbox
      mode (ADR 0017, ADR 0019).
  - [x] M3.2a User name logic: derivation from the player's name, checks with problem codes and
        reserved names (ADR 0093).
  - [x] M3.2b New game screen: name, editable user name with the problem texts, Story or
        Sandbox, Start and Back; the slot keeps the game in memory until M3.7 (ADR 0094).
- [x] M3.3 Terminal component: input, coloured output, history, tab completion, Ctrl+C/L/A/E,
      scrollback.
- [x] M3.4 Workplace layout: top bar, side panel tabs, footer key hints (ADR 0020), built
      only from the design tokens and icons of M3.0b–e. (ADR 0096: the top bar's content comes
      with M3.5 and M3.12.)
- [x] M3.5 Ticket panel: chapter inbox, ticket text, hints (F1), explanation after solving,
      extra goals.
  - [x] M3.5a Ticket text in the tickets panel with the steps as tape segments, the solved
        state, step messages and tips; the top bar names the ticket and its step (ADR 0097).
  - [x] M3.5b Hints with F1, one level at a time, and the explanation after solving (ADR 0098).
  - [x] M3.5c Chapter inbox: the open chapters' tickets with their states, chapter titles, the
        next ticket after solving, a terminal per ticket that goes on where the player left it
        (ADR 0099).
  - [x] M3.5d Extra goals in the ticket panel: listed with their bonus XP and state from the start,
        and announced as a message when reached (ADR 0100).
- [x] M3.6 Game commands `help` and `hint`; engine notices rendered in the player's language.
  - [x] M3.6a A text of its own for every game notice, in both languages (ADR 0102).
  - [x] M3.6b Game commands `help` (overview and `help NAME` for every simulated command) and
        `hint` (the ticket's next hint, counted with F1, also shown in the terminal) (ADR 0103).
- [x] M3.7 Save system: three slots, metadata, autosave, atomic write and backup, versioned
      format with migration test, export and import (ADR 0013).
  - [x] M3.7a Save game format: the fields of a slot, writing and reading with problem codes,
        migrations and stored example saves; one game time per game (ADR 0104).
  - [x] M3.7b Save files in the main process: per-user data folder, atomic write, backup, IPC
        (ADR 0105).
  - [x] M3.7c Saving and resuming: autosave, slot metadata on the slot screen, resuming at the
        checkpoint with the game time running on across tickets; slot menu with Delete (ADR 0106).
  - [x] M3.7d Export and import of a slot as a file (ADR 0107).
- [x] M3.8 Settings: language (OS default), volumes, fullscreen (F11), font size, colour
      scheme, effects, reduce motion; language switch restarts the ticket. The volumes, colour
      schemes and effects join the settings screen with their effect in M3.9 and M3.10
      (ADR 0110).
  - [x] M3.8a Settings model and file: version 1 of the settings format with defaults, read
        setting by setting, stored atomically in the per-user data folder; the game takes its
        language from the settings (ADR 0108).
  - [x] M3.8b Settings screen from the main menu and the pause menu: language with a
        confirmation that restarts the ticket, fullscreen with F11 (ADR 0109).
  - [x] M3.8c Font size and reduce motion; the volume sliders move to M3.10 and the colour
        scheme and effects to M3.9, so that the settings offer only what takes effect
        (ADR 0110).
  - [x] M3.8d Settings layout: the settings fill the whole window with a category list
        (General, Display, Sound), a top bar and a footer with Back that is always on screen
        (ADR 0114).
- [x] M3.9 Colour schemes and effects: retro CRT, Solarized and high contrast as value sets
      for the semantic colour tokens of M3.0b (contrast test for every scheme); optional glow
      and scanlines; their choices in the settings, with reduce motion turning the effects off
      (ADR 0110).
  - [x] M3.9a Colour schemes: the three value sets as rules on the root's `data-color-scheme`,
        the contrast test for every scheme (7:1 text in high contrast), the choice in the
        settings and a scheme switch on the styleguide page (ADR 0111).
  - [x] M3.9b Effects: optional glow and scanlines over the terminal, their switches in the
        settings, turned off by reduce motion (ADR 0112).
- [x] M3.10 UI sounds via Web Audio with volume control: the volume sliders (master, music,
      effects) in the settings (ADR 0110); clicks, notification, extra goal and solved sounds,
      the music volume offered before the music (ADR 0113).
- [x] M3.11 Mail panel with toasts; handbook panel (searchable, grows with learned commands).
  - [x] M3.11a Mails as level data (`mails` with `opened` or `solved`, texts in the catalogs),
        delivered by the game, kept with their read state in save format 2, and the mail panel
        with the unread count on the tab (ADR 0115).
  - [x] M3.11b Toasts for new mail that never interrupt typing (ADR 0116).
  - [x] M3.11c Handbook panel, searchable, growing with the learned commands (ADR 0117).
- [x] M3.12 Ranks, XP and achievements framework; promotions as story moments.
  - [x] M3.12a XP and ranks: ranks in `content/progression.yaml`, a chapter's promotion, XP and
        rank derived from the tickets, the top bar's rank, chapter segments and XP, and the rank
        on the save slots (ADR 0118).
  - [x] M3.12b Achievements: definitions with counter and command conditions, unlocked and kept
        in save format 3, a toast, and the Dossier tab with rank, XP and achievements (ADR 0119).
  - [x] M3.12c Promotions as story moments: a card over the game in Story mode, a toast in
        Sandbox mode (ADR 0120).
- [x] M3.13 Sandbox free play unlock rules: the rules of both modes in one place, every chapter
      open and no mail in Sandbox mode (ADR 0121).
- [x] M3.14 Accessibility basics and automated axe checks; keyboard-only play test (axe-core in
      jsdom for every main screen and in the app window, a keyboard-only game, a hint announced
      once, and a compact game screen for large font sizes; ADR 0122 to ADR 0124).
- [x] M3.15 Screenshot tests of all main screens and the styleguide page in both languages and
      all colour schemes (300 approved images drawn by CI's Chromium; ADR 0125).
- [x] M3.16 Developer mode UI (hidden) and a test that release builds disable it (the developer
      bench behind `--developer-mode` in builds that are not packaged; ADR 0127).
- [x] M3.17 `/playtest` skill: `npm run playtest` plays a JSON play file on the developer bench in
      both languages and writes screenshots and transcripts that the skill checks (ADR 0128).

**Done when:** the five test levels are playable end to end in both languages; saves survive a
restart; all main screens are covered by screenshot tests.

## M4 Content: chapters 0–2

- [x] M4.1 Story workshop with the owner: company, characters, host names, ranks, the
      predecessor mystery, running gags → `docs/STORY.md`.

Game look (design pass): the owner finds the current screens too plain to look like a real game.
The design pass comes after the story workshop, because portraits, badges and the chapter map
need the characters, ranks and places, and before chapter 0, because its UI tour explains the
screens and every visual change redraws the approved screenshots. Each package is shown as a
mockup with before and after images before it is built.

- [x] M4.D1 Design direction: a decision record that supersedes the parts of the flat, quiet
      design rules that stand in the way (the Flat Rack Rule, the One Motion Rule, no images),
      an updated `DESIGN.md`, and a mockup of the start screen and of a solved ticket.
- [x] M4.D2 Start screen as a scene: the Gnomefield IT office at night with a server rack whose
      LEDs blink, garden gnomes and the penguin at a desk, the menu on top and a "Continue"
      button for the last save.
- [x] M4.D3 Game feel: a "done" stamp on a solved ticket, XP counting up, a window of the
      building lighting up, toasts that ease in, small idle animations (rack LEDs, the logo
      penguin blinking); all off with "reduce motion". Split into parts (ADR 0136):
  - [x] M4.D3a The "solved" stamp on solved tickets, landing with a reward moment.
  - [x] M4.D3b XP counting up and toasts that ease in.
  - [x] M4.D3c The building strip in the top bar, a window lighting up per solved ticket.
  - [x] M4.D3d The remaining idle details (the logo penguin blinking).
- [x] M4.D4 Office objects as controls: buttons and F-key hints as key caps that press down, the
      side panel as a clipboard or ticket board, the dossier as a real file with a tab, and the
      terminal inside a monitor bezel. Split into parts (ADR 0140):
  - [x] M4.D4a Buttons and the keys of key hints as key caps that press down.
  - [x] M4.D4b The terminal inside a monitor bezel.
  - [x] M4.D4c The ticket in the side panel as a clipboard, with the stamp in stamp ink on paper.
  - [x] M4.D4d The dossier as a real file with a tab.
- [x] M4.D5 Character portraits: own SVG portraits of Kai Brenner, Jana Petersen and Herbert
      Zwerg in mail, tickets and promotions.
- [x] M4.D6 Save slots as employee ID badges (portrait or avatar, rank, Gnomefield logo), and the
      promotion as a full-screen moment in which a new badge prints. Split into parts (ADR 0145):
  - [x] M4.D6a The save slots as employee badges, with the penguin as the player's photo.
  - [x] M4.D6b The promotion as a full-screen moment in which a new badge prints.
- [x] M4.D7 Atmosphere: some depth (soft shadows, a vignette or a fine metal texture), the time of
      day in the top bar (`Mon 09:14 · it-pc03`) with a ground that warms from morning to
      evening, and the penguin as a companion that appears briefly with hints. Split into parts
      (ADR 0150):
  - [x] M4.D7a The clock of the chapter's working day in the top bar, and the warming ground.
  - [x] M4.D7b Depth: brushed metal on the monitor bezel (ADR 0151, ADR 0152).
  - [x] M4.D7c The penguin as a companion that appears briefly with hints (ADR 0153).
- [x] M4.D8 Chapter map: a floor plan of the Gnomefield building in which each chapter is a room
      or floor that unlocks; built together with the chapters' places (M4.3 to M4.5). Built as
      the building in elevation, opened from the inbox (ADR 0167).

- [x] M4.2 Engine additions for chapters 0–2: full-screen program mechanism and `less`; `wc`;
      `rmdir`; `ls -l` details; glob brackets `[ ]`. Split into parts; `ls -l` (M1.8b-2, ADR 0055)
      and glob brackets (ADR 0046) are already in the engine:
  - [x] M4.2a `rmdir` with `-p`, `-v` and `--ignore-fail-on-non-empty` (ADR 0147).
  - [x] M4.2b `wc` with `-l`, `-w`, `-m`, `-c`, `-L` and `--total` (ADR 0148).
  - [x] M4.2c The full-screen program mechanism and `less` (ADR 0149).
- [x] M4.3 Chapter 0 "First day": tutorial tickets including the UI tour, review ticket,
      incident. Moves the trainee promotion from `first-day` to `tidying-up` with a new text from
      Herbert Zwerg and its tests and screenshots, and fixes the new-game text that says the
      player starts as a trainee (ADR 0132). Split into parts:
  - [x] M4.3a The office world as the workstation `it-pc03` with the characters' accounts
        (ADR 0154).
  - [x] M4.3b The ticket plan of chapter 0 with the owner (tickets, senders, anecdotes;
        ADR 0157).
  - [x] M4.3c The levels of chapter 0 and the mail senders.
  - [x] M4.3d The trainee promotion moves to `tidying-up`; the new-game text is fixed.
- [x] M4.4 Chapter 1 "What others left behind": tickets, review, side tickets, incident.
- [x] M4.5 Chapter 2 "Tidying up": tickets, review, side tickets, incident "Disk full!".
- [x] M4.6 Extra goals and achievements for chapters 0–2.
- [x] M4.7 Handbook entries for every command of chapters 0–2.
- [x] M4.8 Playground world (Sandbox mode, and Story mode after chapter 0). Split into parts:
  - [x] M4.8a The playground's content (`content/playground.yaml`, its texts), a session
        without rules that starts fresh on every visit, and its mode rule (ADR 0165).
  - [x] M4.8b Its entry in the inbox and a game screen without ticket, XP or save (ADR 0166).

**Done when:** chapters 0–2 (about 25–30 tickets) are playable in both languages in Story and
Sandbox mode, and the owner has played them once.

## M5 Release v0.1

- [x] M5.1-1 App icon (done early, ADR 0040): ico and png in all sizes for the installer, the
      app, the AppImage and the Linux window; no icns (macOS is not supported, ADR 0002).
- [x] M5.1-2 Logo polish: final polish of the logo and of the app icons, with a simplified
      signet for icons up to 24 px (ADR 0181).
- [x] M5.2 Player README: install, start, SmartScreen note, screenshots.
- [x] M5.3 Release pipeline: git tag → CI builds NSIS installer and AppImage → GitHub Release
      with notes from `CHANGELOG.md`; generated dependency license texts included.
- [x] M5.4 Mutation test run on the engine; strengthen weak tests (ADR 0176).
- [x] M5.5 `/release` skill (ADR 0177).
- [ ] M5.6 Full playthrough by the owner on Windows in both languages; fix findings.
  - [x] M5.6a Claude's playthrough of all 25 tickets and of Story mode in Electron, asked for by
        the owner, with its findings fixed.
  - [ ] M5.6b The owner's own playthrough: sounds, motion, humour and difficulty. Set aside by
        the owner on 2026-12-22.
- [x] M5.7 Tag `v0.1.0`.
- M5.8 Fixes from the code review of 2026-12-17, asked for by the owner:
  - [x] M5.8a `grep` and `less` search with the game's own matcher, which never backtracks
        exponentially (ADR 0171).
  - [x] M5.8b The terminal reports an input the engine cannot run, and the shell limits the size
        of expanded words and command output (ADR 0172).
  - [x] M5.8c An error screen catches a failure of the interface and saves the game (ADR 0173).
  - [x] M5.8d A game notice for brace expansion (`{a,b}`, `{1..5}`) instead of literal braces
        (ADR 0174).
  - [x] M5.8e The game screen split into hooks (ADR 0175).
- M5.9 The remaining technical work before v0.1, asked for by the owner on 2026-12-18:
  - [x] M5.9a CI starts the packaged AppImage itself, not only the unpacked app (ADR 0178).
  - [x] M5.9b The open findings of the code reviews of 2026-12-04 and 2026-12-17 (ADR 0179).
  - [x] M5.9c The findings of the mutation test run of M5.4 (ADR 0176).
  - [x] M5.9d A README note for the AppImage on Ubuntu 24.04 and later (ADR 0180).
  - [x] M5.9e "Start again": a ticket starts again from its last completed step (ADR 0182).
  - [x] M5.9f Mails and achievements stamped with the time of the working day in the top bar
        (ADR 0150) instead of the game clock, which stays at Monday 08:00 (ADR 0184).
- M5.10 As many Linux commands as possible, moved up by the owner on 2026-12-22 (ADR 0185):
  - [x] M5.10a Text, files, permissions, shell, users, processes, services, logs, network, `sed`,
        `awk` and `diff`.
  - [x] M5.10b Links and devices: `ln`, `ln -s`, links in `ls`, `find`, `stat`, `cp` and `rm`, and
        `/dev/null`.
  - [x] M5.10c `sudo`, `su`, `useradd`, `usermod`, `passwd` and their like, after the owner decided
        who may use `sudo`.
  - [x] M5.10d Shell: aliases, `read`, `$(...)`, `2>&1`, and control structures with scripts.
  - [x] M5.10e The options of `ls` that people use every day: `-d`, `-h`, `-R`, `-t`, `-S`, `-r`.

**Done when:** the installer from the GitHub Release installs and runs on Windows, the
AppImage runs on Linux, and chapters 0–2 are playable in both languages.

## After v0.1 (order to be refined)

- M6 Differential tests against real systems (ADR 0004, ADR 0189).
  - [x] M6.1 Case files, recordings and their comparison; about 1,100 cases recorded in Git Bash, and
        the bugs they found fixed.
  - [x] M6.2a The missing options of `grep` for chapter 3: `-o`, `-A`, `-B`, `-C`, `-m`, `-f`,
        `--include`, `--exclude` and more (ADR 0190).
  - [x] M6.2b Shell expansions that the comparison showed as missing: brace expansion, `$'…'` and the
        operators of `${…}` such as `${name:-default}` (ADR 0191).
  - [ ] M6.2c Colours in the terminal for `grep --color` and `ls --color` (visual, needs the owner).
  - [x] M6.2d The other options of the file commands that the comparison showed as missing: `ls -F` and
        `ls -p`, `cp` and `mv` with `-n` and `-u`, `mkdir -m`.
  - [x] M6.2e Readonly variables: `readonly`, `declare -r` and `local -r` (ADR 0192).
  - [ ] M6.3 A recording of a real Debian 13 (needs the owner and a Debian 13 machine), and the
        `@differential` tests checked against it.
- M7 Chapters 3–4: searching and filtering, pipes and redirection.
  - [x] M7.1 Chapter 3 "Search and find": its ticket plan (ADR 0193), ten tickets and the handbook
        entries of `grep`, `find`, `sort`, `uniq` and `cut`.
  - [x] M7.2 Chapter 4 "Pipes and redirection": its ticket plan (ADR 0194), ten tickets and the handbook
        entry of `tee`.
- M8 `nano` and chapter 5; other full-screen programs (`more`, `man`, `top`).
  - [x] M8.1 The editor `nano` (ADR 0195).
  - [ ] M8.2 Files edited with `nano` in reference solutions and play tests, and the ticket plan of
        chapter 5.
  - [ ] M8.3 Chapter 5 "Editing files": its tickets and the handbook entry of `nano`.
  - [ ] M8.4 The full-screen programs `more`, `man` and `top`.
- M9 Chapters 6–7: users, groups and permissions; processes and resources.
- M10 Chapter 8: services and logs.
- M11 Multi-host engine, network and SSH: chapters 9–10.
- M12 Chapters 11–14: software, backup, scripts, finale.
- Background music (owner chooses tracks), screen reader support.

## Ideas (not planned)

- `sudo` in reference solutions and on the developer bench, for levels after the promotion to junior
  Linux admin (ADR 0188); `visudo`, `/etc/sudoers` and `chage`.
- An interactive `sh` with its own prompt, for accounts whose shell is `/bin/sh` (ADR 0188).
- A quiet line below the terminal while a command waits for typed text, such as "Ctrl+D ends the
  input, Ctrl+C cancels": a beginner who types `cat` alone sees no prompt (ADR 0187).
- The rest of bash for scripts: `[[ … ]]`, arrays, `set -e`, `trap`, `getopts` and `select`
  (ADR 0187).
- Typed answers in reference solutions, so that a level can require `read` or `rm -i` (ADR 0187).
- `npm run playtest` with several play files at once: one build and two or three pages at a time
  played a whole chapter in under a minute (found in M5.6a and again in M7.2). Today every run builds
  into the same folder, so runs cannot overlap.
- Handbook entries for signs of the shell, such as `|`, `>`, `>>`, `2>` and `*`: the handbook knows only
  commands, so the entry of `tee` explains pipes and redirection for now (ADR 0194).
- A CI job for the browser version (ADR 0168): `npm run build:web` and a Playwright test that
  starts a game, plays a ticket, reloads and continues; and publishing the artifact on a tag.
- Third-party notices for the browser version (ADR 0169): its page bundles the same npm packages
  as the desktop app but ships no license texts yet.
- A reward moment on the chapter map when a floor unlocks: its lights switching on one after
  another the first time the player opens the map after the chapter opened (ADR 0167).
- Announce the playground when Story mode opens it after the first chapter, with a toast or a
  mail from Kai; it appears in the inbox silently for now (ADR 0166).
- A guided tour of the game screen that highlights the ticket, the terminal, the tabs and the
  F-keys one after another; chapter 0 explains them as text for now (ADR 0157).
- Let the player choose a photo for their employee badge when starting a new game, instead of
  the penguin on every badge (ADR 0145).
- Make a fresh install work on npm 11.20: Electron 45.5 no longer downloads its binary in an
  install script (run `npx install-electron` after `npm ci`), and npm now blocks the install
  script of `electron-winstaller` until it is approved in `allowScripts`. Decide both, ideally
  in a `postinstall` or setup script, and check that `npm run package` still works on Windows.
- Plan the chapters after chapter 13 towards about 50 chapters for version 1.0, with the
  promotions every 10 to 20 chapters and the solution of the mystery about Bernd (ADR 0132).
- A login greeting (message of the day) that Bernd left behind and that changes now and then,
  as an engine addition for the chapter that first needs it (ADR 0132).

- Make the first end-to-end test on Windows independent of Electron's cold start: in CI run
  47290835556 the start screen of the very first test (`accessibility.spec.ts`, keyboard-only
  play) did not appear within 5 s, while the same code passed in the runs before and after. The
  app fixture could wait for the start screen once with a longer timeout before handing over the
  page.
- Draw the approved screenshots in the cloud with the same Chromium as CI (for example in
  Playwright's Docker image), so that a cloud session can update them without a CI run
  (ADR 0125).
- More achievement conditions: "used N different commands" (ADR 0018) and level rules such as
  "found the hidden note" (ADR 0119).
- Keep a mail's toast on screen when several achievements unlock at once, for example by
  merging them into one toast "3 achievements unlocked" (ADR 0119).
- A generated JSON Schema for the handbook files in `content/handbook/`, like the level and world
  schemas, so editors complete and check them (ADR 0117).
- Rename the Linux user of a save that a later world locks because its user name is now
  reserved, instead of only deleting or replacing it (ADR 0106).
- Mail senders as references to a list of characters in the world, once the story workshop has
  decided the characters, instead of a translated sender text per mail (ADR 0115).
- A light colour scheme, such as Solarized light, with its own design pass (ADR 0111).
- F3 could also move the focus between the terminal and the side panel in the wide layout
  (ADR 0124).
- A small preview of each colour scheme next to its choice in the settings (ADR 0111).
- A Sounds section on the styleguide page with a button per UI sound, so that the owner can
  listen to each one and tune its recipe (ADR 0113).
- Pictures or symbols on the mode cards of the new game screen, such as a trainee badge on
  Career and a sandbox on Sandbox (ADR 0094).
- A small simulated internet beyond the company network (ADR 0009).
- Web version on the owner's own server (ADR 0002).
- Steam release (ADR 0002).
- Optional "real mode" chapter in WSL.
- Community translations.
- Auto-updater (needs network access, ADR 0014).
- Code signing via SignPath Foundation.
- Key remapping.
- `.deb` package, which could also install the AppArmor profile that Ubuntu 24.04 and later need
  (ADR 0180).
- Decide whether the game keeps Electron's default application menu, whose shortcuts (Ctrl+R
  reloads the page, Ctrl+Shift+I opens the developer tools, Ctrl+Plus and Ctrl+Minus zoom) work
  in the game while the menu bar is hidden (ADR 0109).
- Set `desktopName` and `linux.syncDesktopName` for electron-builder, so that Linux desktops
  link the running window to the AppImage's desktop entry (electron-builder warns about it,
  ADR 0040).
- ESLint rules for React hooks (`eslint-plugin-react-hooks`) once components use hooks
  (ADR 0033); the start screen and the texts context use them since M3.1a.
- The main window's background colour (`apps/desktop/src/main/window.ts`, shown before the
  page loads) is still the old `#0d1117` instead of the token `surface-ground`.
- Load the renderer through a custom `app://` protocol instead of `file://` (Electron security
  checklist, ADR 0033).
- Electron fuses for the packaged app, for example disabling `ELECTRON_RUN_AS_NODE` and Node.js
  command line options (ADR 0034).
- A generated JSON Schema for `content/chapters.yaml`, like the one for level files (ADR 0070),
  and for the translation catalogs (ADR 0071).
- Upgrade to TypeScript 7 once `typescript-eslint` supports it (ADR 0026).
- Lint rules that enforce ADR 0008 in engine and gameplay: ban `Date.now()`, `new Date()`
  without arguments, `performance.now()` and `Math.random()`.
- Code spans in the side panel break after a hyphen (`switch-` / `floor2.conf`), which reads
  like a hyphenated word; break opportunities only at spaces and slashes would keep paths
  readable without overflowing the panel (ADR 0097).
- `vim` side chapter; Rocky Linux side chapter ("the new customer runs Rocky Linux").
- Shell features that are not simulated yet (ADR 0044, ADR 0045, ADR 0046): history expansion
  (`!!`, `!$`), command substitution, here-documents, file descriptor
  duplication (`2>&1`, common in tutorials), `&>`, pipeline negation (`!`), the `time` keyword,
  the special parameters `$$` and `$-`.
- Command lookup through `PATH` and executable files (`./run.sh`, `/bin/ls`), so that
  `PATH= ls` fails like in bash (ADR 0047).
- History searches and keys (ADR 0066): Ctrl+R and the other incremental searches,
  `history-search-backward`, `beginning-of-history`/`end-of-history`, `M-.`.
- History details not simulated yet (ADR 0057): the history file (`HISTFILE`, `~/.bash_history`,
  `history -a/-n/-r/-w`, history kept across sessions), `HISTIGNORE` (setting it has no effect
  so far), time stamps with `HISTTIMEFORMAT`, `history -s`, `history -p`, and bash's `cmdhist`
  joining of multi-line commands with `;`.
- `cp -p`, `-a`, `-i`, `-n`, `-u`, `--parents`, `--backup` and links (`-l`, `-s`) (ADR 0062);
  `mv -i`, `-n`, `-u`, `--backup` and `--exchange` (ADR 0063).
- `grep -o`, `--color`, context (`-A`, `-B`, `-C`, `-NUM`), `-m`, `-f`, `-P`, `--include` and
  `--exclude` (ADR 0064).
- `rm -i`, `-I` and the answers to rm's questions, once the game simulates typing into a
  running command; `rm --no-preserve-root` with a safety net (ADR 0061).
- Options of M1.9c that give a notice (ADR 0060): `mkdir -m` (with the mode parser of
  `chmod`), `touch -d` (gnulib's `parse_datetime`), `touch -t` and `--time`, and access times
  (`touch -a` that can be seen, `ls -lu`).
- Terminal details not simulated yet (ADR 0095): readline's other keys (Ctrl+U, Ctrl+K,
  Ctrl+W, Ctrl+Y, Ctrl+D, Ctrl+B/F, Ctrl+P/N, word movement with Alt or Ctrl and the arrows,
  Ctrl+G in the completion question), the pager `--More--` for completion lists longer than the
  screen, carriage returns and escape sequences in the output (`clear > f; cat f` should clear
  the screen), and a screen reader reading of the input line.
- Remove Electron's default menu, whose Ctrl+W closes and Ctrl+R reloads the window outside the
  terminal (ADR 0095).
- Completion details not simulated yet (ADR 0065): programmable completion like the
  `bash-completion` package (options, only directories after `cd`), variables in the directory
  part (`$HOME/Do`), hostname completion after `@`, and readline's other completion keys.
- `CDPATH` for `cd`; until then a non-empty `CDPATH` stops `cd` with a game notice (ADR 0053).
- A removed working directory (possible since `rm`, ADR 0061): `cd ..` finds the parent through the kernel,
  and bash forgets the directory's name after a failed `pwd -P` (ADR 0053); `ls .` and `ls ..`
  still work there (ADR 0054).
- Aliases and Debian's `alias ls='ls --color=auto'` from `/etc/skel/.bashrc`, with colour
  output in the terminal (ADR 0054).
- Let `ls` and the other early commands read only exported variables (`TABSIZE`, `QUOTING_STYLE`,
  ADR 0054), now that a session knows which ones are exported (ADR 0185).
- The overview of `help` in groups (files, text, system, network) instead of one list of more than
  130 commands (ADR 0185).
- Locale variables (`LANG`, `LC_ALL`, `LC_COLLATE`, `LANGUAGE`): all commands ignore them; a
  game notice when they change sorting, quoting or message language.
- `POSIXLY_CORRECT`: options stop at the first operand for all commands, and `ls -l` counts
  `total` in 512-byte blocks; the game ignores it so far (ADR 0055).
- Hard links (`ln`) and symbolic links (`ln -s`), with their link counts and `->` targets in
  `ls -l` (ADR 0055).
- Later chapters: firewall (`ufw`/`nftables`), nginx, Docker basics, disks (`mount`,
  `fstab`), `git`.
