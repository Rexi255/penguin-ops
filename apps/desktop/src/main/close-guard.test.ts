import { describe, expect, test, vi } from "vitest";

import { CLOSE_TIMEOUT, guardClose, type GuardedWindow, onceFromTrusted } from "./close-guard";
import type { Timers } from "./timers";

/** A window whose events the test fires, and timers the test runs by hand. */
function setup() {
  let closeListener: ((prevent: () => void) => void) | undefined;
  const readyListeners: (() => void)[] = [];
  const timeouts: { callback: () => void; milliseconds: number; cleared: boolean }[] = [];
  const window = {
    onClose: (listener: (prevent: () => void) => void) => {
      closeListener = listener;
    },
    requestClose: vi.fn(),
    onceReady: (listener: () => void) => {
      readyListeners.push(listener);
    },
    close: vi.fn(),
  } satisfies GuardedWindow;
  const timers: Timers = {
    setTimeout: (callback, milliseconds) => {
      const timeout = { callback, milliseconds, cleared: false };
      timeouts.push(timeout);
      return timeout;
    },
    clearTimeout: (timer) => {
      const timeout = timeouts.find((candidate) => candidate === timer);
      if (timeout !== undefined) {
        timeout.cleared = true;
      }
    },
  };
  guardClose(window, timers);
  /** Fires the close event and returns whether the guard kept the window open. */
  const tryClose = () => {
    let prevented = false;
    closeListener?.(() => {
      prevented = true;
    });
    return prevented;
  };
  const ready = () => {
    for (const listener of readyListeners.splice(0)) {
      listener();
    }
  };
  return { window, timeouts, tryClose, ready };
}

describe("guardClose", () => {
  test("holds the first close back and asks the renderer to get ready", () => {
    const { window, tryClose, timeouts } = setup();
    expect(tryClose()).toBe(true);
    expect(window.requestClose).toHaveBeenCalledOnce();
    expect(window.close).not.toHaveBeenCalled();
    expect(timeouts.map((timeout) => timeout.milliseconds)).toEqual([CLOSE_TIMEOUT]);
  });

  test("closes the window when the renderer is ready, and lets that close through", () => {
    const { window, tryClose, ready, timeouts } = setup();
    tryClose();
    ready();
    expect(window.close).toHaveBeenCalledOnce();
    expect(timeouts[0]?.cleared).toBe(true);
    expect(tryClose()).toBe(false);
  });

  test("closes the window after the timeout when the renderer does not answer", () => {
    const { window, tryClose, ready, timeouts } = setup();
    tryClose();
    timeouts[0]?.callback();
    expect(window.close).toHaveBeenCalledOnce();
    // A late answer closes nothing again.
    ready();
    expect(window.close).toHaveBeenCalledOnce();
  });

  test("keeps holding a second close back while it waits, without asking again", () => {
    const { window, tryClose } = setup();
    tryClose();
    expect(tryClose()).toBe(true);
    expect(window.requestClose).toHaveBeenCalledOnce();
  });

  test("uses real timers by default", () => {
    vi.useFakeTimers();
    try {
      let listener: ((prevent: () => void) => void) | undefined;
      const close = vi.fn();
      guardClose({
        onClose: (registered) => {
          listener = registered;
        },
        requestClose: () => undefined,
        onceReady: () => undefined,
        close,
      });
      listener?.(() => undefined);
      vi.advanceTimersByTime(CLOSE_TIMEOUT - 1);
      expect(close).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(close).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("onceFromTrusted", () => {
  /** A channel the test sends messages on; `messages` are the senders' names. */
  function channel() {
    const handlers = new Set<(sender: string) => void>();
    const subscribe = (handler: (sender: string) => void) => {
      handlers.add(handler);
      return () => {
        handlers.delete(handler);
      };
    };
    const send = (sender: string) => {
      for (const handler of [...handlers]) {
        handler(sender);
      }
    };
    return { handlers, subscribe, send };
  }

  test("ignores untrusted senders and answers the first trusted one, once", () => {
    const { handlers, subscribe, send } = channel();
    const listener = vi.fn();
    onceFromTrusted(subscribe, (sender) => sender === "app", listener);
    send("other frame");
    expect(listener).not.toHaveBeenCalled();
    expect(handlers.size).toBe(1);
    send("app");
    expect(listener).toHaveBeenCalledOnce();
    expect(handlers.size).toBe(0);
    send("app");
    expect(listener).toHaveBeenCalledOnce();
  });

  test("stops listening when the channel answers while subscribing", () => {
    const unsubscribe = vi.fn();
    const listener = vi.fn();
    onceFromTrusted(
      (handler: (sender: string) => void) => {
        handler("app");
        handler("app");
        return unsubscribe;
      },
      () => true,
      listener,
    );
    expect(listener).toHaveBeenCalledOnce();
    expect(unsubscribe).toHaveBeenCalledOnce();
  });

  test("an untrusted sender cannot close a guarded window before the game is saved", () => {
    const { subscribe, send } = channel();
    let closeListener: ((prevent: () => void) => void) | undefined;
    const close = vi.fn();
    guardClose(
      {
        onClose: (listener) => {
          closeListener = listener;
        },
        requestClose: () => undefined,
        onceReady: (listener) => {
          onceFromTrusted(subscribe, (sender) => sender === "app", listener);
        },
        close,
      },
      { setTimeout: () => 0, clearTimeout: () => undefined },
    );
    closeListener?.(() => undefined);
    send("other frame");
    expect(close).not.toHaveBeenCalled();
    send("app");
    expect(close).toHaveBeenCalledOnce();
  });
});
