import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { whileSeen } from "./while-seen.js";

const page = Object.assign(new EventTarget(), { visibilityState: "visible" });
const show = (state: "visible" | "hidden") => {
  page.visibilityState = state;
  page.dispatchEvent(new Event("visibilitychange"));
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("document", page);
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
