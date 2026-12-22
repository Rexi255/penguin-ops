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
//
// The button "Start again" next to the way back to the inbox starts the open ticket again after a
// question (ADR 0182): its world and a new terminal go back to the last completed step, as after
// loading the game, and what the player reached stays.
//
// Each concern lives in a hook or component of its own in `./game/` (ADR 0175); the game screen
// keeps the tickets' progress, the open ticket and its terminals, the playground's visits, the
// tabs and the compact layout, and the markup of the frame.

import type { Content, ExtraGoal } from "@penguin-ops/content";
import { createGameClock } from "@penguin-ops/engine";
import {
  chapterMap,
  chapterOf,
  chapterProgress,
  gameXp,
  type GameEvent,
  inbox,
  isPlaygroundOpen,
  isTicketOpen,
  learnedCommands,
  levelSetup,
  type MapFloor,
  modeRules,
  newTicketRecord,
  playgroundSetup,
  mayUseSudo,
  rankOf,
  resumeTicket,
  type SaveGame,
  startPlayground,
  type TicketRecord,
  unreadMailCount,
  workdayClock,
  workdayTime,
} from "@penguin-ops/gameplay";
import {
  type ReactNode,
  useCallback,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { CareerBar } from "../career/career-bar";
import { ChapterMap } from "../career/chapter-map";
import { PenguinCompanion } from "../companion/penguin-companion";
import { DeskClock } from "../career/desk-clock";
import { DossierPanel } from "../career/dossier-panel";
import { PromotionCard } from "../career/promotion-card";
import { HandbookPanel } from "../handbook/handbook-panel";
import { handbookViews } from "../handbook/handbook-texts";
import { Icon } from "../icons/icon";
import { MailPanel } from "../mail/mail-panel";
import { mailKey } from "../mail/mail-texts";
import { useSounds } from "../sounds/sounds-context";
import { Terminal } from "../terminal/terminal";
import { createTerminal, type TerminalState } from "../terminal/terminal-model";
import { InlineText } from "../texts/inline-text";
import { useTexts } from "../texts/texts-context";
import { InboxPanel, PLAYGROUND_CURRENT } from "../tickets/inbox-panel";
import { NextTicket } from "../tickets/next-ticket";
import { PlaygroundPanel } from "../tickets/playground-panel";
import { TicketPanel } from "../tickets/ticket-panel";
import {
  applyGameEvents,
  HINT_COUNT,
  progressFromRecord,
  restartProgress,
  showNextHint,
  TICKET_START,
  type TicketProgress,
  ticketRecordOf,
} from "../tickets/ticket-progress";
import { ticketTexts } from "../tickets/ticket-texts";
import { addToasts, removeToast, type Toast, Toasts } from "../toasts/toasts";
import { useCompactLayout } from "./compact-layout";
import { ConfirmDialog } from "./confirm-dialog";
import { GameFooter } from "./game/game-footer";
import { GuideWords, PlaygroundGuideWords } from "./game/guide-words";
import { nextTicketOffer } from "./game/next-ticket-offer";
import { useAchievements } from "./game/use-achievements";
import { useArrivalToasts } from "./game/use-arrival-toasts";
import { useCompanion } from "./game/use-companion";
import { useFocusAfterMenu, useGameMenu } from "./game/use-game-menu";
import { useGameKeys } from "./game/use-game-keys";
import { type GameProgress, useGameReport } from "./game/use-game-report";
import { useMail } from "./game/use-mail";
import { type FocusTarget, usePendingFocus } from "./game/use-pending-focus";
import { usePromotion } from "./game/use-promotion";
import { useTicketSound } from "./game/use-ticket-sound";
import { PauseMenu } from "./pause-menu";
import { SidePanel, type SidePanelTab } from "./side-panel";

export type { GameProgress };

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
  /** How often the player started a ticket again (ADR 0182), so each start gets a new terminal. */
  readonly restarts: number;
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

/** The key of the terminal of the ticket `levelId` after `restarts` restarts. */
function ticketTerminalKey(levelId: string, restarts: number): string {
  return `${levelId}-${String(restarts)}`;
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

/** Whether a player who solved the tickets `solved` may use `sudo` (ADR 0188). */
function usesSudo(content: Content, solved: ReadonlySet<string>): boolean {
  return mayUseSudo(content.ranks, rankOf(content, solved));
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
  const menu = useGameMenu();
  const { paused } = menu;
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
  // The rank that the solved tickets give decides whether the player may use `sudo` (ADR 0188).
  const resumeTerminal = useCallback(
    (record: TicketRecord, solvedTickets: ReadonlySet<string>) => {
      const clock = createGameClock(gameTime.current);
      const setup = levelSetup(
        content,
        record.level,
        language,
        userName,
        usesSudo(content, solvedTickets),
      );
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
    return { levelId: record.level, restarts: 0, terminal: resumeTerminal(record, solvedBefore) };
  });
  // The visit to the playground while the player is there, in place of the ticket (ADR 0166).
  const [visit, setVisit] = useState<PlaygroundVisit | undefined>(undefined);
  const visits = useRef(0);
  // The latest terminal of every ticket the player opened, to go on there when they come back.
  const terminals = useRef(new Map<string, TerminalState>());
  // The toasts over the terminal, oldest first (ADR 0116).
  const [toasts, setToasts] = useState<readonly Toast[]>([]);
  const toastArea = useRef<HTMLElement>(null);
  const mailHeading = useRef<HTMLHeadingElement>(null);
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

  const levelId = opened.levelId;
  const ticketProgress = progress.get(levelId) ?? TICKET_START;
  // Each ticket and each visit to the playground has a terminal of its own.
  const terminalKey =
    visit === undefined
      ? ticketTerminalKey(levelId, opened.restarts)
      : `${PLAYGROUND_CURRENT}-${String(visit.number)}`;
  // The hooks below with effects run them in this order, which matters (ADR 0175): the ticket's
  // sound is decided before a new mail or achievement chooses its own, and toasts arrive as
  // promotion, mail, achievement. Keep a new effect in its place in this order.
  const companion = useCompanion(levelId, ticketProgress.hintsShown);
  const level = content.levels.get(levelId);
  const stepCount = level?.steps?.length ?? 0;
  const extraGoals = level?.extraGoals ?? NO_EXTRA_GOALS;
  const sender = level?.sender;
  const started = useMemo(() => new Set(progress.keys()), [progress]);
  const solved = useMemo(() => levelsWhere(progress, (entry) => entry.solved), [progress]);
  const playgroundOpen = isPlaygroundOpen(chapters, mode, solved);
  const floors = useMemo(() => chapterMap(chapters, mode, solved), [chapters, mode, solved]);
  const rank = useMemo(() => rankOf(content, solved), [content, solved]);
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
  const changeSounded = useTicketSound(levelId, ticketProgress, playSound);

  // A rank that rises is a promotion (ADR 0120): Story mode shows its card over the game, with
  // the focus coming back to where it was; Sandbox mode, without story scenes, a toast
  // (ADR 0121).
  const showPromotionToast = useCallback((promoted: string) => {
    setToasts((current) => addToasts(current, [{ kind: "promotion", key: promoted }]));
  }, []);
  usePromotion(content.ranks, rank, rules.promotion, menu.showPromotion, showPromotionToast);

  // Mails and achievements are stamped with the time that the clock in the top bar shows.
  const stampTime = workdayTime(chapters, levelId, solved);
  const mail = useMail(content, language, save.mails, rules.mail, progress, stampTime);
  const achievements = useAchievements(content, texts, save, progress, stampTime);
  const reportGameTime = useGameReport(
    content,
    gameTime,
    {
      levelId,
      progress,
      mails: mail.mails,
      commandsUsed: achievements.commandsUsed,
      achievements: achievements.unlocked,
    },
    onProgress,
  );

  // A mail that arrives while the player plays shows a toast and plays the notification, and an
  // achievement unlocked then the rising figure, unless the change that brought it already played
  // the ticket's sound (ADR 0116, ADR 0119). A toast never takes the focus.
  const mailKeys = useMemo(
    () => mail.mails.map((record) => mailKey(record.level, record.mail)),
    [mail.mails],
  );
  const showMailToasts = useCallback(
    (arrived: readonly string[]) => {
      setToasts((current) =>
        addToasts(
          current,
          arrived.map((key) => ({ kind: "mail", key })),
        ),
      );
      if (!changeSounded()) {
        playSound("notification");
      }
    },
    [changeSounded, playSound],
  );
  useArrivalToasts(
    mailKeys,
    save.mails.map((record) => mailKey(record.level, record.mail)),
    showMailToasts,
  );
  const achievementIds = useMemo(
    () => achievements.unlocked.map((record) => record.id),
    [achievements.unlocked],
  );
  const showAchievementToasts = useCallback(
    (unlocked: readonly string[]) => {
      setToasts((current) =>
        addToasts(
          current,
          unlocked.map((key) => ({ kind: "achievement", key })),
        ),
      );
      if (!changeSounded()) {
        playSound("goal");
      }
    },
    [changeSounded, playSound],
  );
  useArrivalToasts(
    achievementIds,
    save.achievements.map((record) => record.id),
    showAchievementToasts,
  );

  // A window that becomes compact shows the side panel if it has the focus, and the terminal
  // otherwise, so that the focus is never in the part that is covered.
  useLayoutEffect(() => {
    if (compact) {
      const active = document.activeElement;
      setPanelOpen(active !== null && sidePanelArea.current?.contains(active) === true);
    }
  }, [compact]);

  // A ticket or the inbox starts at the top of the panel; the ticket panel's own effects scroll
  // to a hint or the explanation after this.
  useLayoutEffect(() => {
    ticketsTop.current?.scrollIntoView({ block: "start" });
  }, [ticketsView, terminalKey]);

  /** The element of a focus target, `null` while it is not rendered. */
  const focusTargetElement = (target: FocusTarget, row: string | undefined): HTMLElement | null => {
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
          sidePanelArea.current?.querySelector<HTMLElement>(`[data-level="${row ?? ""}"]`) ?? null
        );
      case "side-panel":
        return (
          sidePanelArea.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]') ??
          null
        );
    }
  };
  const focusAfterRender = usePendingFocus(terminalKey, focusTargetElement);
  // The keyboard is the main input (PRODUCT.md): when the screen appears, the terminal's input
  // line has the focus, and whenever a menu closes, the focus goes back to where it was.
  useFocusAfterMenu(menu, terminalInput);

  // An open floor leads to its chapter in the inbox, with the focus on the floor's next ticket.
  const chooseFloor = useCallback(
    (floor: MapFloor) => {
      setTab("tickets");
      setTicketsView("inbox");
      setPanelOpen(true);
      focusAfterRender("level-row", { row: floor.next });
      menu.closeForPendingFocus();
    },
    [focusAfterRender, menu.closeForPendingFocus],
  );

  // The pause menu's Handbook entry returns to the game with the focus in the handbook's search
  // field, where the focus goes back when the menu closes.
  const openHandbookFromMenu = useCallback(() => {
    setTab("handbook");
    setPanelOpen(true);
    menu.closeFocusing(handbookSearch.current);
  }, [menu.closeFocusing]);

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

  const { addCommands } = achievements;
  const onTerminalChange = useCallback(
    (state: TerminalState) => {
      terminals.current.set(levelId, state);
      addCommands(state.session.commandsUsed);
      if (state.time > gameTime.current) {
        gameTime.current = state.time;
        reportGameTime();
      }
    },
    [levelId, addCommands, reportGameTime],
  );

  // Opening a mail shows it, marks it read and removes its toast.
  const { open: openMailRecord } = mail;
  const openMail = useCallback(
    (level: string, mailId: string) => {
      openMailRecord(level, mailId);
      setToasts((current) => removeToast(current, { kind: "mail", key: mailKey(level, mailId) }));
    },
    [openMailRecord],
  );

  // A toast that goes away while it has the focus gives it to the terminal, or to the side panel
  // that the compact layout shows in the terminal's place.
  const dismissToast = useCallback(
    (toast: Toast) => {
      const active = document.activeElement;
      if (active !== null && toastArea.current?.contains(active) === true) {
        focusAfterRender(terminalShown ? "terminal" : "side-panel");
      }
      setToasts((current) => removeToast(current, toast));
    },
    [terminalShown, focusAfterRender],
  );

  // A toast of a mail opens it in the Mail tab and gives the mail's heading the focus; a toast of
  // an achievement opens the Dossier tab with the focus on the achievements' heading.
  const { mails } = mail;
  const openToast = useCallback(
    (toast: Toast) => {
      switch (toast.kind) {
        case "mail": {
          const record = mails.find((entry) => mailKey(entry.level, entry.mail) === toast.key);
          if (record === undefined) {
            throw new Error(`The mail "${toast.key}" of the toast was not delivered.`);
          }
          openMail(record.level, record.mail);
          setTab("mail");
          setPanelOpen(true);
          focusAfterRender("mail");
          break;
        }
        case "achievement":
        case "promotion":
          setToasts((current) => removeToast(current, toast));
          setTab("dossier");
          setPanelOpen(true);
          focusAfterRender("achievements");
          break;
      }
    },
    [mails, openMail, focusAfterRender],
  );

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
                solved,
              )
            : { ...kept, time: Math.max(kept.time, gameTime.current) };
        setOpened({ levelId: id, restarts: opened.restarts, terminal });
        setVisit(undefined);
        setProgress((current) =>
          current.has(id) ? current : new Map(current).set(id, TICKET_START),
        );
      }
      setTicketsView("ticket");
      // The player plays the ticket in the terminal, which the compact layout shows again.
      setPanelOpen(false);
      focusAfterRender("terminal", { terminal: ticketTerminalKey(id, opened.restarts) });
    },
    [levelId, visit, opened, progress, content, solved, resumeTerminal, focusAfterRender],
  );

  // Starting the ticket again resumes it like a loaded game does (ADR 0182): at its last completed
  // step, in a new terminal with the focus, at the game time.
  const restartTicket = useCallback(() => {
    const restarted = restartProgress(levelOf(content, levelId), ticketProgress);
    const terminal = resumeTerminal(ticketRecordOf(levelOf(content, levelId), restarted), solved);
    const restarts = opened.restarts + 1;
    terminals.current.set(levelId, terminal);
    setOpened({ levelId, restarts, terminal });
    setProgress((current) => new Map(current).set(levelId, restarted));
    setPanelOpen(false);
    focusAfterRender("terminal", { terminal: ticketTerminalKey(levelId, restarts) });
    menu.closeForPendingFocus();
  }, [
    content,
    levelId,
    ticketProgress,
    opened.restarts,
    resumeTerminal,
    focusAfterRender,
    menu.closeForPendingFocus,
  ]);

  // Opening the playground starts a fresh visit at the game time (ADR 0166); the ticket's terminal
  // is kept, to go on there when the player opens the ticket again. The visit's own time runs on
  // only in its terminal.
  const openPlayground = useCallback(() => {
    if (!terminals.current.has(levelId)) {
      terminals.current.set(levelId, opened.terminal);
    }
    const clock = createGameClock(gameTime.current);
    const session = startPlayground(
      playgroundSetup(content, userName, usesSudo(content, solved)),
      clock,
    );
    visits.current += 1;
    setVisit({ number: visits.current, terminal: createTerminal(session, clock.now()) });
    setTicketsView("ticket");
    setPanelOpen(false);
    focusAfterRender("terminal", {
      terminal: `${PLAYGROUND_CURRENT}-${String(visits.current)}`,
    });
  }, [levelId, opened.terminal, content, userName, solved, focusAfterRender]);

  const showInbox = useCallback(() => {
    setTicketsView("inbox");
    focusAfterRender("current-row");
  }, [focusAfterRender]);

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
      focusAfterRender("side-panel");
    }
  }, [levelId, visit, panelShown, focusAfterRender]);

  // F2 or its key hint brings the handbook to the front with the focus in its search field.
  const showHandbook = useCallback(() => {
    setTab("handbook");
    setPanelOpen(true);
    focusAfterRender("handbook-search");
  }, [focusAfterRender]);

  // F3 or its key hint switches the compact layout between the terminal and the side panel, and
  // the focus with it (ADR 0124).
  const toggleSidePanel = useCallback(() => {
    if (panelOpen) {
      setPanelOpen(false);
      focusAfterRender("terminal");
    } else {
      setPanelOpen(true);
      focusAfterRender("side-panel");
    }
  }, [panelOpen, focusAfterRender]);

  const searchHandbook = useCallback((query: string) => {
    setHandbookQuery(query);
    setOpenedEntry(undefined);
  }, []);

  const showHandbookList = useCallback(() => {
    setOpenedEntry(undefined);
  }, []);

  // In the game, Esc opens the pause menu, F1 shows the next hint (ADR 0020), F2 the handbook and,
  // in the compact layout, F3 the side panel or the terminal (ADR 0124); while a menu is open,
  // it handles Esc and the game takes no keys.
  useGameKeys(
    !paused,
    menu.openPause,
    showHint,
    showHandbook,
    compact ? toggleSidePanel : undefined,
  );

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
          onOpenMap={menu.openMap}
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
          <div className="tickets-tab__actions">
            <button type="button" className="back-button" onClick={showInbox}>
              <Icon name="ticket" />
              <InlineText text={texts.rich("inbox.back")} textKey="inbox.back" />
            </button>
            <button type="button" className="restart-button" onClick={menu.openRestart}>
              <InlineText text={texts.rich("ticket.restart")} textKey="ticket.restart" />
            </button>
          </div>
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
                mails={mail.mails}
                delivered={rules.mail}
                views={mail.views}
                opened={mail.opened}
                onOpen={openMail}
                onBack={mail.showList}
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
                unlocked={achievements.unlocked}
                views={achievements.views}
                headingRef={achievementsHeading}
              />
            }
            unreadMails={unreadMailCount(mail.mails)}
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
        <GameFooter
          onHint={visit === undefined ? showHint : undefined}
          onHandbook={showHandbook}
          sidePanel={
            compact ? { id: sidePanelId, open: panelOpen, onToggle: toggleSidePanel } : undefined
          }
          onMenu={menu.openPause}
          saveFailed={saveFailed}
        />
        {companion !== undefined && (
          <PenguinCompanion key={companion.number} number={companion.number} count={HINT_COUNT} />
        )}
        <Toasts
          ref={toastArea}
          toasts={toasts}
          mailViews={mail.views}
          achievementViews={achievements.views}
          paused={paused}
          onOpen={openToast}
          onDismiss={dismissToast}
        />
      </div>
      {menu.kind === "pause" && (
        <PauseMenu
          onContinue={menu.close}
          onSettings={menu.openSettings}
          onHandbook={openHandbookFromMenu}
          onMainMenu={onMainMenu}
          focusedEntry={menu.pauseFocus}
        />
      )}
      {menu.kind === "settings" && settingsDialog(menu.closeSettings)}
      {menu.kind === "restart" && (
        <ConfirmDialog
          title={
            <InlineText text={texts.rich("ticket.restart-title")} textKey="ticket.restart-title" />
          }
          text={
            <InlineText text={texts.rich("ticket.restart-text")} textKey="ticket.restart-text" />
          }
          confirmLabel={<InlineText text={texts.rich("ticket.restart")} textKey="ticket.restart" />}
          cancelLabel={
            <InlineText
              text={texts.rich("ticket.restart-cancel")}
              textKey="ticket.restart-cancel"
            />
          }
          onConfirm={restartTicket}
          onCancel={menu.close}
        />
      )}
      {menu.kind === "map" && (
        <ChapterMap
          floors={floors}
          current={chapter.id}
          onChoose={chooseFloor}
          onClose={menu.close}
        />
      )}
      {menu.kind === "promotion" && menu.promotedTo !== undefined && (
        <PromotionCard rank={menu.promotedTo} userName={userName} onContinue={menu.close} />
      )}
    </div>
  );
}
