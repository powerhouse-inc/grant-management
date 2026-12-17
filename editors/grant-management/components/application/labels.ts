/**
 * How the screen names an item, a file and a person. The words come from
 * the strings file.
 */
import type { AskedItem } from "../../lib/application/call.js";
import type { EvidenceEntry } from "../../lib/application/checks.js";
import { fill } from "../../lib/application/text.js";
import type { AllowedPerson } from "../../lib/application/types.js";
import { shortAddress } from "../../lib/settings.js";
import { strings } from "../../ui/strings.js";

const t = strings.application;

/** A short name for an item: "Item 2.1", or who asked for it when the call didn't. */
export function itemLabel(item: AskedItem): string {
  if (item.number) return fill(t.itemNumber, { number: item.number });
  if (item.asker === "LEAD") return t.itemFromLead;
  if (item.asker === "FUNDER") return t.itemFromFunder;
  return t.itemUnnumbered;
}

/** What the item asks for, or a line that says the call's text isn't there. */
export function itemText(item: AskedItem): string {
  return item.text ?? t.itemUnknown;
}

/** The label and the first words of what it asks, for lists and menus. */
export function itemLine(item: AskedItem): string {
  const text = item.text ?? "";
  const short = text.length > 80 ? `${text.slice(0, 77)}…` : text;
  return short === "" ? itemLabel(item) : `${itemLabel(item)} · ${short}`;
}

/** A file's title, or its name, or a line that says it has neither. */
export function evidenceTitle(entry: EvidenceEntry | undefined): string {
  if (entry === undefined) return t.evidenceGone;
  return (
    entry.state.title?.trim() || entry.state.file?.name || t.evidenceUntitled
  );
}

/** The name of whoever signed, from the application's people list. */
export function signerName(
  people: readonly AllowedPerson[],
  address: string | null | undefined,
): string {
  if (!address) return "";
  const signer = address.toLowerCase();
  return (
    people.find((each) => each.address.toLowerCase() === signer)?.name ??
    shortAddress(address)
  );
}
