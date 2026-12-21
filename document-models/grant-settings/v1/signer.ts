/**
 * Who signed an action. A reducer learns who acts from the signature, never
 * from the input: the server signs what a job writes, so a job's address is
 * never on the people list.
 */
import { signatureOf } from "../../signature.js";
import type { Action } from "document-model";
import { NotAllowed } from "./errors.js";

type Listed = {
  address?: string | null;
  mayDecide: boolean;
};

/** The signer's address in lower case, or null without a person’s address. */
export function signerOf(action: Action): string | null {
  const address = signatureOf(action)?.user?.address;
  return address ? address.toLowerCase() : null;
}

function listed<T extends Listed>(people: T[], action: Action): T | undefined {
  const signer = signerOf(action);
  if (signer === null) return undefined;
  return people.find((person) => person.address?.toLowerCase() === signer);
}

/** True when at least one person may decide and has an address. */
export function hasDecider(people: Listed[]): boolean {
  return people.some((person) => person.mayDecide && !!person.address);
}

/** The signer's address, when the signer is a person on the list. */
export function requirePerson(people: Listed[], action: Action): string {
  const person = listed(people, action);
  if (person === undefined) {
    throw new NotAllowed("Only a person on the people list can do this.");
  }
  return signerOf(action) as string;
}

/** The signer's address, when the signer is a person who may decide. */
export function requireDecider(people: Listed[], action: Action): string {
  const person = listed(people, action);
  if (person === undefined || !person.mayDecide) {
    throw new NotAllowed("Only a person who may decide can do this.");
  }
  return signerOf(action) as string;
}
