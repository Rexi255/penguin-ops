// The developer bench (ROADMAP M3.16, ADR 0015, ADR 0127): the screen of the hidden developer mode
// for reviews of levels. It plays any level of the content from any of its steps, in either
// language and as either reference player, without a save game and without the rules of a game
// mode. Its controls jump to a level or step, switch the language during the ticket, play a
// reference solution in the terminal and show the ticket's next hint; next to the ticket and the
// terminal, it shows the state of every check rule of the level after every input
// (`inspectRules`, ADR 0079).
//
// Only developers see this screen, never players: the desktop turns the developer mode on only in
// a build that is not packaged and was started with `--developer-mode`. Its own labels are
// therefore English and not in the UI catalogs; the ticket and the terminal speak the chosen
// language, as in the game (ADR 0127).

import {
  type Content,
  LANGUAGE_NAMES,
  MANDATORY_LANGUAGES,
  type MandatoryLanguage,
} from "@penguin-ops/content";
import {
  GAME_START_TIME,
  type GameEvent,
  inspectRules,
  type LevelRuleStates,
  type RuleState,
  type StepStatus,
} from "@penguin-ops/gameplay";
import {
  type ChangeEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";

import { Terminal } from "../terminal/terminal";
import { DEFAULT_COLUMNS } from "../terminal/terminal-keys";
import { levelSessionOf, type TerminalState } from "../terminal/terminal-model";
import { TextsProvider } from "../texts/texts-context";
import { createTexts } from "../texts/ui-texts";
import { TicketPanel } from "../tickets/ticket-panel";
import { applyGameEvents, showNextHint } from "../tickets/ticket-progress";
import { ticketTexts } from "../tickets/ticket-texts";
import {
  BENCH_PLAYERS,
  type BenchChoice,
  type BenchTicket,
  playSolution,
  solutionNumbers,
  startBenchTicket,
  switchBenchLanguage,
} from "./developer-bench";
import { ruleText } from "./rule-text";

export interface DeveloperScreenProps {
  /** The loaded content: every level of it can be played. */
  readonly content: Content;
  /** The language the bench starts in: the game's language. */
  readonly language: MandatoryLanguage;
  /** Returns to the start screen. */
  readonly onBack: () => void;
}

/** The value of the step select that starts the level from the beginning. */
const FROM_THE_BEGINNING = "";

/** The first level of the first chapter. Throws if the content has none. */
function firstLevel(content: Content): string {
  const levelId = content.chapters[0]?.levels[0];
  if (levelId === undefined) {
    throw new Error("The content has no level to play.");
  }
  return levelId;
}

function isLanguage(value: string): value is MandatoryLanguage {
  return (MANDATORY_LANGUAGES as readonly string[]).includes(value);
}

export function DeveloperScreen({ content, language, onBack }: DeveloperScreenProps) {
  const [ticket, setTicket] = useState<BenchTicket>(() =>
    startBenchTicket(
      content,
      { levelId: firstLevel(content), step: undefined, language, player: BENCH_PLAYERS[0] },
      GAME_START_TIME,
    ),
  );
  // Each ticket on the bench gets a terminal of its own, which starts with `ticket.terminal`.
  const [run, setRun] = useState(0);
  // The terminal's latest state, for the rules and for what the controls do next.
  const [terminal, setTerminal] = useState<TerminalState>(ticket.terminal);
  const latestTerminal = useRef(terminal);
  const [solution, setSolution] = useState(1);
  const terminalInput = useRef<HTMLTextAreaElement>(null);
  const idPrefix = useId();
  const { choice, level, progress } = ticket;

  const texts = useMemo(
    () => createTexts(content.uiCatalogs, choice.language),
    [content.uiCatalogs, choice.language],
  );
  const ticketView = useMemo(
    () => ticketTexts(content, choice.levelId, choice.language),
    [content, choice.levelId, choice.language],
  );
  const rules = useMemo(
    () => inspectRules(levelSessionOf(terminal), terminal.output, terminal.gameOutput),
    [terminal],
  );

  /** Puts `next` on the bench with a new terminal, which gets the focus. */
  const show = useCallback((next: BenchTicket) => {
    latestTerminal.current = next.terminal;
    setTicket(next);
    setTerminal(next.terminal);
    setRun((current) => current + 1);
  }, []);

  // The terminal has the focus when the bench appears and after every control that changes it.
  useEffect(() => {
    terminalInput.current?.focus();
  }, [run]);

  const restart = useCallback(
    (changes: Partial<BenchChoice>) => {
      show(startBenchTicket(content, { ...choice, ...changes }, GAME_START_TIME));
    },
    [content, choice, show],
  );

  const onLevel = (event: ChangeEvent<HTMLSelectElement>) => {
    setSolution(1);
    restart({ levelId: event.target.value, step: undefined });
  };
  const onStep = (event: ChangeEvent<HTMLSelectElement>) => {
    const { value } = event.target;
    restart({ step: value === FROM_THE_BEGINNING ? undefined : value });
  };
  const onPlayer = (event: ChangeEvent<HTMLSelectElement>) => {
    restart({ player: event.target.value });
  };
  const onLanguage = (event: ChangeEvent<HTMLSelectElement>) => {
    const { value } = event.target;
    if (isLanguage(value)) {
      show(switchBenchLanguage(content, ticket, latestTerminal.current, value));
    }
  };
  const onAutoPlay = () => {
    // The terminal component keeps its width to itself; a solution is played at 80 columns.
    show(playSolution(ticket, latestTerminal.current, solution, DEFAULT_COLUMNS));
  };
  const onNextHint = () => {
    setTicket((current) => ({ ...current, progress: showNextHint(current.progress) }));
  };

  const onGameEvents = useCallback((events: readonly GameEvent[]) => {
    setTicket((current) => ({ ...current, progress: applyGameEvents(current.progress, events) }));
  }, []);
  const onTerminalChange = useCallback((state: TerminalState) => {
    latestTerminal.current = state;
    setTerminal(state);
  }, []);

  const field = (name: string) => `${idPrefix}-${name}`;
  return (
    <div className="developer-screen">
      <header className="developer-screen__controls">
        <h1 className="developer-screen__title">Developer mode</h1>
        <Choice id={field("level")} label="Level" value={choice.levelId} onChange={onLevel}>
          {content.chapters.map((chapter) => (
            <optgroup key={chapter.id} label={chapter.id}>
              {chapter.levels.map((levelId) => (
                <option key={levelId} value={levelId}>
                  {levelId}
                </option>
              ))}
            </optgroup>
          ))}
        </Choice>
        <Choice
          id={field("step")}
          label="Step"
          value={choice.step ?? FROM_THE_BEGINNING}
          onChange={onStep}
          disabled={level.steps === undefined}
        >
          <option value={FROM_THE_BEGINNING}>from the beginning</option>
          {(level.steps ?? []).map((step) => (
            <option key={step.id} value={step.id}>
              {step.id}
            </option>
          ))}
        </Choice>
        <Choice
          id={field("language")}
          label="Language"
          value={choice.language}
          onChange={onLanguage}
        >
          {MANDATORY_LANGUAGES.map((code) => (
            <option key={code} value={code}>
              {LANGUAGE_NAMES[code]}
            </option>
          ))}
        </Choice>
        <Choice id={field("player")} label="Player" value={choice.player} onChange={onPlayer}>
          {BENCH_PLAYERS.map((player) => (
            <option key={player} value={player}>
              {player}
            </option>
          ))}
        </Choice>
        <button
          type="button"
          className="button"
          onClick={() => {
            restart({});
          }}
        >
          Restart
        </button>
        <Choice
          id={field("solution")}
          label="Solution"
          value={solution}
          onChange={(event) => {
            setSolution(Number(event.target.value));
          }}
        >
          {solutionNumbers(level).map((number) => (
            <option key={number} value={number}>
              {number}
            </option>
          ))}
        </Choice>
        <button type="button" className="button" onClick={onAutoPlay}>
          Auto-play
        </button>
        <button type="button" className="button" onClick={onNextHint}>
          Next hint
        </button>
        <button type="button" className="button developer-screen__back" onClick={onBack}>
          Main menu
        </button>
      </header>
      <div className="developer-screen__body">
        <TextsProvider texts={texts}>
          <section className="developer-screen__ticket" aria-label="Ticket">
            <TicketPanel
              key={`${choice.levelId}-${String(run)}`}
              texts={ticketView}
              stepCount={level.steps?.length ?? 0}
              extraGoals={level.extraGoals}
              progress={progress}
              announceHint={true}
              {...(level.sender === undefined ? {} : { sender: level.sender })}
            />
          </section>
          <main className="developer-screen__terminal" aria-label="Terminal">
            <Terminal
              key={run}
              ref={terminalInput}
              initialState={ticket.terminal}
              onGameEvents={onGameEvents}
              onStateChange={onTerminalChange}
              hints={ticketView.hints}
              hintsShown={progress.hintsShown}
            />
          </main>
        </TextsProvider>
        <RulesPanel rules={rules} output={terminal.output} />
      </div>
    </div>
  );
}

/** A select with its label. */
function Choice({
  id,
  label,
  value,
  onChange,
  disabled = false,
  children,
}: {
  readonly id: string;
  readonly label: string;
  readonly value: string | number;
  readonly onChange: (event: ChangeEvent<HTMLSelectElement>) => void;
  readonly disabled?: boolean;
  readonly children: ReactNode;
}) {
  return (
    <div className="developer-field">
      <label className="developer-field__label" htmlFor={id}>
        {label}
      </label>
      <select
        id={id}
        className="developer-field__select"
        value={value}
        onChange={onChange}
        disabled={disabled}
      >
        {children}
      </select>
    </div>
  );
}

/** The state of every rule of the level and the output the rules saw. */
function RulesPanel({
  rules,
  output,
}: {
  readonly rules: LevelRuleStates;
  readonly output: string;
}) {
  return (
    <section className="developer-screen__rules" aria-label="Rules">
      <h2 className="developer-rules__heading">Rules</h2>
      <p className="developer-rules__solved">Ticket: {rules.solved ? "solved" : "not solved"}</p>
      {rules.goal !== undefined && (
        <>
          <h3 className="developer-rules__heading">Goal</h3>
          <RuleTree state={rules.goal} />
        </>
      )}
      {rules.steps.length > 0 && (
        <>
          <h3 className="developer-rules__heading">Steps</h3>
          <ol className="developer-rules__list">
            {rules.steps.map((step) => (
              <li key={step.id}>
                <p className="developer-rules__name">
                  <code>{step.id}</code>: {stepStatusText(step.status)}
                </p>
                <RuleTree state={step.goal} />
              </li>
            ))}
          </ol>
        </>
      )}
      <h3 className="developer-rules__heading">Tips</h3>
      {rules.tips.length === 0 ? (
        <p className="developer-rules__none">none</p>
      ) : (
        <ol className="developer-rules__list">
          {rules.tips.map((tip, index) => (
            <li key={index}>
              <p className="developer-rules__name">
                <code>{tip.say}</code>: {tip.shown ? "shown" : "not shown"}
              </p>
              <RuleTree state={tip.when} />
            </li>
          ))}
        </ol>
      )}
      <h3 className="developer-rules__heading">Extra goals</h3>
      {rules.extraGoals.length === 0 ? (
        <p className="developer-rules__none">none</p>
      ) : (
        <ol className="developer-rules__list">
          {rules.extraGoals.map((goal) => (
            <li key={goal.id}>
              <p className="developer-rules__name">
                <code>{goal.id}</code> ({goal.xp} XP): {goal.reached ? "reached" : "not reached"}
              </p>
              <RuleTree state={goal.when} />
            </li>
          ))}
        </ol>
      )}
      <div className="developer-rules__last-output">
        <h3 className="developer-rules__heading">Output of the last input</h3>
        {output === "" ? (
          <p className="developer-rules__none">none</p>
        ) : (
          <pre className="developer-rules__output">{output}</pre>
        )}
      </div>
    </section>
  );
}

function stepStatusText(status: StepStatus): string {
  switch (status) {
    case "completed":
      return "completed";
    case "current":
      return "current";
    case "waiting":
      return "waiting";
  }
}

/** A rule and whether it holds now, with the rules inside `all`, `any` and `not` below it. */
function RuleTree({ state }: { readonly state: RuleState }) {
  return (
    <ul className="developer-rules__tree">
      <RuleItem state={state} />
    </ul>
  );
}

function RuleItem({ state }: { readonly state: RuleState }) {
  return (
    <li className="developer-rule" data-holds={state.holds}>
      <span className="developer-rule__state">{state.holds ? "holds" : "fails"}</span>{" "}
      <code>{ruleText(state.rule)}</code>
      {state.parts.length > 0 && (
        <ul className="developer-rules__tree">
          {state.parts.map((part, index) => (
            <RuleItem key={index} state={part} />
          ))}
        </ul>
      )}
    </li>
  );
}
