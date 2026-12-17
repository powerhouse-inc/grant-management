/**
 * A condition's test, in the words a person reads on the condition's card:
 * which company fact code checks, how, and against what.
 */
import { strings } from "../../ui/strings.js";
import { fill } from "./text.js";
import type { FactTest } from "./types.js";

const text = strings.call;

const FACTS: Record<FactTest["fact"], string> = {
  COUNTRY: text.factCountry,
  REGION: text.factRegion,
  LEGAL_FORM: text.factLegalForm,
  REGISTERED_ON: text.factRegisteredOn,
  MAIN_ACTIVITY: text.factMainActivity,
  SIZE: text.factSize,
  EMPLOYEES: text.factEmployees,
  TURNOVER: text.factTurnover,
  BALANCE_SHEET_TOTAL: text.factBalanceSheetTotal,
  SHARE_CAPITAL: text.factShareCapital,
  RESEARCH_STAFF: text.factResearchStaff,
  EARLIER_AWARD: text.factEarlierAward,
};

const OPS: Record<FactTest["op"], string> = {
  ONE_OF: text.opOneOf,
  NONE_OF: text.opNoneOf,
  AT_LEAST: text.opAtLeast,
  AT_MOST: text.opAtMost,
  BETWEEN: text.opBetween,
};

/** Such as "Code checks: Employees at most 250" or "… Turnover in 2025 between 1000 and 5000". */
export function testInWords(test: FactTest): string {
  const values =
    test.op === "BETWEEN" && test.values.length === 2
      ? fill(text.testBetweenValues, {
          low: test.values[0] ?? "",
          high: test.values[1] ?? "",
        })
      : test.values.join(", ");
  const parts = {
    fact: FACTS[test.fact],
    op: OPS[test.op],
    values,
    year: test.year ?? "",
  };
  return fill(test.year == null ? text.testLine : text.testLineYear, parts);
}
