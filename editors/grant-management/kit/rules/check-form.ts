/**
 * Whether a funder's form that a person filled in and uploaded holds what
 * was confirmed: each answer, word for word, and each total. It works on the
 * text read from the file. When the file couldn't be read it says so, and
 * never passes the form unchecked in silence.
 */
import type { CodeFinding } from "./check-budget.js";
import { quoteIsOnPage } from "./quote-is-on-page.js";

export type ConfirmedForm = {
  answers: { rowId: string; text: string }[];
  totals: { label: string; amount: number }[];
};

export type ReadForm =
  | { readable: true; text: string }
  | { readable: false; problem: string };

const NUMBER = /\d[\d.,   ]*\d|\d/g;

/** Every amount a piece of text could mean, in cents: 12.500,00 and 12,500.00 are both 1250000. */
function amounts(text: string): Set<number> {
  const found = new Set<number>();
  for (const [token] of text.matchAll(NUMBER)) {
    const digits = token.replace(/[   ]/g, "");
    const last = Math.max(digits.lastIndexOf("."), digits.lastIndexOf(","));
    const whole = digits.replace(/[.,]/g, "");
    // No separator, or separators that only group thousands.
    found.add(Number(whole) * 100);
    if (last !== -1) {
      const decimals = digits.length - last - 1;
      if (decimals === 2) found.add(Number(whole));
      if (decimals === 1) found.add(Number(whole) * 10);
    }
  }
  return found;
}

export function checkForm(
  confirmed: ConfirmedForm,
  form: ReadForm,
): CodeFinding[] {
  if (!form.readable) {
    return [
      {
        check: "form.unreadable",
        blocks: false,
        rowId: null,
        text: `This form couldn't be read, so it wasn't checked. ${form.problem}`,
      },
    ];
  }
  const findings: CodeFinding[] = [];
  for (const answer of confirmed.answers) {
    if (!quoteIsOnPage(answer.text, null, [form.text])) {
      findings.push({
        check: "form.answer-differs",
        blocks: true,
        rowId: answer.rowId,
        text: "The form doesn't hold this answer as it was confirmed.",
      });
    }
  }
  const inForm = amounts(form.text);
  for (const total of confirmed.totals) {
    if (!inForm.has(Math.round(total.amount * 100))) {
      findings.push({
        check: "form.total-differs",
        blocks: true,
        rowId: null,
        text: `The form doesn't show ${total.label} as ${total.amount.toFixed(2)}.`,
      });
    }
  }
  return findings;
}
