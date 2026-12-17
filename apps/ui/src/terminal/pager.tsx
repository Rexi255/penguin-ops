// The screen of the pager of `less` (ADR 0149), the game's first full-screen program: it covers
// the terminal like xterm's alternate screen. The rows of the file, a tilde for every row after
// its end, and the prompt line at the bottom; matches of the search are highlighted in reverse
// video, and so is a message or a game notice on the prompt line. The keys reach the pager
// through the terminal's text field, which keeps the focus under it.

import { type PagerNotice, type PagerSize, type PagerState, pagerView } from "@penguin-ops/engine";
import { useMemo } from "react";

import { useTexts } from "../texts/texts-context";

/** The text key of each game notice of the pager. */
const NOTICE_KEYS = {
  "complex-pattern": "terminal.pager-complex-pattern",
} as const satisfies Readonly<Record<PagerNotice, string>>;

export interface PagerProps {
  readonly pager: PagerState;
  readonly size: PagerSize;
}

export function Pager({ pager, size }: PagerProps) {
  const texts = useTexts();
  const view = useMemo(() => pagerView(pager, size), [pager, size]);
  const message = pager.mode.kind === "message" || view.notice !== undefined;
  return (
    <div className="pager" role="document" aria-label={texts.plain("terminal.pager")}>
      {view.rows.map((row, index) => (
        // The rows of a screen are drawn anew with every key, so their place is their key.
        <div key={index} className="pager__row">
          {row.kind === "tilde"
            ? "~"
            : row.segments.map((segment, part) =>
                segment.match ? (
                  <mark key={part} className="pager__match">
                    {segment.text}
                  </mark>
                ) : (
                  <span key={part}>{segment.text}</span>
                ),
              )}
        </div>
      ))}
      <div className="pager__prompt" aria-live="polite">
        <span className={message ? "pager__message" : undefined}>
          {view.notice === undefined ? view.prompt : texts.plain(NOTICE_KEYS[view.notice])}
        </span>
        <span className="pager__cursor" aria-hidden="true">
          {" "}
        </span>
      </div>
    </div>
  );
}
