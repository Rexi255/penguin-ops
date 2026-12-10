// Numbers that count up (ROADMAP M4.D3b, ADR 0137): a reward moment of DESIGN.md, used for the
// game's XP in the top bar. When the number grows, the shown value climbs from the old value to
// the new one with an ease-out in the duration of a reward moment; when it falls (another game,
// a reset), it changes at once. The duration is read from the token `--motion-duration-reward`
// at the moment the number changes, so "reduce motion", which zeroes the token, shows the new
// value at once without a second rule.

import { useEffect, useState } from "react";

/** The token that holds the duration of a reward moment. */
export const REWARD_DURATION_TOKEN = "--motion-duration-reward";

/**
 * A duration token of the document's root in milliseconds, such as `700ms` or `0.7s`; 0 when the
 * token is not set or not a duration, as outside a browser.
 */
export function motionDuration(token: string): number {
  if (typeof document === "undefined") {
    return 0;
  }
  const value = getComputedStyle(document.documentElement).getPropertyValue(token).trim();
  const match = /^(\d+(?:\.\d+)?)(ms|s)$/.exec(value);
  if (match === null) {
    return 0;
  }
  const amount = Number(match[1]);
  return match[2] === "s" ? amount * 1000 : amount;
}

/**
 * The share of the way at `progress` (0 to 1) with an exponential ease-out: fast at first, then
 * slowing down onto the end value.
 */
export function easeOut(progress: number): number {
  return progress >= 1 ? 1 : 1 - 2 ** (-10 * progress);
}

interface Count {
  readonly from: number;
  readonly to: number;
  readonly duration: number;
  readonly shown: number;
}

/**
 * The value to show for `target`: `target` itself, except while it counts up after a growth.
 * `duration` is asked for the length of a count when the target grows; 0 or less shows the new
 * value at once.
 */
export function useCountUp(target: number, duration: () => number): number {
  const [count, setCount] = useState<Count>({
    from: target,
    to: target,
    duration: 0,
    shown: target,
  });
  // A new target starts a new count during render (React's pattern for state that follows a
  // prop), so that the first render with the new target already shows its start.
  if (count.to !== target) {
    const length = target > count.shown ? duration() : 0;
    setCount(
      length > 0
        ? { from: count.shown, to: target, duration: length, shown: count.shown }
        : { from: target, to: target, duration: 0, shown: target },
    );
  }
  const counting = count.shown !== count.to;
  const { from, to, duration: length } = count;
  useEffect(() => {
    if (!counting) {
      return undefined;
    }
    let frame = 0;
    let start: number | undefined;
    const step = (now: number) => {
      start ??= now;
      const progress = Math.min(1, (now - start) / length);
      const shown = Math.round(from + (to - from) * easeOut(progress));
      setCount((current) => (current.to === to ? { ...current, shown } : current));
      if (progress < 1) {
        frame = requestAnimationFrame(step);
      }
    };
    frame = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [counting, from, to, length]);
  return count.shown;
}
