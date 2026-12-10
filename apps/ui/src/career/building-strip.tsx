// The building strip in the top bar (ROADMAP M4.D3c, ADR 0138): the floor of Gnomefield's
// building that belongs to the open ticket's chapter, with one window per ticket. A solved
// ticket's window is lit in lamp amber, an open one is dark with a frame. When a ticket of the
// chapter is solved while the strip is on screen, its window lights up with a reward moment: the
// window fades from dark to lamp amber while a halo around it glows and fades. "Reduce motion"
// zeroes the reward's duration, so the window is lit at once and the halo never shows.
//
// The strip is a picture: it is hidden from screen readers, which hear the chapter's progress as
// a sentence from the career bar.

import type { ChapterProgress } from "@penguin-ops/gameplay";
import { useState } from "react";

/** The size of a window and the gaps of the strip, in the units of its view box (px at 100 %). */
const WINDOW_WIDTH = 10;
const WINDOW_HEIGHT = 8;
const WINDOW_GAP = 4;
const SIDE = 5;
const HEIGHT = 24;

/** The width of the strip's view box for `count` windows. */
export function stripWidth(count: number): number {
  return SIDE * 2 + count * WINDOW_WIDTH + Math.max(0, count - 1) * WINDOW_GAP;
}

export interface BuildingStripProps {
  /** The ID of the chapter whose floor is shown. */
  readonly chapterId: string;
  /** How many of the chapter's tickets are solved, of how many. */
  readonly chapter: ChapterProgress;
}

interface Seen {
  readonly chapterId: string;
  readonly solved: number;
  /** The windows that light up now: from `from` up to, not including, `solved`. */
  readonly from: number;
}

export function BuildingStrip({ chapterId, chapter }: BuildingStripProps) {
  // The windows lit before the latest change of the same chapter. Another chapter, or fewer
  // solved tickets, shows its windows lit without a moment (React's pattern for state that
  // follows a prop).
  const [seen, setSeen] = useState<Seen>({
    chapterId,
    solved: chapter.solved,
    from: chapter.solved,
  });
  if (seen.chapterId !== chapterId || seen.solved !== chapter.solved) {
    const sameChapter = seen.chapterId === chapterId && chapter.solved > seen.solved;
    setSeen({
      chapterId,
      solved: chapter.solved,
      from: sameChapter ? seen.solved : chapter.solved,
    });
  }
  if (chapter.count === 0) {
    return null;
  }
  const width = stripWidth(chapter.count);
  const top = (HEIGHT - WINDOW_HEIGHT) / 2 + 1;
  return (
    <svg
      className="building"
      viewBox={`0 0 ${String(width)} ${String(HEIGHT)}`}
      width={width}
      height={HEIGHT}
      aria-hidden="true"
      focusable="false"
    >
      <rect className="building__roof" x={0} y={2} width={width} height={3} rx={1} />
      <rect className="building__facade" x={1} y={4} width={width - 2} height={HEIGHT - 4} />
      {Array.from({ length: chapter.count }, (_, index) => {
        const x = SIDE + index * (WINDOW_WIDTH + WINDOW_GAP);
        const lit = index < chapter.solved;
        const lighting = lit && index >= seen.from;
        return (
          <g key={index} data-window={lit ? "lit" : "dark"}>
            {lighting && (
              <rect
                className="building__halo"
                x={x - 2}
                y={top - 2}
                width={WINDOW_WIDTH + 4}
                height={WINDOW_HEIGHT + 4}
                rx={2}
              />
            )}
            <rect
              className={`building__window building__window--${lit ? "lit" : "dark"}${lighting ? " building__window--lighting" : ""}`}
              x={lit ? x : x + 0.5}
              y={lit ? top : top + 0.5}
              width={lit ? WINDOW_WIDTH : WINDOW_WIDTH - 1}
              height={lit ? WINDOW_HEIGHT : WINDOW_HEIGHT - 1}
              rx={1}
            />
          </g>
        );
      })}
    </svg>
  );
}
