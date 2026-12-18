import { describe, expect, it } from "vitest";
import { readCall } from "../call.js";
import { writeInHint } from "../language.js";

describe("which language a person writes a row in", () => {
  it("names the one language the call takes", () => {
    expect(writeInHint(["sl"])).toBe(
      "This call takes applications in Slovenian only. Write the answer in Slovenian.",
    );
  });

  it("names several, and says one of them will do", () => {
    expect(writeInHint(["sl", "de", "fr", "de"])).toBe(
      "This call takes applications in Slovenian, German or French only. Write the answer in one of them.",
    );
    expect(writeInHint(["sl", "de"])).toContain("Slovenian or German only");
  });

  it("says nothing when English will do or the call names none", () => {
    expect(writeInHint([])).toBeNull();
    expect(writeInHint([" "])).toBeNull();
    expect(writeInHint(["sl", "en"])).toBeNull();
    expect(writeInHint(["en-GB"])).toBeNull();
  });

  it("shows a code it has no name for as it is", () => {
    expect(writeInHint(["not a code"])).toContain("in not a code only");
    expect(writeInHint(["qaa"])).toContain("in qaa only");
  });

  it("reads the languages from the call, skipping what isn't one", () => {
    expect(
      readCall("call-1", { languages: ["sl", "", 7, "de"] })?.languages,
    ).toStrictEqual(["sl", "de"]);
    expect(readCall("call-1", {})?.languages).toStrictEqual([]);
  });
});
