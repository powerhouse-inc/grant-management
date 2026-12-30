/** One send for a thing that is asked for twice, as a double click does. */
import type { Action } from "document-model";
import { useState } from "react";

type Once = (key: string, send: (over: () => void) => void) => void;

/** While a key is on its way, asking for it again sends nothing. `send` says when it is over. */
export function createOnce(): Once {
  const underway = new Set<string>();
  return (key, send) => {
    if (underway.has(key)) return;
    underway.add(key);
    send(() => underway.delete(key));
  };
}

export const useOnce = (): Once => useState(createOnce)[0];

/** What actions ask for, apart from when they were asked: two clicks are the same thing. */
export function thingOf(actions: Action | readonly Action[]): string {
  return JSON.stringify(
    [actions].flat().map(({ type, input }) => [type, input]),
    (key, value: unknown) => (key === "at" ? undefined : value),
  );
}

/** A dialog's one save: what it adds gets a new id with every click. */
export function dialogOf(actions: Action | readonly Action[]): string {
  return [actions]
    .flat()
    .map(({ type }) => type)
    .join();
}
