import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CHECK_MS,
  FEED_DOWN_MS,
  HIDE_CLOSE_MS,
  keepCurrent,
  SAFETY_NET_MS,
} from "./keep-current.js";

function harness(initiallyVisible = true, left = false) {
  let isVisible = initiallyVisible;
  let listeners: (() => void)[] = [];
  let opened = 0;
  let closed = 0;
  let onUp: (() => void) | undefined;
  let onOnline: (() => void) | undefined;
  const refresh = vi.fn();

  const stop = keepCurrent({
    listen: (cb) => {
      opened++;
      onUp = cb;
      let active = true;
      return () => {
        if (!active) return;
        active = false;
        closed++;
      };
    },
    refresh,
    left,
    visible: () => isVisible,
    onVisibility: (fn) => {
      listeners.push(fn);
      return () => {
        listeners = listeners.filter((l) => l !== fn);
      };
    },
    onOnline: (fn) => {
      onOnline = fn;
      return () => {
        onOnline = undefined;
      };
    },
  });

  const setVisible = (next: boolean) => {
    isVisible = next;
    for (const fn of [...listeners]) fn();
  };

  return {
    setVisible,
    refresh,
    stop,
    get opened() {
      return opened;
    },
    get closed() {
      return closed;
    },
    get active() {
      return opened - closed;
    },
    emitUp: () => onUp?.(),
    emitOnline: () => onOnline?.(),
  };
}

