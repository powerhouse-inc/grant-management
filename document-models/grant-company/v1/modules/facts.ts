/**
 * The company's facts. A person or a job sets a fact with its source. Only a
 * person confirms one, and a confirmed value can't be replaced by a different
 * one: a person removes it first, or names it in `replaces`. A value a model
 * found stays marked as the model's after a person changes it.
 */
import { signatureOf } from "../../../signature.js";
import { ph } from "document-model";
import {
  FactKey,
  FactMaker,
  FactsOutcomeKind,
  grantCompanyModel,
  SourceRefInput,
} from "../definition.js";
import {
  ConfirmedFactDiffers,
  FactNotFound,
  NoSigner,
  WrongValueType,
} from "../errors.js";

const NUMBER = /^\d+(\.\d+)?$/;
const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/** What a value must look like for each key. Any other key takes any text. */
const SHAPES: Partial<
  Record<string, { test: (value: string) => boolean; hint: string }>
> = {
  PARTICIPANT_CODE: {
    test: (value) => /^\d{9}$/.test(value),
    hint: "nine digits",
  },
  COUNTRY: {
    test: (value) => /^[A-Z]{2}$/.test(value),
    hint: "two capital letters, such as SI",
  },
  REGISTERED_ON: {
    test: (value) => DAY.test(value),
    hint: "a day as YYYY-MM-DD",
  },
  SIZE: {
    test: (value) => ["MICRO", "SMALL", "MEDIUM", "LARGE"].includes(value),
    hint: "MICRO, SMALL, MEDIUM or LARGE",
  },
  EMPLOYEES: {
    test: (value) => NUMBER.test(value),
    hint: "a number, zero or more",
  },
  RESEARCH_STAFF: {
    test: (value) => NUMBER.test(value),
    hint: "a number, zero or more",
  },
  TURNOVER: {
    test: (value) => NUMBER.test(value),
    hint: "an amount, zero or more",
  },
  BALANCE_SHEET_TOTAL: {
    test: (value) => NUMBER.test(value),
    hint: "an amount, zero or more",
  },
  SHARE_CAPITAL: {
    test: (value) => NUMBER.test(value),
    hint: "an amount, zero or more",
  },
  CODE_PAGE: {
    test: (value) =>
      /^https:\/\/(www\.)?github\.com\/[\w.-]+(\/[\w.-]+)?\/?$/.test(value),
    hint: "a GitHub address, such as https://github.com/acme",
  },
};

type Subject = { key: string; label?: string | null; year?: number | null };

type Maker = "MODEL" | "PERSON";

/** Who found a fact. Older facts don't say: a source other than a person then means a model. */
function makerOf(fact: {
  madeBy?: Maker | null;
  source: { kind: string };
}): Maker {
  return fact.madeBy ?? (fact.source.kind === "PERSON" ? "PERSON" : "MODEL");
}

/** Two facts are about the same thing when key and year match, and the label too for OTHER. */
function sameSubject(a: Subject, b: Subject): boolean {
  if (a.key !== b.key || (a.year ?? null) !== (b.year ?? null)) return false;
  return a.key !== "OTHER" || (a.label ?? null) === (b.label ?? null);
}

