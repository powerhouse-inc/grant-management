import type { Action } from "document-model";
import { expect, it, vi } from "vitest";
import { createOnce, dialogOf, thingOf } from "../once.js";

const [SET, REMOVE, ONE, TWO] = ["SET_FACT", "REMOVE_FACT", "1", "2"];
const act = (type: string, input: unknown) => ({ type, input }) as Action;

it("sends a double click once, and again when the first is over", () => {
  const once = createOnce();
  const overs: (() => void)[] = [];
  const send = vi.fn((over: () => void) => void overs.push(over));
  once(ONE, send);
  once(ONE, send);
  expect(send).toHaveBeenCalledTimes(1);
  // Another thing does not wait for it.
  once(TWO, send);
  expect(send).toHaveBeenCalledTimes(2);
  overs[0]();
  once(ONE, send);
  expect(send).toHaveBeenCalledTimes(3);
});

it("knows two clicks on the same thing, and tells different things apart", () => {
  const first = act(SET, { value: ONE, at: ONE });
  expect(thingOf(first)).toBe(thingOf([act(SET, { value: ONE, at: TWO })]));
  expect(thingOf(first)).not.toBe(thingOf(act(SET, { value: TWO, at: ONE })));
  expect(thingOf(act(REMOVE, { id: ONE }))).not.toBe(
    thingOf(act(REMOVE, { id: TWO })),
  );
  // What a dialog adds gets a new id with every click.
  expect(dialogOf(act(SET, { id: ONE }))).toBe(dialogOf(act(SET, { id: TWO })));
  expect(dialogOf(first)).not.toBe(dialogOf([first, act(REMOVE, {})]));
});
