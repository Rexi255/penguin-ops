// The game screen (ROADMAP M3.1c): the frame of the workplace layout of ADR 0020 with a top bar,
// the side panel, the terminal and the key-hint footer, and the pause menu that Esc opens
// (ADR 0092), with the settings dialog in its place when the player opens it (ADR 0109). The terminal (M3.3, ADR 0095) plays the level it gets and has the focus. The side
// panel holds the tabs of the tickets, the mail and the handbook (M3.4, ADR 0096); the tickets
// panel shows the ticket being played (M3.5a, ADR 0097) or the chapter inbox (M3.5c, ADR 0099),
// the mail panel the mail (M3.11a), the handbook panel the commands the player learned (M3.11c).
// The footer shows the key hints of the keys that work. The top bar names
// where the player is: the chapter, the ticket and its step or state, and at its end the player's
// career (M3.12a, ADR 0118): the rank, the tickets of the chapter and the game's XP.
//
// The game screen keeps the game: the tickets the player opened with their progress and their
// terminals. The terminal reports the game events of every input, and the ticket panel and the top
// bar show what they add up to. The inbox opens any ticket of an open chapter; a ticket the player
// left goes on where they left it. After solving, the ticket offers the next one. F1 or its key
// hint shows the ticket's next hint and brings the ticket to the front (M3.5b, ADR 0098); the
// focus stays where it is, so the player keeps typing. The game command `hint` does the same and
// shows the hint in the terminal too (M3.6b, ADR 0103).
//
// The game screen plays a save (M3.7c, ADR 0106): it resumes every ticket of the save at its
// checkpoint, with one game time that runs on across the tickets (ADR 0104), and reports the game
// as a save keeps it whenever it changes. A change of the progress or of the open ticket asks for
// an autosave; a game time that only moved on does not.
//
// The game screen keeps the mail (M3.11a, ADR 0115): in a mode with mail (Story mode, ADR 0121)
// it delivers the mails of the tickets the player opens and solves at the game time, shows them in the Mail tab, whose label counts the
// unread ones, and marks a mail read when the player opens it. A save keeps the mails too. In
// Sandbox mode no mail arrives, and the Mail tab says so.
// Every mail that arrives while the player plays shows a toast over the terminal (M3.11b,
// ADR 0116) that never takes the focus; clicking it opens the mail.
//
// The handbook (M3.11c, ADR 0117) lists the commands of every ticket the player opened. F2, its
// key hint and the pause menu's Handbook entry bring it to the front with the focus in its search
// field; the game screen keeps the search and the open entry.
//
// The game screen plays the sound of every change in the open ticket (M3.10, ADR 0113): a
// fanfare when it is solved, a rising figure for a reached extra goal, and a notification for a
// completed step, a message or a hint. A new mail plays the notification, unless the change that
// delivered it already played a sound of the ticket.
//
// The game screen keeps the achievements (M3.12b, ADR 0119): it collects the commands the player
// runs in every terminal, unlocks every achievement whose condition the game meets at the game
// time, shows a toast for each one unlocked while the player plays, with the rising figure unless
// the change already played a sound, and lists them in the Dossier tab with the rank and the XP.
//
// A promotion is a story moment (M3.12c, ADR 0120): when the player's rank rises, Story mode shows
// the promotion's card over the game, which is paused while it is open, and Sandbox mode a toast.
// The mode's rules (`modeRules`, ADR 0121) decide what the game opens and shows.
//
// A large font size in a small window gets the compact layout (M3.14, ADR 0124): the terminal
// fills the width, and F3 or its key hint shows the side panel in its place and back. F1, F2, the
// pause menu's Handbook entry and a toast show the side panel too; opening a ticket goes back to
// the terminal. A hint asked for with F1 is announced by the ticket panel, one asked for with the
// game command `hint` only by the terminal, where the player typed it (ADR 0123).
//
// Once the game has opened the playground (ADR 0165), the inbox opens it (M4.8b, ADR 0166): the
// terminal then runs a fresh playground session, and the Tickets tab shows its title and intro.
// A visit has no ticket and no hints, and changes nothing the game keeps: it gives no XP, its
// commands count for no achievement, the game time and the save's current ticket stay as they
// were, and every visit starts fresh. Opening a ticket ends the visit.
//
// The inbox's "Chapter map" button opens the chapter map over the game (M4.D8, ADR 0167), which
// pauses it like the pause menu. Choosing an open floor shows its chapter in the inbox with the
// focus on the floor's next ticket; closing the map gives the focus back to the button.

import type { Content, ExtraGoal, RichTextInline } from "@penguin-ops/content";
import { createGameClock } from "@penguin-ops/engine";
import {
  type AchievementRecord,
  addCommandsUsed,
  chapterMap,
  chapterOf,
  chapterProgress,
  deliverMails,
  gameStats,
  gameXp,
  type GameEvent,
  type GameMode,
  inbox,
  isPlaygroundOpen,
  isTicketOpen,
  learnedCommands,
  levelSetup,
  type MailRecord,
  type MapFloor,
  markMailRead,
  modeRules,
  newTicketRecord,
  nextTicket,
  playgroundSetup,
  rankOf,
  resumeTicket,
  type SaveGame,
  startPlayground,
  type TicketRecord,
  ticketState,
  unlockAchievements,
  unreadMailCount,
  workdayClock,
} from "@penguin-ops/gameplay";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { CareerBar } from "../career/career-bar";
import { ChapterMap } from "../career/chapter-map";
import { COMPANION_DURATION_MS, PenguinCompanion } from "../companion/penguin-companion";
import { DeskClock } from "../career/desk-clock";
import { DossierPanel } from "../career/dossier-panel";
import { PromotionCard } from "../career/promotion-card";
import { HandbookPanel } from "../handbook/handbook-panel";
import { handbookViews } from "../handbook/handbook-texts";
import { Icon } from "../icons/icon";
import { MailPanel } from "../mail/mail-panel";
import { mailKey, mailTexts } from "../mail/mail-texts";
import { useSounds } from "../sounds/sounds-context";
import { ticketSound } from "../sounds/ticket-sound";
import { Terminal } from "../terminal/terminal";
import { createTerminal, type TerminalState } from "../terminal/terminal-model";
import { InlineText, Inlines } from "../texts/inline-text";
import { useTexts } from "../texts/texts-context";
import { paragraphOf } from "../texts/ui-texts";
import { InboxPanel, PLAYGROUND_CURRENT, titleOf } from "../tickets/inbox-panel";
import { NextTicket, type NextTicketOffer } from "../tickets/next-ticket";
import { PlaygroundPanel } from "../tickets/playground-panel";
import { TicketPanel } from "../tickets/ticket-panel";
import {
  applyGameEvents,
  HINT_COUNT,
  progressFromRecord,
  showNextHint,
  stepPosition,
  TICKET_START,
  type TicketProgress,
  ticketRecordOf,
} from "../tickets/ticket-progress";
import { type TicketTexts, ticketTexts } from "../tickets/ticket-texts";
import { type AchievementView, addToasts, removeToast, type Toast, Toasts } from "../toasts/toasts";
import { useCompactLayout } from "./compact-layout";
import { PauseMenu } from "./pause-menu";
import { SidePanel, type SidePanelTab } from "./side-panel";

