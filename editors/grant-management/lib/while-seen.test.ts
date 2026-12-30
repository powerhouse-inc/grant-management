import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { whileSeen } from "./while-seen.js";

const page = Object.assign(new EventTarget(), { visibilityState: "visible" });
const wide = new EventTarget();
const [CHANGED, ONLINE] = ["visibilitychange", "online"];
const [HIDDEN, VISIBLE] = ["hidden", "visible"];
const show = (state: "visible" | "hidden") => {
  page.visibilityState = state;
  page.dispatchEvent(new Event("visibilitychange"));
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("document", page);
  vi.stubGlobal("window", wide);
  show("visible");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("asks nothing for a hidden page, and once when it is looked at again", () => {
  const work = vi.fn();
  const stop = whileSeen(work, 60_000);
  vi.advanceTimersByTime(120_000);
  expect(work).toHaveBeenCalledTimes(2);

  show("hidden");
  vi.advanceTimersByTime(60 * 60_000);
  expect(work).toHaveBeenCalledTimes(2);
  show("visible");
  expect(work).toHaveBeenCalledTimes(3);

  // A short look away costs nothing.
  show("hidden");
  show("visible");
  expect(work).toHaveBeenCalledTimes(3);

  stop();
  show("hidden");
  vi.advanceTimersByTime(120_000);
  show("visible");
  expect(work).toHaveBeenCalledTimes(3);
});

it("asks at once after a sleep, when no clock ran", () => {
  const work = vi.fn();
  const stop = whileSeen(work, 60_000);
  vi.setSystemTime(Date.now() + 60 * 60_000);
  page.dispatchEvent(new Event(CHANGED));
  expect(work).toHaveBeenCalledTimes(1);
  stop();
});

it("asks at once when the network is back, for a page that is looked at", () => {
  const work = vi.fn();
  const stop = whileSeen(work, 60_000);
  wide.dispatchEvent(new Event(ONLINE));
  expect(work).toHaveBeenCalledTimes(1);
  page.visibilityState = HIDDEN;
  wide.dispatchEvent(new Event(ONLINE));
  stop();
  page.visibilityState = VISIBLE;
  wide.dispatchEvent(new Event(ONLINE));
  expect(work).toHaveBeenCalledTimes(1);
});
