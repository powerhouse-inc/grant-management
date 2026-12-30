import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  GATHER_LIST_MS,
  GATHER_MS,
  reloadOnChange,
} from "../use-reload-on-change.js";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const start = () => {
  const reload = vi.fn();
  return { reload, ...reloadOnChange(reload) };
};

it("asks again when the document has changed, not for how it was found", () => {
  const { reload, see } = start();
  see(undefined);
  see(4);
  see(4);
  vi.advanceTimersByTime(GATHER_MS * 4);
  expect(reload).not.toHaveBeenCalled();
  see(5);
  vi.advanceTimersByTime(GATHER_MS);
  expect(reload).toHaveBeenCalledTimes(1);
});

it("asks once for what changes together, and doesn't wait for the last of it", () => {
  const { reload, see } = start();
  see(1);
  for (let revision = 2; revision < 12; revision++) {
    see(revision);
    vi.advanceTimersByTime(GATHER_MS / 5);
  }
  vi.advanceTimersByTime(GATHER_MS);
  expect(reload.mock.calls.length).toBeGreaterThanOrEqual(2);
  expect(reload.mock.calls.length).toBeLessThanOrEqual(3);
});

it("asks nothing once the screen is closed", () => {
  const { reload, see, stop } = start();
  see(1);
  see(2);
  stop();
  vi.advanceTimersByTime(GATHER_MS * 2);
  expect(reload).not.toHaveBeenCalled();
});

it("gathers for longer behind a list", () => {
  const reload = vi.fn();
  const { see } = reloadOnChange(reload, GATHER_LIST_MS);
  see(1);
  see(2);
  vi.advanceTimersByTime(GATHER_LIST_MS - 1);
  expect(reload).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(reload).toHaveBeenCalledTimes(1);
});