/** What a save keeps of the game being played; the save slot adds the rest. */
export type GameProgress = Pick<
  SaveGame,
  "gameTime" | "currentTicket" | "tickets" | "mails" | "commandsUsed" | "achievements"
>;

export interface GameScreenProps {
  /** The loaded content: the chapters and levels the game offers. */
  readonly content: Content;
  /**
   * The game to play, fitted to the content (`fitSaveToContent`): its mode decides which chapters
   * are open (ADR 0017), and its current ticket is open first.
   */
  readonly save: SaveGame;
  /**
   * Gets the game whenever it changes. `autosave` is true after a change of the progress or the
   * open ticket, which the save slot saves at once (ADR 0013), and false when only the game time
   * moved on.
   */
  readonly onProgress: (progress: GameProgress, autosave: boolean) => void;
  /** Whether the latest save failed; the footer then says that the game is not saved. */
  readonly saveFailed?: boolean;
  /** Leaves the game for the start screen. */
  readonly onMainMenu: () => void;
  /**
   * The settings dialog that the pause menu opens; `onBack` returns from it to the pause menu.
   * The app supplies it, because the settings belong to the whole game.
   */
  readonly settingsDialog: (onBack: () => void) => ReactNode;
}

/**
 * What floats over the game: nothing, the pause menu, the settings in its place, the card of a
 * promotion (ADR 0120), or the chapter map (ADR 0167).
 */
type GameMenu = "none" | "pause" | "settings" | "promotion" | "map";

/** The extra goals of a level without any, one value so that the ticket panel keeps its props. */
const NO_EXTRA_GOALS: readonly ExtraGoal[] = [];

/**
 * Who asked for the latest hint: the player with F1 or its key hint in the panel, or the game
 * command `hint` in the terminal, whose log announces it (ADR 0123).
 */
type HintAsker = "panel" | "terminal";

/** What the Tickets tab shows: the ticket being played, or the chapter inbox. */
export type TicketsView = "ticket" | "inbox";

/** The ticket being played and the terminal it starts with. */
interface OpenedTicket {
  readonly levelId: string;
  readonly terminal: TerminalState;
}

/**
 * A visit to the playground (ADR 0166): the terminal it starts with, and its number, so that
 * every visit gets a terminal of its own.
 */
interface PlaygroundVisit {
  readonly number: number;
  readonly terminal: TerminalState;
}

/** What the playground's terminal does with game events: nothing, since it never has any. */
function ignoreGameEvents(): void {
  // The playground evaluates nothing (ADR 0165), so its terminal reports no game events.
}

/** The keys of the tickets in `progress` that match `test`. */
function levelsWhere(
  progress: ReadonlyMap<string, TicketProgress>,
  test: (ticket: TicketProgress) => boolean,
): ReadonlySet<string> {
  return new Set([...progress].filter(([, ticket]) => test(ticket)).map(([levelId]) => levelId));
}

/** The level `levelId` of `content`. Throws if the content has none. */
function levelOf(content: Content, levelId: string) {
  const level = content.levels.get(levelId);
  if (level === undefined) {
    throw new Error(`The content has no level "${levelId}".`);
  }
  return level;
}

