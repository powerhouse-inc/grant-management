/**
 * The grant a call offers, as the list shows it: "€50,000 to €200,000",
 * "Up to €200,000", "From €50,000", or nothing when the call names no
 * amount. A call that names no currency is never shown in euros: its
 * amounts say the currency is not given.
 */
import { strings } from "../../ui/strings.js";

export type Amounts = {
  amountMin: number | null;
  amountMax: number | null;
  currency: string | null;
};

const fill = (template: string, values: Record<string, string>) =>
  template.replace(/\{(\w+)\}/g, (whole, key: string) => values[key] ?? whole);

function money(amount: number, currency: string | null): string {
  const plain = new Intl.NumberFormat("en-IE", {
    maximumFractionDigits: 0,
  }).format(amount);
  const code = (currency ?? "").trim().toUpperCase();
  if (code === "") return fill(strings.calls.noCurrency, { amount: plain });
  try {
    return new Intl.NumberFormat("en-IE", {
      style: "currency",
      currency: code,
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    // A currency code the runtime doesn't know still shows the number.
    return `${plain} ${code}`;
  }
}

export function amountText(row: Amounts): string | null {
  const { amountMin, amountMax, currency } = row;
  if (amountMin !== null && amountMax !== null) {
    return amountMin === amountMax
      ? money(amountMax, currency)
      : fill(strings.calls.fromTo, {
          min: money(amountMin, currency),
          max: money(amountMax, currency),
        });
  }
  if (amountMax !== null) {
    return fill(strings.calls.upTo, { max: money(amountMax, currency) });
  }
  if (amountMin !== null) {
    return fill(strings.calls.from, { min: money(amountMin, currency) });
  }
  return null;
}
