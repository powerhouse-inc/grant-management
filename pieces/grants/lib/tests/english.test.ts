import { describe, expect, it } from "vitest";
import {
  callEnglish,
  callTexts,
  companyEnglish,
  companyTexts,
  fingerprint,
  readsAsEnglish,
} from "../english.js";

const fact = (key: string, value: string) =>
  ({ key, value }) as Parameters<typeof companyTexts>[0]["facts"][number];
const award = (project: string) =>
  ({ project }) as Parameters<typeof companyTexts>[0]["awards"][number];

describe("whether a text reads as English", () => {
  it("knows English when it sees enough of it", () => {
    expect(
      readsAsEnglish(
        "The fund supports projects that build storage for the grid and are ready within two years.",
      ),
    ).toBe(true);
  });

  it("doesn't take other languages for English", () => {
    for (const text of [
      "Sofinanciranje razvoja baterijskih sistemov za shranjevanje energije v omrežjih in podjetjih.",
      "Gefördert werden Speichersysteme für das Stromnetz und die Industrie in der Region.",
      "Le fonds soutient les projets de stockage pour le réseau et les entreprises de la région.",
      "Il bando finanzia i progetti di accumulo per la rete e le imprese della regione.",
      "La convocatoria financia los proyectos de almacenamiento para la red y las empresas.",
    ])
      expect(readsAsEnglish(text), text).toBe(false);
  });

  it("leaves a text too short to tell, or English mixed with much else, to a model", () => {
    expect(readsAsEnglish("Pilot lines for small makers")).toBe(false);
    expect(readsAsEnglish("")).toBe(false);
    expect(
      readsAsEnglish(
        "Razpis za the development of sistemov za shranjevanje in podjetja na območju",
      ),
    ).toBe(false);
  });
});

describe("a translation's fingerprint", () => {
  it("is the same for the same texts and differs when one changes", () => {
    expect(fingerprint(["a", "b"])).toBe(fingerprint(["a", "b"]));
    expect(fingerprint(["a", "b"])).not.toBe(fingerprint(["a", "c"]));
    // The texts are kept apart: moving a word from one to the next counts.
    expect(fingerprint(["ab", ""])).not.toBe(fingerprint(["a", "b"]));
    expect(fingerprint([null, undefined])).toMatch(/^[0-9a-f]{8}$/);
  });
});

describe("the English ranking uses", () => {
  const call = { title: "Javni razpis", summary: "Povzetek" };
  const basis = fingerprint(callTexts(call));
  const at = "2027-03-01T06:00:00.000Z";

  it("uses a call's English only while it matches the call's words", () => {
    const english = {
      from: "sl",
      title: "Public call",
      summary: "Summary",
      basis,
      at,
    };
    expect(callEnglish({ ...call, english })).toEqual([
      "Public call",
      "Summary",
    ]);
    expect(
      callEnglish({
        ...call,
        english: { ...english, title: null, summary: null },
      }),
    ).toEqual(["", ""]);
    expect(callEnglish({ ...call, summary: "Nov", english })).toEqual([]);
    expect(
      callEnglish({ ...call, english: { ...english, from: "en" } }),
    ).toEqual([]);
    expect(callEnglish({ ...call, english: null })).toEqual([]);
    expect(callEnglish(call)).toEqual([]);
  });

  it("reads what a company does and its projects, and uses its English while they match", () => {
    const company = {
      facts: [
        fact("MAIN_ACTIVITY", "Razvijamo"),
        fact("NAME", "Severni d.o.o."),
        fact("OTHER", "Pilotne linije"),
      ],
      awards: [award("Projekt Sever")],
    };
    expect(companyTexts(company)).toEqual([
      "Razvijamo",
      "Pilotne linije",
      "Projekt Sever",
    ]);
    const english = {
      from: "sl",
      text: "We develop",
      basis: fingerprint(companyTexts(company)),
      at,
    };
    expect(companyEnglish({ ...company, english })).toBe("We develop");
    expect(companyEnglish({ ...company, awards: [], english })).toBe("");
    expect(
      companyEnglish({ ...company, english: { ...english, from: "en" } }),
    ).toBe("");
    expect(companyEnglish(company)).toBe("");
  });
});
