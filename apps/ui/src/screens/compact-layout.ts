// The compact layout of the game screen (ROADMAP M3.14, ADR 0124). A large font size in a small
// window leaves too few columns for the side panel and the terminal side by side, so below a width
// the game screen shows one of them at a time over the whole width. The width is written in the
// stylesheet, in cells of the terminal, so that it grows with the font size like every other size
// of the design (ADR 0110): a probe element is that wide, and the game screen compares its frame
// with it whenever either of them changes size.

import { type RefObject, useLayoutEffect, useState } from "react";

/**
 * Whether a game screen `width` pixels wide uses the compact layout, for a probe `threshold`
 * pixels wide. A width that is not measured yet (0) keeps the wide layout.
 */
export function isCompactLayout(width: number, threshold: number): boolean {
  return width > 0 && threshold > 0 && width < threshold;
}

/**
 * Whether the game screen's `frame` is narrower than its `probe`, kept up to date while the window
 * or the font size changes. Without `ResizeObserver` it measures once.
 */
export function useCompactLayout(
  frame: RefObject<HTMLElement | null>,
  probe: RefObject<HTMLElement | null>,
): boolean {
  const [compact, setCompact] = useState(false);
  // Before the first paint, so that the screen never flashes in the wrong layout.
  useLayoutEffect(() => {
    const frameElement = frame.current;
    const probeElement = probe.current;
    if (frameElement === null || probeElement === null) {
      return;
    }
    const update = () => {
      setCompact(
        isCompactLayout(
          frameElement.getBoundingClientRect().width,
          probeElement.getBoundingClientRect().width,
        ),
      );
    };
    update();
    if (typeof ResizeObserver === "undefined") {
      return;
    }
    // The frame changes with the window, the probe with the font size.
    const observer = new ResizeObserver(update);
    observer.observe(frameElement);
    observer.observe(probeElement);
    return () => {
      observer.disconnect();
    };
  }, [frame, probe]);
  return compact;
}
