/**
 * The month's AI spending against its limit. A month is the UTC month of the
 * clock, written YYYY-MM, as `recordSpending` stores it.
 */
import type { SettingsState } from "./documents.js";

type Spending = Pick<SettingsState, "spending" | "monthlyLimitEur">;

/** The month an instant falls in, as YYYY-MM. */
export function monthOf(instant: string): string {
  return new Date(instant).toISOString().slice(0, 7);
}

/** What has been spent on AI in a month, in euros. */
export function spentIn(
  settings: Pick<Spending, "spending">,
  month: string,
): number {
  return settings.spending.find((each) => each.month === month)?.eur ?? 0;
}

/** Whether AI must stop for the rest of the month. */
export function limitReached(settings: Spending, now: string): boolean {
  return spentIn(settings, monthOf(now)) >= settings.monthlyLimitEur;
}