export function GameScreen({
  content,
  save,
  onProgress,
  saveFailed = false,
  onMainMenu,
  settingsDialog,
}: GameScreenProps) {
  const texts = useTexts();
  const { language } = texts;
  const { chapters } = content;
  const { mode, userName } = save;
  const rules = modeRules(mode);
  const [menu, setMenu] = useState<GameMenu>("none");
  // The rank of the promotion whose card is open in Story mode.
  const [promotedTo, setPromotedTo] = useState<string | undefined>(undefined);
  // The pause menu's entry with the focus: Settings when the player comes back from them.
  const [pauseFocus, setPauseFocus] = useState<"continue" | "settings">("continue");
  const paused = menu !== "none";
  // The texts of every ticket in the player's language.
  const tickets = useMemo(
    () =>
      new Map(
        [...content.levels.keys()].map((levelId) => [
          levelId,
          ticketTexts(content, levelId, language),
        ]),
      ),
    [content, language],
  );
  const titles = useMemo(
    () => new Map([...tickets].map(([levelId, ticket]) => [levelId, ticket.title])),
    [tickets],
  );
  // The game time of the whole game (ADR 0104): the latest time of any of its terminals.
  const gameTime = useRef(save.gameTime);
  // A terminal for the ticket of `record`, resumed where the save left it at the game time.
  const resumeTerminal = useCallback(
    (record: TicketRecord) => {
      const clock = createGameClock(gameTime.current);
      const setup = levelSetup(content, record.level, language, userName);
      const session = resumeTicket(setup, clock, record);
      gameTime.current = clock.now();
      return createTerminal(session, clock.now());
    },
    [content, language, userName],
  );
  // The progress of every ticket the player opened, in the order opened; the opened ones are the
  // started ones. The game starts once, when the screen appears, with the save's tickets.
  const [progress, setProgress] = useState<ReadonlyMap<string, TicketProgress>>(
    () =>
      new Map(
        save.tickets.map((record) => [
          record.level,
          progressFromRecord(levelOf(content, record.level), record),
        ]),
      ),
  );
  // The save's current ticket is open first.
  const [opened, setOpened] = useState<OpenedTicket>(() => {
    const record = save.tickets.find((ticket) => ticket.level === save.currentTicket);
    const solvedBefore = new Set(
      save.tickets.filter((ticket) => ticket.solved).map((ticket) => ticket.level),
    );
    if (record === undefined || !isTicketOpen(chapters, mode, solvedBefore, record.level)) {
      throw new Error(`The current ticket "${save.currentTicket}" of the save is not open.`);
    }
    return { levelId: record.level, terminal: resumeTerminal(record) };
  });
  // The visit to the playground while the player is there, in place of the ticket (ADR 0166).
  const [visit, setVisit] = useState<PlaygroundVisit | undefined>(undefined);
  const visits = useRef(0);
  // The latest terminal of every ticket the player opened, to go on there when they come back.
  const terminals = useRef(new Map<string, TerminalState>());
  // The latest progress, for reports that do not come with a change of it.
  const latestProgress = useRef(progress);
  // The mails delivered to the player, in the order delivered (ADR 0115).
  const [mails, setMails] = useState<readonly MailRecord[]>(save.mails);
  const latestMails = useRef(mails);
  // The mail open in the Mail tab, by `mailKey`, or `undefined` for the list.
  const [openedMail, setOpenedMail] = useState<string | undefined>(undefined);
  const mailViews = useMemo(() => mailTexts(content, language), [content, language]);
  // The toasts of the mails that arrived while the player plays, oldest first (ADR 0116). The
  // mails of the save arrived before, so they are known and get no toast.
  const [toasts, setToasts] = useState<readonly Toast[]>([]);
  const knownMails = useRef(new Set(save.mails.map((mail) => mailKey(mail.level, mail.mail))));
  const toastArea = useRef<HTMLElement>(null);
  const mailHeading = useRef<HTMLHeadingElement>(null);
  // The commands the player has run in any ticket, and the achievements unlocked (ADR 0119).
  const [commandsUsed, setCommandsUsed] = useState<readonly string[]>(save.commandsUsed);
  const [achievements, setAchievements] = useState<readonly AchievementRecord[]>(save.achievements);
  const latestCommands = useRef(commandsUsed);
  const latestAchievements = useRef(achievements);
  // The achievements of the save were unlocked before, so they are known and get no toast.
  const knownAchievements = useRef(new Set(save.achievements.map((record) => record.id)));
  const achievementViews = useMemo(
    () =>
      new Map<string, AchievementView>(
        content.achievements.map((achievement) => [
          achievement.id,
          {
            title: texts.achievementText(achievement.id, "title"),
            description: texts.achievementText(achievement.id, "description"),
          },
        ]),
      ),
    [content, texts],
  );
  const achievementsHeading = useRef<HTMLHeadingElement>(null);
  // The handbook's search and the command whose entry is open (ADR 0117).
  const [handbookQuery, setHandbookQuery] = useState("");
  const [openedEntry, setOpenedEntry] = useState<string | undefined>(undefined);
  const handbookTexts = useMemo(() => handbookViews(content, language), [content, language]);
  const handbookSearch = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState<SidePanelTab>("tickets");
  const [ticketsView, setTicketsView] = useState<TicketsView>("ticket");
  const [hintAsker, setHintAsker] = useState<HintAsker>("terminal");
  // The compact layout for a large font size in a small window (ADR 0124): whether it applies,
  // and whether it shows the side panel in the terminal's place.
  const frame = useRef<HTMLDivElement>(null);
  const layoutProbe = useRef<HTMLDivElement>(null);
  const compact = useCompactLayout(frame, layoutProbe);
  const [panelOpen, setPanelOpen] = useState(false);
  const panelShown = !compact || panelOpen;
  const terminalShown = !compact || !panelOpen;
  const sidePanelArea = useRef<HTMLDivElement>(null);
  const sidePanelId = `${useId()}-side-panel`;
  const terminalInput = useRef<HTMLTextAreaElement>(null);
  const currentRow = useRef<HTMLButtonElement>(null);
  const ticketsTop = useRef<HTMLDivElement>(null);
  const menuHint = useRef<HTMLButtonElement>(null);
  // Where the focus goes after the next render: the terminal of a ticket the player opened, or
  // the current ticket's row when they went back to the inbox, or the heading of a mail a toast
  // opened.
  const pendingFocus = useRef<
    | "terminal"
    | "current-row"
    | "mail"
    | "handbook-search"
    | "achievements"
    | "side-panel"
    | "level-row"
    | undefined
  >(undefined);
  // The ticket whose inbox row the focus target "level-row" names: a floor's next ticket.
  const pendingFocusRow = useRef<string | undefined>(undefined);
  // The terminal whose screen the pending focus waits for (`terminalKey`). Opening a ticket or the
  // playground replaces the terminal, and React runs the effects of a render that showed the old
  // one before it renders the new one; the focus must not go to the old terminal, which goes away
  // right after.
  const pendingFocusTerminal = useRef<string | undefined>(undefined);
  // The element that had the focus when the pause menu opened; it gets the focus back.
  const focusBeforePause = useRef<HTMLElement | null>(null);
  // Whether the menu that closes leaves the focus to a pending target instead of giving it back.
  const focusPendingAfterMenu = useRef(false);

  const levelId = opened.levelId;
  const ticketProgress = progress.get(levelId) ?? TICKET_START;
  // Each ticket and each visit to the playground has a terminal of its own.
  const terminalKey =
    visit === undefined ? levelId : `${PLAYGROUND_CURRENT}-${String(visit.number)}`;

  // The penguin comes by for a few seconds with every new hint of the open ticket (ADR 0153): a
  // hint count that grows in the same ticket, not one that differs because another ticket opened.
  const [companion, setCompanion] = useState<{ readonly number: number } | undefined>(undefined);
  const lastHints = useRef({ levelId, hintsShown: ticketProgress.hintsShown });
  useEffect(() => {
    const last = lastHints.current;
    lastHints.current = { levelId, hintsShown: ticketProgress.hintsShown };
    if (last.levelId === levelId && ticketProgress.hintsShown > last.hintsShown) {
      setCompanion({ number: ticketProgress.hintsShown });
    } else if (last.levelId !== levelId) {
      setCompanion(undefined);
    }
  }, [levelId, ticketProgress.hintsShown]);
  useEffect(() => {
    if (companion === undefined) {
      return undefined;
    }
    const timer = setTimeout(() => {
      setCompanion(undefined);
    }, COMPANION_DURATION_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [companion]);
  const level = content.levels.get(levelId);
  const stepCount = level?.steps?.length ?? 0;
  const extraGoals = level?.extraGoals ?? NO_EXTRA_GOALS;
  const sender = level?.sender;
  const started = useMemo(() => new Set(progress.keys()), [progress]);
  const solved = useMemo(() => levelsWhere(progress, (entry) => entry.solved), [progress]);
  const playgroundOpen = isPlaygroundOpen(chapters, mode, solved);
  const floors = useMemo(() => chapterMap(chapters, mode, solved), [chapters, mode, solved]);
  const rank = useMemo(() => rankOf(content, solved), [content, solved]);
  // The rank the player last had, to tell a promotion from a resumed game's rank.
  const lastRank = useRef(rank);
  const xp = useMemo(
    () =>
      gameXp(
        content.levels,
        [...progress].map(([level, ticket]) => ({ level, ...ticket })),
      ),
    [content, progress],
  );
  const learned = useMemo(
    () => learnedCommands(content.levels, content.handbook.entries.keys(), progress.keys()),
    [content, progress],
  );
  const playSound = useSounds();
  // The open ticket's progress as the player last heard it (ADR 0113), and whether its latest
  // change played a sound.
  const heard = useRef({ levelId, ticket: ticketProgress, sounded: false });

  // A change of the open ticket's progress plays the sound of its biggest moment. Opening a
  // ticket, resuming a game and starting it again in another language are silent.
  useEffect(() => {
    const before = heard.current;
    const sound =
      before.levelId === levelId ? ticketSound(before.ticket, ticketProgress) : undefined;
    heard.current = { levelId, ticket: ticketProgress, sounded: sound !== undefined };
    if (sound !== undefined) {
      playSound(sound);
    }
  }, [levelId, ticketProgress, playSound]);

  const openPauseMenu = useCallback(() => {
    const active = document.activeElement;
    focusBeforePause.current = active instanceof HTMLElement ? active : null;
    setPauseFocus("continue");
    setMenu("pause");
  }, []);

  // The chapter map pauses the game like the pause menu and gives the focus back when it closes.
  const openMap = useCallback(() => {
    const active = document.activeElement;
    focusBeforePause.current = active instanceof HTMLElement ? active : null;
    setMenu("map");
  }, []);

  const closeMap = useCallback(() => {
    setMenu("none");
  }, []);

  // An open floor leads to its chapter in the inbox, with the focus on the floor's next ticket.
  const chooseFloor = useCallback((floor: MapFloor) => {
    setTab("tickets");
    setTicketsView("inbox");
    setPanelOpen(true);
    pendingFocus.current = "level-row";
    pendingFocusRow.current = floor.next;
    focusPendingAfterMenu.current = true;
    setMenu("none");
  }, []);

  const closePauseMenu = useCallback(() => {
    setMenu("none");
  }, []);

  const openSettings = useCallback(() => {
    setMenu("settings");
  }, []);

  // The pause menu's Handbook entry returns to the game with the focus in the handbook's search
  // field, where the focus goes back when the menu closes.
  const openHandbookFromMenu = useCallback(() => {
    setTab("handbook");
    setPanelOpen(true);
    focusBeforePause.current = handbookSearch.current;
    setMenu("none");
  }, []);

  const closePromotion = useCallback(() => {
    setMenu("none");
  }, []);

  const closeSettings = useCallback(() => {
    setPauseFocus("settings");
    setMenu("pause");
  }, []);

  const onGameEvents = useCallback(
    (events: readonly GameEvent[]) => {
      setProgress((current) =>
        new Map(current).set(
          levelId,
          applyGameEvents(current.get(levelId) ?? TICKET_START, events),
        ),
      );
      // The game command `hint` shows the hint in the ticket too, which comes to the front as
      // after F1 (ADR 0103).
      // The terminal announces this hint, so the ticket panel stays quiet (ADR 0123). The compact
      // layout keeps showing the terminal, where the hint is.
      if (events.some((event) => event.kind === "hint-requested")) {
        setTab("tickets");
        setTicketsView("ticket");
        setHintAsker("terminal");
      }
    },
    [levelId],
  );

  /**
   * The game as a save keeps it, with the open ticket `current`, the progress `tickets` and the
   * mails `delivered`.
   */
  const gameProgress = useCallback(
    (
      current: string,
      tickets: ReadonlyMap<string, TicketProgress>,
      delivered: readonly MailRecord[],
    ): GameProgress => ({
      gameTime: gameTime.current,
      currentTicket: current,
      tickets: [...tickets].map(([id, ticket]) => ticketRecordOf(levelOf(content, id), ticket)),
      mails: delivered,
      commandsUsed: latestCommands.current,
      achievements: latestAchievements.current,
    }),
    [content],
  );

  const onTerminalChange = useCallback(
    (state: TerminalState) => {
      terminals.current.set(levelId, state);
      setCommandsUsed((current) => addCommandsUsed(current, state.session.commandsUsed));
      if (state.time > gameTime.current) {
        gameTime.current = state.time;
        onProgress(gameProgress(levelId, latestProgress.current, latestMails.current), false);
      }
    },
    [levelId, onProgress, gameProgress],
  );

  // A rank that rises is a promotion (ADR 0120): Story mode shows its card over the game, with
  // the focus coming back to where it was; Sandbox mode, without story scenes, a toast
  // (ADR 0121).
  useEffect(() => {
    const before = content.ranks.indexOf(lastRank.current);
    lastRank.current = rank;
    if (content.ranks.indexOf(rank) <= before) {
      return;
    }
    switch (rules.promotion) {
      case "card": {
        const active = document.activeElement;
        focusBeforePause.current = active instanceof HTMLElement ? active : null;
        setPromotedTo(rank);
        setMenu("promotion");
        break;
      }
      case "toast":
        setToasts((current) => addToasts(current, [{ kind: "promotion", key: rank }]));
        break;
    }
  }, [rank, rules, content]);

  // A ticket the player opens or solves delivers its mails at the game time (ADR 0115), in a
  // mode with mail (ADR 0121).
  useEffect(() => {
    if (!rules.mail) {
      return;
    }
    const tickets = [...progress].map(([level, ticket]) => ({ level, solved: ticket.solved }));
    setMails((current) => deliverMails(content.levels, tickets, current, gameTime.current));
  }, [progress, content, rules]);

  // A change of the progress or of the commands used unlocks the achievements whose condition
  // the game now meets, at the game time (ADR 0119).
  useEffect(() => {
    const tickets = [...progress].map(([level, ticket]) => ({ level, ...ticket }));
    const stats = gameStats(content, tickets, commandsUsed);
    setAchievements((current) =>
      unlockAchievements(content.achievements, stats, current, gameTime.current),
    );
  }, [progress, commandsUsed, content]);

  // Every change of the progress, the mails, the commands used, the achievements or the open
  // ticket is saved at once (ADR 0013), the first one when the game appears, so that a save
  // fitted to the content is written back.
  useEffect(() => {
    latestProgress.current = progress;
    latestMails.current = mails;
    latestCommands.current = commandsUsed;
    latestAchievements.current = achievements;
    onProgress(gameProgress(levelId, progress, mails), true);
  }, [progress, mails, commandsUsed, achievements, levelId, onProgress, gameProgress]);

  // A mail that arrives while the player plays shows a toast and plays the notification, unless
  // the change that delivered it already played the ticket's sound (ADR 0116). The toast never
  // takes the focus.
  useEffect(() => {
    const arrived = mails
      .map((mail) => mailKey(mail.level, mail.mail))
      .filter((key) => !knownMails.current.has(key));
    if (arrived.length === 0) {
      return;
    }
    for (const key of arrived) {
      knownMails.current.add(key);
    }
    setToasts((current) =>
      addToasts(
        current,
        arrived.map((key) => ({ kind: "mail", key })),
      ),
    );
    if (!heard.current.sounded) {
      playSound("notification");
    }
  }, [mails, playSound]);

  // An achievement unlocked while the player plays shows a toast and plays the rising figure,
  // unless the change that unlocked it already played the ticket's sound (ADR 0119).
  useEffect(() => {
    const unlocked = achievements
      .map((record) => record.id)
      .filter((id) => !knownAchievements.current.has(id));
    if (unlocked.length === 0) {
      return;
    }
    for (const id of unlocked) {
      knownAchievements.current.add(id);
    }
    setToasts((current) =>
      addToasts(
        current,
        unlocked.map((key) => ({ kind: "achievement", key })),
      ),
    );
    if (!heard.current.sounded) {
      playSound("goal");
    }
  }, [achievements, playSound]);

  // Opening a mail shows it, marks it read and removes its toast.
  const openMail = useCallback((level: string, mail: string) => {
    const key = mailKey(level, mail);
    setOpenedMail(key);
    setMails((current) => markMailRead(current, level, mail));
    setToasts((current) => removeToast(current, { kind: "mail", key }));
  }, []);

  // A toast that goes away while it has the focus gives it to the terminal, or to the side panel
  // that the compact layout shows in the terminal's place.
  const dismissToast = useCallback(
    (toast: Toast) => {
      const active = document.activeElement;
      if (active !== null && toastArea.current?.contains(active) === true) {
        pendingFocus.current = terminalShown ? "terminal" : "side-panel";
      }
      setToasts((current) => removeToast(current, toast));
    },
    [terminalShown],
  );

  // A toast of a mail opens it in the Mail tab and gives the mail's heading the focus; a toast of
  // an achievement opens the Dossier tab with the focus on the achievements' heading.
  const openToast = useCallback(
    (toast: Toast) => {
      switch (toast.kind) {
        case "mail": {
          const record = latestMails.current.find(
            (mail) => mailKey(mail.level, mail.mail) === toast.key,
          );
          if (record === undefined) {
            throw new Error(`The mail "${toast.key}" of the toast was not delivered.`);
          }
          openMail(record.level, record.mail);
          setTab("mail");
          setPanelOpen(true);
          pendingFocus.current = "mail";
          break;
        }
        case "achievement":
        case "promotion":
          setToasts((current) => removeToast(current, toast));
          setTab("dossier");
          setPanelOpen(true);
          pendingFocus.current = "achievements";
          break;
      }
    },
    [openMail],
  );

  const showMailList = useCallback(() => {
    setOpenedMail(undefined);
  }, []);

  // Opening a ticket shows it, goes on in its terminal where the player left it, or resumes it
  // from the save, and gives its terminal the focus. Its terminal goes on at the game time.
  const openTicket = useCallback(
    (id: string) => {
      if (id !== levelId || visit !== undefined) {
        if (!terminals.current.has(levelId)) {
          terminals.current.set(levelId, opened.terminal);
        }
        const kept = terminals.current.get(id);
        const ticket = progress.get(id);
        const terminal =
          kept === undefined
            ? resumeTerminal(
                ticket === undefined
                  ? newTicketRecord(id)
                  : ticketRecordOf(levelOf(content, id), ticket),
              )
            : { ...kept, time: Math.max(kept.time, gameTime.current) };
        setOpened({ levelId: id, terminal });
        setVisit(undefined);
        setProgress((current) =>
          current.has(id) ? current : new Map(current).set(id, TICKET_START),
        );
      }
      setTicketsView("ticket");
      // The player plays the ticket in the terminal, which the compact layout shows again.
      setPanelOpen(false);
      pendingFocus.current = "terminal";
      pendingFocusTerminal.current = id;
    },
    [levelId, visit, opened.terminal, progress, content, resumeTerminal],
  );

  // Opening the playground starts a fresh visit at the game time (ADR 0166); the ticket's terminal
  // is kept, to go on there when the player opens the ticket again. The visit's own time runs on
  // only in its terminal.
  const openPlayground = useCallback(() => {
    if (!terminals.current.has(levelId)) {
      terminals.current.set(levelId, opened.terminal);
    }
    const clock = createGameClock(gameTime.current);
    const session = startPlayground(playgroundSetup(content, userName), clock);
    visits.current += 1;
    setVisit({ number: visits.current, terminal: createTerminal(session, clock.now()) });
    setTicketsView("ticket");
    setPanelOpen(false);
    pendingFocus.current = "terminal";
    pendingFocusTerminal.current = `${PLAYGROUND_CURRENT}-${String(visits.current)}`;
  }, [levelId, opened.terminal, content, userName]);

  const showInbox = useCallback(() => {
    setTicketsView("inbox");
    pendingFocus.current = "current-row";
  }, []);

  // The hint appears with the ticket in the tickets panel, so that panel comes to the front and
  // announces it (ADR 0123). The focus stays where it is, unless the compact layout covers the
  // terminal with the side panel: then the chosen tab gets it (ADR 0124).
  const showHint = useCallback(() => {
    // The playground has no ticket and so no hints.
    if (visit !== undefined) {
      return;
    }
    setProgress((current) =>
      new Map(current).set(levelId, showNextHint(current.get(levelId) ?? TICKET_START)),
    );
    setTab("tickets");
    setTicketsView("ticket");
    setHintAsker("panel");
    if (!panelShown) {
      setPanelOpen(true);
      pendingFocus.current = "side-panel";
    }
  }, [levelId, visit, panelShown]);

  // F2 or its key hint brings the handbook to the front with the focus in its search field.
  const showHandbook = useCallback(() => {
    setTab("handbook");
    setPanelOpen(true);
    pendingFocus.current = "handbook-search";
  }, []);

  // F3 or its key hint switches the compact layout between the terminal and the side panel, and
  // the focus with it (ADR 0124).
  const toggleSidePanel = useCallback(() => {
    if (panelOpen) {
      setPanelOpen(false);
      pendingFocus.current = "terminal";
    } else {
      setPanelOpen(true);
      pendingFocus.current = "side-panel";
    }
  }, [panelOpen]);

  // A window that becomes compact shows the side panel if it has the focus, and the terminal
  // otherwise, so that the focus is never in the part that is covered.
  useLayoutEffect(() => {
    if (compact) {
      const active = document.activeElement;
      setPanelOpen(active !== null && sidePanelArea.current?.contains(active) === true);
    }
  }, [compact]);

  const searchHandbook = useCallback((query: string) => {
    setHandbookQuery(query);
    setOpenedEntry(undefined);
  }, []);

  const showHandbookList = useCallback(() => {
    setOpenedEntry(undefined);
  }, []);

  // A ticket or the inbox starts at the top of the panel; the ticket panel's own effects scroll
  // to a hint or the explanation after this.
  useLayoutEffect(() => {
    ticketsTop.current?.scrollIntoView({ block: "start" });
  }, [ticketsView, terminalKey]);

  // The focus goes to its target after a render that shows it. A render that started before the
  // change that set the target can commit first, with the target's panel still hidden, or still
  // covered in the compact layout; the target then waits for the next render instead of being
  // lost.
  useEffect(() => {
    if (
      pendingFocusTerminal.current !== undefined &&
      pendingFocusTerminal.current !== terminalKey
    ) {
      return;
    }
    const element = pendingFocusElement(pendingFocus.current);
    if (
      element === undefined ||
      element?.closest("[hidden], .game-screen__frame > [inert]") !== null
    ) {
      return;
    }
    pendingFocus.current = undefined;
    pendingFocusTerminal.current = undefined;
    element.focus();
  });

  /** The element that the pending focus target names, `null` while it is not rendered. */
  function pendingFocusElement(
    target: typeof pendingFocus.current,
  ): HTMLElement | null | undefined {
    switch (target) {
      case "terminal":
        return terminalInput.current;
      case "current-row":
        return currentRow.current;
      case "mail":
        return mailHeading.current;
      case "handbook-search":
        return handbookSearch.current;
      case "achievements":
        return achievementsHeading.current;
      case "level-row":
        return (
          sidePanelArea.current?.querySelector<HTMLElement>(
            `[data-level="${pendingFocusRow.current ?? ""}"]`,
          ) ?? null
        );
      case "side-panel":
        return (
          sidePanelArea.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]') ??
          null
        );
      case undefined:
        return undefined;
    }
  }

  const ticket = tickets.get(levelId);
  if (ticket === undefined) {
    throw new Error(`The content has no level "${levelId}".`);
  }
  const chapter = chapterOf(chapters, levelId);
  // Every chapter is a working day; the clock and the ground follow its progress (ADR 0150).
  const progressOfChapter = chapterProgress(chapter, solved);
  const clock = workdayClock(chapters.indexOf(chapter), progressOfChapter);
  const chapterTitle = texts.chapterTitle(chapter.id);
  const next = ticketProgress.solved
    ? nextTicketOffer(content, mode, solved, started, levelId, titles, texts.chapterTitle)
    : undefined;
  const ticketsPanel = (
    <div ref={ticketsTop} className="tickets-tab">
      {ticketsView === "inbox" ? (
        <InboxPanel
          chapters={inbox(chapters, mode, { started, solved })}
          titles={titles}
          current={visit === undefined ? levelId : PLAYGROUND_CURRENT}
          onOpen={openTicket}
          onOpenMap={openMap}
          onOpenPlayground={playgroundOpen ? openPlayground : undefined}
          currentRef={currentRow}
        />
      ) : visit !== undefined ? (
        <>
          <button type="button" className="back-button" onClick={showInbox}>
            <Icon name="ticket" />
            <InlineText text={texts.rich("inbox.back")} textKey="inbox.back" />
          </button>
          <PlaygroundPanel />
        </>
      ) : (
        <>
          <button type="button" className="back-button" onClick={showInbox}>
            <Icon name="ticket" />
            <InlineText text={texts.rich("inbox.back")} textKey="inbox.back" />
          </button>
          <TicketPanel
            key={levelId}
            texts={ticket}
            stepCount={stepCount}
            extraGoals={extraGoals}
            progress={ticketProgress}
            announceHint={hintAsker === "panel"}
            {...(sender === undefined ? {} : { sender })}
          />
          {ticketProgress.solved && <NextTicket next={next} onOpen={openTicket} />}
        </>
      )}
    </div>
  );

  // The keyboard is the main input (PRODUCT.md): when the screen appears, the terminal's input
  // line has the focus, and whenever the pause menu closes, the focus goes back to where it was.
  // The frame is inert while the menu is open, so this waits until it is not.
  useEffect(() => {
    if (paused) {
      return;
    }
    const target = focusBeforePause.current;
    focusBeforePause.current = null;
    if (focusPendingAfterMenu.current) {
      focusPendingAfterMenu.current = false;
      return;
    }
    if (target !== null && target !== document.body && target.isConnected) {
      target.focus();
    } else {
      terminalInput.current?.focus();
    }
  }, [paused]);

  // In the game, Esc opens the pause menu, F1 shows the next hint (ADR 0020), F2 the handbook and,
  // in the compact layout, F3 the side panel or the terminal (ADR 0124); while the menu is open,
  // it handles Esc and the game takes no keys. A held key acts once.
  useEffect(() => {
    if (paused) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat) {
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        openPauseMenu();
      } else if (event.key === "F1") {
        event.preventDefault();
        showHint();
      } else if (event.key === "F2") {
        event.preventDefault();
        showHandbook();
      } else if (event.key === "F3" && compact) {
        event.preventDefault();
        toggleSidePanel();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [paused, compact, openPauseMenu, showHint, showHandbook, toggleSidePanel]);

  return (
    <div className="game-screen">
      {/* As wide as the compact layout's limit, in cells that grow with the font size. */}
      <div ref={layoutProbe} className="game-screen__layout-probe" aria-hidden="true" />
      {/* While the pause menu is open, the frame takes neither focus nor clicks. */}
      <div
        ref={frame}
        className="game-screen__frame"
        data-layout={compact ? "compact" : "wide"}
        data-daylight={clock.daylight}
        inert={paused}
      >
        <header className="game-screen__top-bar">
          <h1 className="visually-hidden">
            <InlineText text={texts.rich("game.title")} textKey="game.title" />
          </h1>
          {visit === undefined ? (
            <GuideWords
              chapterTitle={chapterTitle}
              ticket={ticket}
              stepCount={stepCount}
              progress={ticketProgress}
            />
          ) : (
            <PlaygroundGuideWords chapterTitle={chapterTitle} />
          )}
          <DeskClock clock={clock} host={(visit ?? opened).terminal.session.shell.host} />
          <CareerBar rank={rank} chapterId={chapter.id} chapter={progressOfChapter} xp={xp} />
        </header>
        {/* The compact layout shows the side panel or the terminal; the other one is inert. The
            side panel in the terminal's place is the screen's main content. */}
        <div
          ref={sidePanelArea}
          id={sidePanelId}
          className="game-screen__side-panel"
          role={terminalShown ? "complementary" : "main"}
          aria-label={texts.plain("game.side-panel")}
          inert={!panelShown}
        >
          <SidePanel
            tickets={ticketsPanel}
            mail={
              <MailPanel
                mails={mails}
                delivered={rules.mail}
                views={mailViews}
                opened={openedMail}
                onOpen={openMail}
                onBack={showMailList}
                headingRef={mailHeading}
              />
            }
            handbook={
              <HandbookPanel
                commands={learned}
                views={handbookTexts}
                query={handbookQuery}
                onQuery={searchHandbook}
                opened={openedEntry}
                onOpen={setOpenedEntry}
                onBack={showHandbookList}
                searchRef={handbookSearch}
              />
            }
            dossier={
              <DossierPanel
                rank={rank}
                xp={xp}
                ticketsSolved={solved.size}
                achievements={content.achievements}
                unlocked={achievements}
                views={achievementViews}
                headingRef={achievementsHeading}
              />
            }
            unreadMails={unreadMailCount(mails)}
            selected={tab}
            onSelect={setTab}
          />
        </div>
        <main
          className="game-screen__terminal"
          aria-label={texts.plain("game.terminal")}
          inert={!terminalShown}
        >
          {/* Each ticket has a terminal of its own, which starts where the player left it; each
              visit to the playground starts a fresh one, which the game keeps nothing of. */}
          {visit === undefined ? (
            <Terminal
              key={terminalKey}
              ref={terminalInput}
              initialState={opened.terminal}
              onGameEvents={onGameEvents}
              onStateChange={onTerminalChange}
              hints={ticket.hints}
              hintsShown={ticketProgress.hintsShown}
            />
          ) : (
            <Terminal
              key={terminalKey}
              ref={terminalInput}
              initialState={visit.terminal}
              onGameEvents={ignoreGameEvents}
            />
          )}
        </main>
        <footer className="game-screen__footer">
          {/* The playground has no hints, so F1 does nothing there and has no key hint. */}
          {visit === undefined && (
            <button type="button" className="key-hint" aria-keyshortcuts="F1" onClick={showHint}>
              <kbd className="key-hint__key">
                <InlineText text={texts.rich("keys.f1")} textKey="keys.f1" />
              </kbd>{" "}
              <InlineText text={texts.rich("game.hint")} textKey="game.hint" />
            </button>
          )}
          <button type="button" className="key-hint" aria-keyshortcuts="F2" onClick={showHandbook}>
            <kbd className="key-hint__key">
              <InlineText text={texts.rich("keys.f2")} textKey="keys.f2" />
            </kbd>{" "}
            <InlineText text={texts.rich("game.handbook")} textKey="game.handbook" />
          </button>
          {compact && (
            <button
              type="button"
              className="key-hint"
              aria-keyshortcuts="F3"
              aria-controls={sidePanelId}
              aria-expanded={panelOpen}
              onClick={toggleSidePanel}
            >
              <kbd className="key-hint__key">
                <InlineText text={texts.rich("keys.f3")} textKey="keys.f3" />
              </kbd>{" "}
              <InlineText text={texts.rich("game.side-panel")} textKey="game.side-panel" />
            </button>
          )}
          {/* The terminal answers Tab itself, so its hint is no button (ADR 0096). */}
          <span className="key-hint key-hint--terminal">
            <kbd className="key-hint__key">
              <InlineText text={texts.rich("keys.tab")} textKey="keys.tab" />
            </kbd>{" "}
            <InlineText text={texts.rich("game.complete")} textKey="game.complete" />
          </span>
          <button
            ref={menuHint}
            type="button"
            className="key-hint"
            aria-keyshortcuts="Escape"
            onClick={() => {
              openPauseMenu();
            }}
          >
            <kbd className="key-hint__key">
              <InlineText text={texts.rich("keys.escape")} textKey="keys.escape" />
            </kbd>{" "}
            <InlineText text={texts.rich("game.menu")} textKey="game.menu" />
          </button>
          {/* An alert, so that the player hears it at once; it stays until a save works again. */}
          <p className="save-warning" role="alert">
            {saveFailed && (
              <>
                <Icon name="incident" />
                <InlineText text={texts.rich("game.not-saved")} textKey="game.not-saved" />
              </>
            )}
          </p>
        </footer>
        {companion !== undefined && (
          <PenguinCompanion key={companion.number} number={companion.number} count={HINT_COUNT} />
        )}
        <Toasts
          ref={toastArea}
          toasts={toasts}
          mailViews={mailViews}
          achievementViews={achievementViews}
          paused={paused}
          onOpen={openToast}
          onDismiss={dismissToast}
        />
      </div>
      {menu === "pause" && (
        <PauseMenu
          onContinue={closePauseMenu}
          onSettings={openSettings}
          onHandbook={openHandbookFromMenu}
          onMainMenu={onMainMenu}
          focusedEntry={pauseFocus}
        />
      )}
      {menu === "settings" && settingsDialog(closeSettings)}
      {menu === "map" && (
        <ChapterMap
          floors={floors}
          current={chapter.id}
          onChoose={chooseFloor}
          onClose={closeMap}
        />
      )}
      {menu === "promotion" && promotedTo !== undefined && (
        <PromotionCard rank={promotedTo} userName={userName} onContinue={closePromotion} />
      )}
    </div>
  );
}

/**
 * The ticket the game offers after the solved level `levelId` (ADR 0099), with the title of the
 * chapter that solving it opened, or `undefined` when every open ticket is solved.
 */
function nextTicketOffer(
  content: Content,
  mode: GameMode,
  solved: ReadonlySet<string>,
  started: ReadonlySet<string>,
  levelId: string,
  titles: ReadonlyMap<string, readonly RichTextInline[]>,
  chapterTitle: (chapterId: string) => readonly RichTextInline[],
): NextTicketOffer | undefined {
  const { chapters } = content;
  const next = nextTicket(chapters, mode, solved, levelId);
  if (next === undefined) {
    return undefined;
  }
  const solvedBefore = new Set(solved);
  solvedBefore.delete(levelId);
  const offer = {
    ticket: { levelId: next, state: ticketState({ started, solved }, next) },
    title: titleOf(titles, next),
  };
  return isTicketOpen(chapters, mode, solvedBefore, next)
    ? offer
    : { ...offer, openedChapter: chapterTitle(chapterOf(chapters, next).id) };
}

/**
 * The top bar's guide words (DESIGN.md): the chapter's title, the ticket's title and the step the
 * player works on, or that the ticket is solved. The ticket panel announces changes, so these are
 * not live.
 */
function GuideWords({
  chapterTitle,
  ticket,
  stepCount,
  progress,
}: {
  readonly chapterTitle: readonly RichTextInline[];
  readonly ticket: TicketTexts;
  readonly stepCount: number;
  readonly progress: TicketProgress;
}) {
  const texts = useTexts();
  const position = stepPosition(progress, stepCount);
  return (
    <p className="guide-words">
      <span className="guide-words__chapter">
        <Inlines inlines={chapterTitle} />
      </span>
      <span className="guide-words__ticket">
        <Inlines inlines={ticket.title} />
      </span>
      {position !== undefined && (
        <span className="guide-words__state">
          <InlineText
            text={texts.rich("ticket.step", { current: position.current, count: position.count })}
            textKey="ticket.step"
          />
        </span>
      )}
      {progress.solved && (
        <span className="guide-words__state guide-words__state--solved">
          <Icon name="solved" />
          <InlineText text={texts.rich("ticket.solved")} textKey="ticket.solved" />
        </span>
      )}
    </p>
  );
}

/**
 * The top bar's guide words during a visit to the playground: the chapter's title, as the working
 * day goes on, and the playground's title in place of a ticket's (ADR 0166).
 */
function PlaygroundGuideWords({
  chapterTitle,
}: {
  readonly chapterTitle: readonly RichTextInline[];
}) {
  const texts = useTexts();
  return (
    <p className="guide-words">
      <span className="guide-words__chapter">
        <Inlines inlines={chapterTitle} />
      </span>
      <span className="guide-words__ticket">
        <Inlines inlines={paragraphOf(texts.playgroundText("title"), "playground.title")} />
      </span>
    </p>
  );
}