describe("keepCurrent", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("reads a copy again at once that was left and is opened again", () => {
    vi.useFakeTimers();
    const again = harness(true, true);
    expect(again.active).toBe(1);
    expect(again.refresh).toHaveBeenCalledTimes(1);

    // Opened in a tab nobody looks at: when somebody does, and once.
    const unseen = harness(false, true);
    expect(unseen.refresh).toHaveBeenCalledTimes(0);
    unseen.setVisible(true);
    expect(unseen.refresh).toHaveBeenCalledTimes(1);

    // The first time, whoever made the copy reads it.
    expect(harness(true).refresh).toHaveBeenCalledTimes(0);
  });

  it("closes the change feed and stops polling while the tab stays hidden, then catches up on return", () => {
    vi.useFakeTimers();
    const h = harness(true);
    expect(h.active).toBe(1);
    expect(h.refresh).toHaveBeenCalledTimes(0);

    // Hide the tab: feed stays open during the grace period, then closes.
    h.setVisible(false);
    vi.advanceTimersByTime(HIDE_CLOSE_MS - 1);
    expect(h.active).toBe(1);

    vi.advanceTimersByTime(1);
    expect(h.active).toBe(0);
    expect(h.closed).toBe(1);

    // Hours pass while hidden: zero refreshes and zero open feeds.
    vi.advanceTimersByTime(4 * 60 * 60_000);
    expect(h.active).toBe(0);
    expect(h.refresh).toHaveBeenCalledTimes(0);

    // Returning to the tab reconnects and refreshes once to catch up.
    h.setVisible(true);
    expect(h.active).toBe(1);
    expect(h.opened).toBe(2);
    expect(h.refresh).toHaveBeenCalledTimes(1);

    h.stop();
    expect(h.active).toBe(0);
  });

  it("does not open a feed or poll when mounted in a hidden tab", () => {
    vi.useFakeTimers();
    const h = harness(false);
    expect(h.opened).toBe(0);
    vi.advanceTimersByTime(2 * SAFETY_NET_MS);
    expect(h.opened).toBe(0);
    expect(h.refresh).toHaveBeenCalledTimes(0);

    h.setVisible(true);
    expect(h.opened).toBe(1);
    expect(h.refresh).toHaveBeenCalledTimes(1);

    h.stop();
  });

  it("makes zero refreshes on brief tab switches inside the grace window when the feed is up", () => {
    vi.useFakeTimers();
    const h = harness(true);
    h.emitUp();
    h.refresh.mockClear();
    vi.advanceTimersByTime(2 * FEED_DOWN_MS);
    // Brief tab switches inside the grace window make zero refreshes,
    // and duplicate visible events do not start a second poll timer.
    h.setVisible(true);
    h.setVisible(false);
    vi.advanceTimersByTime(HIDE_CLOSE_MS - 1000);
    h.setVisible(true);
    expect(h.opened).toBe(1);
    expect(h.closed).toBe(0);
    expect(h.refresh).toHaveBeenCalledTimes(0);
    h.stop();
  });

  it("reads each time the feed is connected, since nothing told what it missed", () => {
    vi.useFakeTimers();
    const h = harness(true);
    h.emitUp();
    expect(h.refresh).toHaveBeenCalledTimes(1);
    // The server was started again: the feed connects by itself.
    h.emitUp();
    expect(h.refresh).toHaveBeenCalledTimes(2);
    expect(h.opened).toBe(1);
    h.stop();
  });

  it("connects anew and reads when the network is back, unless nobody looks", () => {
    vi.useFakeTimers();
    const h = harness(true);
    h.emitUp();
    h.emitOnline();
    expect(h.active).toBe(1);
    expect(h.opened).toBe(2);
    expect(h.refresh).toHaveBeenCalledTimes(2);

    h.setVisible(false);
    h.emitOnline();
    expect(h.opened).toBe(2);
    expect(h.refresh).toHaveBeenCalledTimes(2);
    h.stop();
    h.setVisible(true);
    h.emitOnline();
    expect(h.active).toBe(0);
  });

  it("checks every minute until the feed is up, and every 5 minutes from then on", () => {
    vi.useFakeTimers();
    const h = harness(true);
    vi.advanceTimersByTime(FEED_DOWN_MS);
    expect(h.refresh).toHaveBeenCalledTimes(1);

    h.emitUp();
    expect(h.refresh).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(SAFETY_NET_MS - CHECK_MS);
    expect(h.refresh).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(CHECK_MS);
    expect(h.refresh).toHaveBeenCalledTimes(3);
    h.stop();
  });
  it("connects anew on return from a brief look away while the feed is down", () => {
    vi.useFakeTimers();
    const h = harness(true);
    h.setVisible(false);
    h.setVisible(true);
    expect(h.opened).toBe(2);
    expect(h.refresh).toHaveBeenCalledTimes(1);
    h.stop();
  });

  it("reads again after a sleep that began while the tab was hidden", () => {
    vi.useFakeTimers();
    const h = harness(true);
    h.setVisible(false);
    // Asleep: the clock goes on, the timers don't.
    vi.setSystemTime(Date.now() + 2 * 60_000);
    h.setVisible(true);
    expect(h.active).toBe(1);
    expect(h.opened).toBe(2);
    expect(h.refresh).toHaveBeenCalledTimes(1);
    h.stop();
  });

  it("ignores visibility events and pending timers after dispose", () => {
    vi.useFakeTimers();
    let triggerVisibility: (() => void) | undefined;
    let triggerInterval: (() => void) | undefined;
    let visible = true;
    const refresh = vi.fn();
    const close = vi.fn();

    const stop = keepCurrent({
      listen: () => close,
      refresh,
      visible: () => visible,
      onVisibility: (fn) => {
        triggerVisibility = fn;
        return () => {};
      },
      setInterval: (fn) => {
        triggerInterval = fn;
        return 1;
      },
      clearInterval: () => {},
    });

    // Interval guard when visibility flips without firing the event yet.
    visible = false;
    triggerInterval?.();
    expect(refresh).toHaveBeenCalledTimes(0);

    // Hiding twice schedules only one hide timer.
    triggerVisibility?.();
    triggerVisibility?.();
    stop();
    expect(close).toHaveBeenCalledTimes(1);

    // Events after dispose do nothing.
    visible = true;
    triggerVisibility?.();
    vi.advanceTimersByTime(HIDE_CLOSE_MS * 2);
    expect(refresh).toHaveBeenCalledTimes(0);
  });
});
