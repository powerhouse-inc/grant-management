/**
 * Version 1 of the Grant Source document model: its metadata, state types
 * and initial state. One per place we watch for calls or winners.
 */
import { defineDocumentModel, ph } from "document-model";

export const SourceReader = ph.enum("SourceReader", {
  description: "Which code reads the source.",
  values: ["EU_PORTAL", "WEB_PAGE", "CORDIS"],
});

export const SourceGives = ph.enum("SourceGives", {
  values: ["CALLS", "WINNERS"],
});

export const SourceProblem = ph.enum("SourceProblem", {
  values: ["UNREACHABLE", "REFUSED", "EMPTY", "FAR_FEWER", "UNREADABLE"],
});

export const grantSourceModel = defineDocumentModel({
  id: "grant-management/source",
  name: "Grant Source",
  description:
    "A place we watch for funding calls or lists of winners, with the result of its last check.",
  extension: "",
  version: 1,
  author: {
    name: "Powerhouse",
    website: "https://www.powerhouse.io/",
  },
  scopes: {
    global: {
      schema: ph.object("GrantSourceState", {
        fields: {
          title: ph.String(),
          url: ph.URL(),
          reader: ph.ref(SourceReader, {
            description:
              "Empty for a source whose calls a person adds by hand.",
          }),
          gives: ph.ref(SourceGives, { required: true }),
          active: ph.Boolean({ required: true }),
          fingerprint: ph.String({
            description:
              "Tells whether a web page changed since the last good check.",
          }),
          lastCheckAt: ph.DateTime(),
          lastGoodAt: ph.DateTime({
            description:
              "The last time the source worked. Shown when it fails.",
          }),
          lastGoodCount: ph.Int({
            description:
              "How many items the last good check found. Spots a sudden drop.",
          }),
          problem: ph.ref(SourceProblem, {
            description: "Empty when all is well.",
          }),
        },
      }),
      initialValue: {
        title: null,
        url: null,
        reader: null,
        gives: "CALLS",
        active: true,
        fingerprint: null,
        lastCheckAt: null,
        lastGoodAt: null,
        lastGoodCount: null,
        problem: null,
      },
    },
  },
});
