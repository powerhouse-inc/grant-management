/**
 * The grant a call offers, as the list shows it: "€50,000 to €200,000",
 * "Up to €200,000", or nothing when the call names no amount.
 */
import { strings } from "../../ui/strings.js";

export type Amounts = {
  amountMin: number | null;
  amountMax: number | null;
  currency: string | null;
};

function money(amount: number, currency: string | null): string {
  try {
    return new Intl.NumberFormat("en-IE", {
      style: "currency",
      currency: currency ?? "EUR",
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    // A currency code the runtime doesn't know still shows the number.
    return `${amount} ${currency ?? ""}`.trim();
  }
}

export function amountText(row: Amounts): string | null {
  const { amountMin, amountMax, currency } = row;
  if (amountMin !== null && amountMax !== null && amountMin !== amountMax) {
    return strings.calls.fromTo
      .replace("{min}", money(amountMin, currency))
      .replace("{max}", money(amountMax, currency));
  }
  const only = amountMax ?? amountMin;
  if (only === null) return null;
  return amountMin === amountMax
    ? money(only, currency)
    : amountMax !== null
      ? strings.calls.upTo.replace("{max}", money(only, currency))
      : money(only, currency);
}
