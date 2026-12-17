/**
 * What the call is: its title, funder, amounts, status and the funder's rule
 * on AI. A job reads these and a person corrects them. A person's fields are
 * remembered in `setByPerson`, and a job skips those. A ban on AI that a job
 * reads is the one exception: it replaces a person's weaker rule.
 */
import { ph, type SourceOf } from "document-model";
import {
  AiRuleInput,
  AiRuleKind,
  CallStatus,
  DETAIL_FIELDS,
  type GrantCallState,
  QuoteInput,
  REQUIRED_DETAIL_FIELDS,
  grantCallModel,
} from "../definition.js";
import { InvalidRange } from "../errors.js";
import { quoteOrNull, same } from "../values.js";

type DetailField = (typeof DETAIL_FIELDS)[number];
type Details = Pick<SourceOf<typeof GrantCallState>, DetailField>;
type DetailsGiven = { [Field in DetailField]?: Details[Field] | null };
type AiRuleKindValue = SourceOf<typeof AiRuleKind>;

const detailFields = {
  externalId: ph.String(),
  sourceId: ph.PHID(),
  title: ph.String(),
  funder: ph.String(),
  programme: ph.String(),
  url: ph.URL(),
  summary: ph.String(),
  languages: ph.list(ph.String({ required: true })),
  status: ph.ref(CallStatus),
  rolling: ph.Boolean(),
  amountMin: ph.Money(),
  amountMax: ph.Money(),
  currency: ph.Currency(),
  fundingRate: ph.Percentage(),
  threshold: ph.Float(),
};

/** The funder's rules on AI, from the least strict to the strictest. */
const BY_STRICTNESS: readonly AiRuleKindValue[] = [
  "ALLOWED",
  "DISCLOSE",
  "NOT_STATED",
  "BANNED",
];

function isStricter(rule: AiRuleKindValue, than: AiRuleKindValue): boolean {
  return BY_STRICTNESS.indexOf(rule) > BY_STRICTNESS.indexOf(than);
}

/** The given details that `wanted` accepts, as a change to the state. */
function pickDetails(
  given: DetailsGiven,
  wanted: (field: DetailField, value: unknown) => boolean,
): Partial<Details> {
  const patch: Partial<Details> = {};
  for (const field of DETAIL_FIELDS) {
    const value = given[field];
    if (wanted(field, value)) Object.assign(patch, { [field]: value });
  }
  return patch;
}

function assertRange(
  amounts: Pick<Partial<Details>, "amountMin" | "amountMax">,
) {
  const { amountMin, amountMax } = amounts;
  if ([amountMin, amountMax].some((amount) => amount != null && amount < 0)) {
    throw new InvalidRange("An amount can't be negative.");
  }
  if (amountMin != null && amountMax != null && amountMin > amountMax) {
    throw new InvalidRange(
      `The lowest amount, ${amountMin}, is above the highest, ${amountMax}.`,
    );
  }
}

export const grantCallDetails = grantCallModel.module("details", {
  description: "Title, funder, amounts, status and the funder's rule on AI",
  operations: ({ global }) => ({
    setCallDetails: global({
      description:
        "A job's reading of the call's details. Fields a person set stay as they are. A missing field is left alone.",
      input: ph.input({ fields: detailFields }),
      errors: [InvalidRange],
      reduce(state, input) {
        const patch = pickDetails(
          input,
          (field, value) => value != null && !state.setByPerson.includes(field),
        );
        assertRange({
          amountMin: state.amountMin,
          amountMax: state.amountMax,
          ...patch,
        });
        Object.assign(state, patch);
      },
    }),

    setCallAiRule: global({
      description:
        "A job's reading of the funder's rule on AI. Once the call has a rule, only a stricter one replaces it: BANNED, then NOT_STATED, then DISCLOSE, then ALLOWED. A rule a person set stays as it is, with one exception: a ban always replaces a weaker rule. The rule is then the job's reading and no longer marked as set by a person.",
      input: ph.input({
        fields: {
          rule: ph.ref(AiRuleKind, { required: true }),
          source: ph.ref(QuoteInput),
        },
      }),
      reduce(state, input) {
        // A ban the funder wrote down must not wait for a person to notice it.
        const held =
          state.setByPerson.includes("aiRule") && input.rule !== "BANNED";
        if (held) return;
        if (
          state.aiRule != null &&
          !isStricter(input.rule, state.aiRule.rule)
        ) {
          return;
        }
        state.aiRule = {
          rule: input.rule,
          source: quoteOrNull(input.source),
        };
        state.setByPerson = state.setByPerson.filter(
          (field) => field !== "aiRule",
        );
        state.version += 1;
      },
    }),

    correctDetails: global({
      description:
        "A person sets any of the details or the rule on AI, and jobs leave those alone from then on. The one exception is the rule on AI: a job that reads a ban replaces a weaker rule, and a person can set it back. Null empties a detail that can be empty. A field left out is not changed.",
      input: ph.input({
        fields: { ...detailFields, aiRule: ph.ref(AiRuleInput) },
      }),
      errors: [InvalidRange],
      reduce(state, input) {
        const patch = pickDetails(
          input,
          (field, value) =>
            value !== undefined &&
            (value !== null || !REQUIRED_DETAIL_FIELDS.includes(field)),
        );
        assertRange({
          amountMin: state.amountMin,
          amountMax: state.amountMax,
          ...patch,
        });
        Object.assign(state, patch);
        const set = Object.keys(patch);
        if (input.aiRule != null) {
          const aiRule = {
            rule: input.aiRule.rule,
            source: quoteOrNull(input.aiRule.source),
          };
          if (!same(state.aiRule, aiRule)) state.version += 1;
          state.aiRule = aiRule;
          set.push("aiRule");
        }
        for (const field of set) {
          if (!state.setByPerson.includes(field)) state.setByPerson.push(field);
        }
      },
    }),
  }),
});