export const grantCompanyFacts = grantCompanyModel.module("facts", {
  description: "Facts about the company, each with its source",
  operations: ({ global }) => ({
    setFact: global({
      description:
        "Add a fact, or change the unconfirmed one with this id. A confirmed fact doesn't change: the same value does nothing, and a different one is refused, unless the new fact names it in replaces.",
      input: ph.input({
        fields: {
          id: ph.OID({ required: true }),
          key: ph.ref(FactKey, { required: true }),
          label: ph.String(),
          year: ph.Int(),
          value: ph.String({ required: true }),
          source: ph.ref(SourceRefInput, { required: true }),
          madeBy: ph.ref(FactMaker, {
            description:
              "PERSON when a person enters it. Left out, a source other than PERSON means a model.",
          }),
          replaces: ph.OID({
            description:
              "A fact this one corrects, confirmed or not. It is removed, and a model's mark carries over.",
          }),
        },
      }),
      errors: [WrongValueType, ConfirmedFactDiffers, FactNotFound],
      reduce(state, input, { errors }) {
        const value = input.value.trim();
        const shape = SHAPES[input.key];
        if (value === "" || (shape !== undefined && !shape.test(value))) {
          throw new errors.WrongValueType(
            shape === undefined
              ? "A fact needs a value."
              : `${input.key} must be ${shape.hint}.`,
          );
        }
        const replaces = input.replaces ?? null;
        const replaced =
          replaces === null
            ? undefined
            : state.facts.find((fact) => fact.id === replaces);
        if (replaces !== null && replaced === undefined) {
          throw new errors.FactNotFound(`No fact has id ${replaces}.`);
        }
        const confirmed = state.facts.find(
          (fact) =>
            fact.confirmedBy != null &&
            fact.id !== replaces &&
            (fact.id === input.id || sameSubject(fact, input)),
        );
        if (
          confirmed !== undefined &&
          (confirmed.value !== value || !sameSubject(confirmed, input))
        ) {
          throw new errors.ConfirmedFactDiffers(
            `A person confirmed "${confirmed.value}" for ${confirmed.key}. Remove that fact before setting another value.`,
          );
        }
        if (replaced !== undefined) {
          state.facts = state.facts.filter((fact) => fact.id !== replaces);
        }
        const index = state.facts.findIndex((fact) => fact.id === input.id);
        // A confirmed fact stays exactly as the person confirmed it, source included.
        if (index !== -1 && state.facts[index].confirmedBy != null) return;
        const earlier =
          replaced ?? (index === -1 ? undefined : state.facts[index]);
        const asked: Maker =
          input.madeBy ?? (input.source.kind === "PERSON" ? "PERSON" : "MODEL");
        const byModelBefore =
          earlier !== undefined && makerOf(earlier) === "MODEL";
        const fact = {
          id: input.id,
          key: input.key,
          label: input.label ?? null,
          year: input.year ?? null,
          value,
          source: {
            kind: input.source.kind,
            documentId: input.source.documentId ?? null,
            fileId: input.source.fileId ?? null,
            url: input.source.url ?? null,
            page: input.source.page ?? null,
            quote: input.source.quote ?? null,
            seenAt: input.source.seenAt,
          },
          confirmedBy: null,
          // What a model found stays the model's, marked as changed by a person.
          madeBy: byModelBefore ? ("MODEL" as const) : asked,
          edited:
            byModelBefore && (asked === "PERSON" || earlier.edited === true),
        };
        if (index === -1) state.facts.push(fact);
        else state.facts[index] = fact;
      },
    }),

    confirmFact: global({
      description:
        "A person agrees with a fact. Who confirmed comes from the signature.",
      input: ph.input({ fields: { id: ph.OID({ required: true }) } }),
      errors: [FactNotFound, NoSigner],
      reduce(state, input, { action, errors }) {
        const fact = state.facts.find((each) => each.id === input.id);
        if (fact === undefined) {
          throw new errors.FactNotFound(`No fact has id ${input.id}.`);
        }
        const signer = signatureOf(action)?.user?.address;
        if (!signer) {
          throw new errors.NoSigner("Sign in to confirm a fact.");
        }
        fact.confirmedBy = signer.toLowerCase();
      },
    }),

    removeFact: global({
      description: "Remove a fact, confirmed or not.",
      input: ph.input({ fields: { id: ph.OID({ required: true }) } }),
      errors: [FactNotFound],
      reduce(state, input, { errors }) {
        const facts = state.facts.filter((fact) => fact.id !== input.id);
        if (facts.length === state.facts.length) {
          throw new errors.FactNotFound(`No fact has id ${input.id}.`);
        }
        state.facts = facts;
      },
    }),

    requestFacts: global({
      description:
        "Ask for missing facts to be looked for. Forgets how the last search ended.",
      input: ph.input({ fields: { at: ph.DateTime({ required: true }) } }),
      reduce(state, input) {
        state.factsAskedAt = input.at;
        state.factsOutcome = null;
      },
    }),

    finishFacts: global({
      description:
        "The search for facts has ended, and how. Without an outcome and its time, how it ended stays unknown.",
      input: ph.input({
        fields: {
          at: ph.DateTime(),
          outcome: ph.ref(FactsOutcomeKind),
          count: ph.Int({ description: "How many facts were set." }),
          reason: ph.String({
            description: "Why it stopped, as a short code.",
          }),
        },
      }),
      reduce(state, input) {
        state.factsAskedAt = null;
        state.factsOutcome =
          input.outcome != null && input.at != null
            ? {
                at: input.at,
                outcome: input.outcome,
                count: input.count ?? null,
                reason: input.reason ?? null,
              }
            : null;
      },
    }),
  }),
});
