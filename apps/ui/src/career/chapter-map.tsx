// The chapter map (ROADMAP M4.D8, ADR 0167): Gnomefield's building as a scene that covers the
// window, a modal dialog like the pause menu. Every chapter is a floor, the first one on the
// ground; each floor has one window per ticket, lit in lamp amber when the ticket is solved, like
// the building strip in the top bar (ADR 0138). A floor carries a paper nameplate with the
// chapter's title and how many of its tickets are solved; the floor of the open ticket's chapter
// says "You are here" and is framed in the player's colour. The nameplate of an open floor is a
// button that leads to the chapter's tickets in the inbox; a locked floor's plate is shaded,
// with a lock and "Locked". The button back to work has the focus; Esc closes the map too.
//
// The floors form a list in chapter order, so screen readers and the keyboard go from the ground
// floor up; the stylesheet stacks them from the bottom. The windows are a picture: hidden from
// screen readers, which hear each floor's progress from its plate.

import type { MapFloor } from "@penguin-ops/gameplay";
import { useEffect, useId, useRef } from "react";

import { Icon } from "../icons/icon";
import { InlineText, Inlines } from "../texts/inline-text";
import { useTexts } from "../texts/texts-context";

export interface ChapterMapProps {
  /** The floors of the building, one per chapter in game order (`chapterMap`). */
  readonly floors: readonly MapFloor[];
  /** The chapter of the open ticket, whose floor says "You are here". */
  readonly current: string;
  /** Leads to the tickets of an open floor: called with the floor the player chose. */
  readonly onChoose: (floor: MapFloor) => void;
  /** Closes the map and returns to the game. */
  readonly onClose: () => void;
}

export function ChapterMap({ floors, current, onChoose, onClose }: ChapterMapProps) {
  const texts = useTexts();
  const headingId = useId();
  const introId = useId();
  const closeButton = useRef<HTMLButtonElement>(null);

  // The button back to work has the focus, so Enter, like Esc, returns to the game at once.
  useEffect(() => {
    closeButton.current?.focus();
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.repeat) {
        event.preventDefault();
        onClose();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose]);

  return (
    <div className="chapter-map">
      <div
        className="chapter-map__dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        aria-describedby={introId}
      >
        <h2 id={headingId} className="chapter-map__title">
          <InlineText text={texts.rich("chapter-map.title")} textKey="chapter-map.title" />
        </h2>
        <p id={introId} className="chapter-map__intro">
          <InlineText text={texts.rich("chapter-map.intro")} textKey="chapter-map.intro" />
        </p>
        <div className="chapter-map__building">
          <div className="chapter-map__roof" aria-hidden="true" />
          <ol className="chapter-map__floors">
            {floors.map((floor) => (
              <li key={floor.id} className="chapter-map__floor">
                <FloorPlate floor={floor} isCurrent={floor.id === current} onChoose={onChoose} />
                <Windows floor={floor} />
              </li>
            ))}
          </ol>
          <div className="chapter-map__ground" aria-hidden="true" />
        </div>
        <button ref={closeButton} type="button" className="button" onClick={onClose}>
          <InlineText text={texts.rich("chapter-map.close")} textKey="chapter-map.close" />
        </button>
      </div>
    </div>
  );
}

/**
 * A floor's nameplate: the chapter's title and its progress, or that it is locked; the floor of
 * the open ticket's chapter says so. An open floor's plate is a button.
 */
function FloorPlate({
  floor,
  isCurrent,
  onChoose,
}: {
  readonly floor: MapFloor;
  readonly isCurrent: boolean;
  readonly onChoose: (floor: MapFloor) => void;
}) {
  const texts = useTexts();
  const content = (
    <>
      <span className="chapter-map__chapter">
        <Inlines inlines={texts.chapterTitle(floor.id)} />
      </span>{" "}
      <span className="chapter-map__state">
        {floor.open ? (
          <InlineText
            text={texts.rich("inbox.progress", floor.progress)}
            textKey="inbox.progress"
          />
        ) : (
          <>
            <Icon name="lock" />
            <InlineText text={texts.rich("chapter-map.locked")} textKey="chapter-map.locked" />
          </>
        )}
      </span>
      {isCurrent && (
        <>
          {" "}
          <span className="chapter-map__here">
            <InlineText text={texts.rich("chapter-map.here")} textKey="chapter-map.here" />
          </span>
        </>
      )}
    </>
  );
  if (!floor.open) {
    return <div className="chapter-map__plate chapter-map__plate--locked">{content}</div>;
  }
  return (
    <button
      type="button"
      className="chapter-map__plate"
      aria-current={isCurrent ? "location" : undefined}
      onClick={() => {
        onChoose(floor);
      }}
    >
      {content}
    </button>
  );
}

/** The floor's windows, one per ticket, lit for the solved ones. */
function Windows({ floor }: { readonly floor: MapFloor }) {
  return (
    <span className="chapter-map__windows" aria-hidden="true">
      {Array.from({ length: floor.progress.count }, (_, index) => (
        <span
          key={index}
          className="chapter-map__window"
          data-window={index < floor.progress.solved ? "lit" : "dark"}
        />
      ))}
    </span>
  );
}
