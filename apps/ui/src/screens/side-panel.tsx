// The side panel of the workplace layout (ROADMAP M3.4, ADR 0020, ADR 0096): a row of tabs for
// the tickets, the mail and the handbook, each marked with the cable colour of its kind of work,
// and one panel per tab. The tabs follow the WAI-ARIA tabs pattern with automatic activation:
// only the chosen tab is in the tab order, the arrow keys, Home and End move between the tabs
// and choose the tab they reach.
//
// The tickets panel and the mail panel show what the game screen gives them: the ticket being
// played (M3.5a, ADR 0097) and the mail (M3.11a, ADR 0115); the mail tab counts the unread mails.
// The handbook shows its empty state until M3.11c fills it. The game screen keeps the chosen tab,
// because F1 brings the tickets panel to the front (ADR 0098).

import { type KeyboardEvent, type ReactNode, useId, useRef } from "react";

import { Icon, type IconName } from "../icons/icon";
import { InlineText } from "../texts/inline-text";
import { useTexts } from "../texts/texts-context";

/** The labels of the tabs, texts without placeholders. */
type TabLabelKey = "game.tickets" | "game.mail" | "game.handbook";

/** The empty states of the panels, texts without placeholders. */
type EmptyStateKey = "game.handbook-empty";

/** The tabs of the side panel, in their order. */
export const SIDE_PANEL_TABS = ["tickets", "mail", "handbook"] as const;

export type SidePanelTab = (typeof SIDE_PANEL_TABS)[number];

/** What a tab shows: its icon, its cable colour and its label. */
const TAB_LOOKS: Readonly<
  Record<
    SidePanelTab,
    {
      readonly icon: IconName;
      readonly cable: "ticket" | "mail" | "handbook";
      readonly label: TabLabelKey;
    }
  >
> = {
  tickets: { icon: "ticket", cable: "ticket", label: "game.tickets" },
  mail: { icon: "mail", cable: "mail", label: "game.mail" },
  handbook: { icon: "handbook", cable: "handbook", label: "game.handbook" },
};

/**
 * The tab a key moves to from the tab at `index`, or `undefined` for a key the tabs leave alone.
 * Left and Right wrap around at the ends, as in the WAI-ARIA tabs pattern.
 */
export function tabAfterKey(key: string, index: number): SidePanelTab | undefined {
  const count = SIDE_PANEL_TABS.length;
  switch (key) {
    case "ArrowLeft":
      return SIDE_PANEL_TABS[(index - 1 + count) % count];
    case "ArrowRight":
      return SIDE_PANEL_TABS[(index + 1) % count];
    case "Home":
      return SIDE_PANEL_TABS[0];
    case "End":
      return SIDE_PANEL_TABS[count - 1];
    default:
      return undefined;
  }
}

/** The empty state of a panel as a paragraph. */
function EmptyState({ textKey }: { readonly textKey: EmptyStateKey }) {
  const texts = useTexts();
  return (
    <p className="side-panel__empty">
      <InlineText text={texts.rich(textKey)} textKey={textKey} />
    </p>
  );
}

/** The content of a tab's panel. */
function panelContent(tab: SidePanelTab, tickets: ReactNode, mail: ReactNode): ReactNode {
  switch (tab) {
    case "tickets":
      return tickets;
    case "mail":
      return mail;
    case "handbook":
      return <EmptyState textKey="game.handbook-empty" />;
  }
}

/**
 * The number of unread mails on the mail tab: the number on a label tape for the eye, the whole
 * phrase for screen readers, so the tab's name says what the number counts.
 */
function UnreadBadge({ count }: { readonly count: number }) {
  const texts = useTexts();
  return (
    <>
      {" "}
      <span className="side-panel__badge" aria-hidden="true">
        {new Intl.NumberFormat(texts.language).format(count)}
      </span>
      <span className="visually-hidden">
        <InlineText text={texts.rich("game.mail-unread", { count })} textKey="game.mail-unread" />
      </span>
    </>
  );
}

export interface SidePanelProps {
  /** The content of the tickets panel: the ticket being played. */
  readonly tickets: ReactNode;
  /** The content of the mail panel: the mails delivered to the player. */
  readonly mail: ReactNode;
  /** How many mails the player has not read; the mail tab shows the number from 1. */
  readonly unreadMails: number;
  /** The chosen tab, whose panel is shown. */
  readonly selected: SidePanelTab;
  /** Called with the tab the player chooses with a click or a key. */
  readonly onSelect: (tab: SidePanelTab) => void;
}

export function SidePanel({ tickets, mail, unreadMails, selected, onSelect }: SidePanelProps) {
  const texts = useTexts();
  const idPrefix = useId();
  const tabButtons = useRef(new Map<SidePanelTab, HTMLButtonElement>());

  const tabId = (tab: SidePanelTab) => `${idPrefix}-tab-${tab}`;
  const panelId = (tab: SidePanelTab) => `${idPrefix}-panel-${tab}`;

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
      return;
    }
    const next = tabAfterKey(event.key, index);
    if (next === undefined) {
      return;
    }
    event.preventDefault();
    onSelect(next);
    tabButtons.current.get(next)?.focus();
  };

  return (
    <div className="side-panel">
      <div className="side-panel__tabs" role="tablist" aria-label={texts.plain("game.panels")}>
        {SIDE_PANEL_TABS.map((tab, index) => {
          const { icon, cable, label } = TAB_LOOKS[tab];
          const isSelected = tab === selected;
          return (
            <button
              key={tab}
              ref={(element) => {
                if (element === null) {
                  tabButtons.current.delete(tab);
                } else {
                  tabButtons.current.set(tab, element);
                }
              }}
              id={tabId(tab)}
              type="button"
              role="tab"
              className={`side-panel__tab side-panel__tab--${cable}`}
              aria-selected={isSelected}
              aria-controls={panelId(tab)}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => {
                onSelect(tab);
              }}
              onKeyDown={(event) => {
                onKeyDown(event, index);
              }}
            >
              <Icon name={icon} />
              <InlineText text={texts.rich(label)} textKey={label} />
              {tab === "mail" && unreadMails > 0 && <UnreadBadge count={unreadMails} />}
            </button>
          );
        })}
      </div>
      {SIDE_PANEL_TABS.map((tab) => (
        <div
          key={tab}
          id={panelId(tab)}
          role="tabpanel"
          className="side-panel__panel"
          aria-labelledby={tabId(tab)}
          hidden={tab !== selected}
          // A panel without a control of its own takes the focus, so the keyboard reaches its
          // text (WAI-ARIA tabs pattern).
          tabIndex={0}
        >
          {panelContent(tab, tickets, mail)}
        </div>
      ))}
    </div>
  );
}
