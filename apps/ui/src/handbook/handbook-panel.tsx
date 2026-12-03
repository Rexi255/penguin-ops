// The handbook panel of the side panel's Handbook tab (ROADMAP M3.11c, ADR 0117): a search field
// above the commands the player has learned, in the handbook's order, each a row with the command
// and its summary. A row opens its entry: the command as a heading, the summary, the explanation,
// the options and the examples with what each does, below a button back to the list. Typing in
// the search field shows the list again, narrowed to the commands that match; the number of
// commands shown is announced politely. The game screen keeps the search and the open entry, so
// both stay while the player looks at another tab.

import { type RefObject, useEffect, useId, useRef } from "react";

import { Icon } from "../icons/icon";
import { InlineText, Inlines } from "../texts/inline-text";
import { RichTextBlocks } from "../texts/rich-text";
import { useTexts } from "../texts/texts-context";
import { type HandbookView, searchHandbook } from "./handbook-texts";

export interface HandbookPanelProps {
  /** The commands the player has learned, in the handbook's order. */
  readonly commands: readonly string[];
  /** The texts of every handbook entry by command. */
  readonly views: ReadonlyMap<string, HandbookView>;
  /** The text in the search field. */
  readonly query: string;
  /** Called with the text in the search field whenever the player changes it. */
  readonly onQuery: (query: string) => void;
  /** The command whose entry is open, or `undefined` for the list. */
  readonly opened: string | undefined;
  /** Opens the entry of a command. */
  readonly onOpen: (command: string) => void;
  /** Shows the list again. */
  readonly onBack: () => void;
  /** The search field, so the game screen can give it the focus (F2, the pause menu). */
  readonly searchRef?: RefObject<HTMLInputElement | null>;
}

/** The texts of the entry of `command`. Throws if `views` has none. */
function viewOf(views: ReadonlyMap<string, HandbookView>, command: string): HandbookView {
  const view = views.get(command);
  if (view === undefined) {
    throw new Error(`The handbook has no entry for "${command}".`);
  }
  return view;
}

export function HandbookPanel({
  commands,
  views,
  query,
  onQuery,
  opened,
  onOpen,
  onBack,
  searchRef,
}: HandbookPanelProps) {
  const ui = useTexts();
  const idPrefix = useId();
  // Where the focus goes after the panel changed its view: the open entry's heading, or the row
  // of the command the player came back from. Only the player's own moves in the panel set it.
  const pendingFocus = useRef<string | undefined>(undefined);
  const heading = useRef<HTMLHeadingElement>(null);
  const rows = useRef(new Map<string, HTMLButtonElement>());

  useEffect(() => {
    const target = pendingFocus.current;
    pendingFocus.current = undefined;
    if (target === undefined) {
      return;
    }
    if (target === opened) {
      heading.current?.focus();
    } else {
      rows.current.get(target)?.focus();
    }
  });

  if (commands.length === 0) {
    return (
      <p className="side-panel__empty">
        <InlineText text={ui.rich("game.handbook-empty")} textKey="game.handbook-empty" />
      </p>
    );
  }

  const searchId = `${idPrefix}-search`;
  const shown = searchHandbook(commands, views, query, ui.language);
  const entry = opened !== undefined && commands.includes(opened) ? opened : undefined;

  return (
    <div className="handbook-tab">
      <div className="field">
        <label className="field__label" htmlFor={searchId}>
          <InlineText text={ui.rich("handbook.search")} textKey="handbook.search" />
        </label>
        <input
          ref={searchRef}
          id={searchId}
          className="field__input"
          type="search"
          value={query}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => {
            onQuery(event.target.value);
          }}
        />
      </div>
      {entry === undefined ? (
        <CommandList
          commands={shown}
          views={views}
          rows={rows}
          onOpen={(command) => {
            pendingFocus.current = command;
            onOpen(command);
          }}
        />
      ) : (
        <>
          <button
            type="button"
            className="back-button"
            onClick={() => {
              pendingFocus.current = entry;
              onBack();
            }}
          >
            <Icon name="handbook" />
            <InlineText text={ui.rich("handbook.back")} textKey="handbook.back" />
          </button>
          <HandbookEntry view={viewOf(views, entry)} headingRef={heading} />
        </>
      )}
    </div>
  );
}

