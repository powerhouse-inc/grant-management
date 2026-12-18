import { describe, expect, it } from "vitest";
import { strings } from "../../../ui/strings.js";
import { fitNote, personSetDetails, summaryBy } from "../marks.js";
import { aCall } from "./fixtures.js";

describe("who wrote the call's summary", () => {
  it("marks a summary a reading wrote as AI's, even after a person corrected it", () => {
    expect(summaryBy(aCall({ reading: "READ", setByPerson: [] }))).toBe("AI");
    expect(
      summaryBy(aCall({ reading: "READ", setByPerson: ["summary"] })),
    ).toBe("AI_CORRECTED");
  });

  it("gives a summary a person wrote on a call never read to the person", () => {
    expect(
      summaryBy(
        aCall({
          reading: "NOT_READ",
          readWith: null,
          setByPerson: ["summary"],
        }),
      ),
    ).toBe("PERSON");
  });
});

describe("a job's note on the fit", () => {
  it("says whether the call fits, never a score, and when the note is older", () => {
    const call = aCall({ version: 3 });
    expect(
      fitNote({ fits: false, because: "Too large.", callVersion: 2 }, call),
    ).toEqual({ fits: false, because: "Too large.", older: true });
    expect(
      fitNote({ fits: true, because: "Small company.", callVersion: 3 }, call),
    ).toEqual({ fits: true, because: "Small company.", older: false });
    expect(fitNote(undefined, call)).toBeNull();
  });
});

describe("details a person set", () => {
  it("names them as the dialog does, without ids or the AI rule", () => {
    expect(
      personSetDetails(
        aCall({ setByPerson: ["title", "aiRule", "sourceId", "summary"] }),
      ),
    ).toEqual([strings.call.fieldTitle, strings.call.fieldSummary]);
  });

  it("doesn't count the link a call was added by as a correction", () => {
    const page = "https://northwind.example/calls/open-tools-3";
    const addedByLink = aCall({
      url: page,
      setByPerson: ["url"],
      files: [{ ...aCall().files[0], id: "file-page", name: page, url: page }],
    });
    expect(personSetDetails(addedByLink)).toEqual([]);
  });

  it("still names the link when a person changed it to another page", () => {
    const corrected = aCall({
      url: "https://northwind.example/calls/open-tools-3/details",
      setByPerson: ["url"],
      files: [
        {
          ...aCall().files[0],
          id: "file-page",
          name: "page",
          url: "https://northwind.example/calls/open-tools-3",
        },
      ],
    });
    expect(personSetDetails(corrected)).toEqual([strings.call.fieldLink]);
  });
});
