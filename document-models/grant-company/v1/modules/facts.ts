/**
 * The company's facts. A person or a job sets a fact with its source. Only a
 * person confirms one, and a confirmed value can't be replaced by a different
 * one: a person removes it first.
 */
import { ph } from "document-model";
import { FactKey, grantCompanyModel, SourceRefInput } from "../definition.js";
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
};

type Subject = { key: string; label?: string | null; year?: number | null };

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
        "Add a fact, or change the unconfirmed one with this id. A confirmed fact doesn't change: the same value does nothing, and a different one is refused.",
      input: ph.input({
        fields: {
          id: ph.OID({ required: true }),
          key: ph.ref(FactKey, { required: true }),
          label: ph.String(),
          year: ph.Int(),
          value: ph.String({ required: true }),
          source: ph.ref(SourceRefInput, { required: true }),
        },
      }),
      errors: [WrongValueType, ConfirmedFactDiffers],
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
        const confirmed = state.facts.find(
          (fact) =>
            fact.confirmedBy != null &&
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
        const index = state.facts.findIndex((fact) => fact.id === input.id);
        // A confirmed fact stays exactly as the person confirmed it, source included.
        if (index !== -1 && state.facts[index].confirmedBy != null) return;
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
        const signer = action.context?.signer?.user.address;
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
      description: "Ask for missing facts to be looked for.",
      input: ph.input({ fields: { at: ph.DateTime({ required: true }) } }),
      reduce(state, input) {
        state.factsAskedAt = input.at;
      },
    }),

    finishFacts: global({
      description: "The search for facts has ended.",
      input: ph.input({ fields: {} }),
      reduce(state) {
        state.factsAskedAt = null;
      },
    }),
  }),
});