/** The commands that match the search, each a row that opens its entry, and how many there are. */
function CommandList({
  commands,
  views,
  rows,
  onOpen,
}: {
  readonly commands: readonly string[];
  readonly views: ReadonlyMap<string, HandbookView>;
  readonly rows: RefObject<Map<string, HTMLButtonElement>>;
  readonly onOpen: (command: string) => void;
}) {
  const ui = useTexts();
  const titleId = `${useId()}-title`;
  return (
    <section className="handbook-list" aria-labelledby={titleId}>
      <h2 id={titleId} className="handbook-list__title">
        <InlineText text={ui.rich("handbook.title")} textKey="handbook.title" />
      </h2>
      {/* Polite, so a screen reader hears how many commands the search leaves. */}
      <p className="handbook-list__count" aria-live="polite">
        <InlineText
          text={ui.rich("handbook.count", { count: commands.length })}
          textKey="handbook.count"
        />
      </p>
      {commands.length === 0 ? (
        <p className="side-panel__empty">
          <InlineText text={ui.rich("handbook.no-match")} textKey="handbook.no-match" />
        </p>
      ) : (
        <ul className="handbook-list__commands">
          {commands.map((command) => (
            <li key={command}>
              <button
                ref={(element) => {
                  if (element === null) {
                    rows.current.delete(command);
                  } else {
                    rows.current.set(command, element);
                  }
                }}
                type="button"
                className="handbook-row"
                onClick={() => {
                  onOpen(command);
                }}
              >
                <code className="handbook-row__command">{command}</code>{" "}
                <span className="handbook-row__summary">
                  <Inlines inlines={viewOf(views, command).summary} />
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * The entry of one command: the command as the heading, the summary, the explanation, the options
 * and the examples, each with what it does. Commands, options and examples are literal and the
 * same in every language.
 */
function HandbookEntry({
  view,
  headingRef,
}: {
  readonly view: HandbookView;
  readonly headingRef: RefObject<HTMLHeadingElement | null>;
}) {
  const ui = useTexts();
  const idPrefix = useId();
  const headingId = `${idPrefix}-command`;
  const optionsId = `${idPrefix}-options`;
  const examplesId = `${idPrefix}-examples`;
  return (
    <article className="handbook-entry" aria-labelledby={headingId}>
      <h2 ref={headingRef} id={headingId} className="handbook-entry__command" tabIndex={-1}>
        <code>{view.command}</code>
      </h2>
      <p className="handbook-entry__summary">
        <Inlines inlines={view.summary} />
      </p>
      <div className="handbook-entry__text">
        <RichTextBlocks text={view.text} />
      </div>
      {view.options.length > 0 && (
        <>
          <h3 id={optionsId} className="handbook-entry__title">
            <InlineText text={ui.rich("handbook.options")} textKey="handbook.options" />
          </h3>
          <dl className="handbook-entry__pairs" aria-labelledby={optionsId}>
            {view.options.map(({ option, description }) => (
              <div key={option} className="handbook-entry__pair">
                <dt>
                  <code>{option}</code>
                </dt>
                <dd>
                  <RichTextBlocks text={description} />
                </dd>
              </div>
            ))}
          </dl>
        </>
      )}
      <h3 id={examplesId} className="handbook-entry__title">
        <InlineText text={ui.rich("handbook.examples")} textKey="handbook.examples" />
      </h3>
      <dl className="handbook-entry__examples" aria-labelledby={examplesId}>
        {view.examples.map(({ line, description }) => (
          <div key={line} className="handbook-entry__example">
            <dt>
              <code>{line}</code>
            </dt>
            <dd>
              <RichTextBlocks text={description} />
            </dd>
          </div>
        ))}
      </dl>
    </article>
  );
}
