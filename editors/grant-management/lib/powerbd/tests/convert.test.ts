import { describe, expect, it } from "vitest";
import {
  POWERBD_CONTACT_TYPE,
  POWERBD_OPPORTUNITY_TYPE,
  POWERBD_RELATIONSHIP,
  convertPowerBdOpportunity,
  globalStateOf,
  isPowerBdNote,
  POWERBD_NOTE_FILE,
  powerBdLeadActions,
} from "../convert.js";

const funders = new Map([["contact-harbour", "Harbour Fund"]]);
const LINK_BASE = "https://connect.example/d/powerhouse";

const opportunity = (
  id: string,
  global: Record<string, unknown>,
): { id: string; state: unknown } => ({
  id,
  state: { global: { rolling: false, status: "PREPARING", ...global } },
});

describe("Power BD conversion", () => {
  it("names the model and relationship types", () => {
    expect(POWERBD_OPPORTUNITY_TYPE).toBe("powerbd/opportunity");
    expect(POWERBD_CONTACT_TYPE).toBe("powerbd/contact");
    expect(POWERBD_RELATIONSHIP).toBe("powerbd-opportunity");
  });

  it("reads the shared state with or without the global wrapper", () => {
    expect(globalStateOf({ state: { global: { name: "A" } } })).toEqual({
      name: "A",
    });
    expect(globalStateOf({ state: { name: "B" } })).toEqual({ name: "B" });
    expect(globalStateOf({})).toEqual({});
  });

  it("maps the lead's facts, dates and Power BD link", () => {
    const converted = convertPowerBdOpportunity(
      opportunity("opp-harbour-2027", {
        name: "Harbour Open Tools 2027",
        funderId: "contact-harbour",
        programme: { id: "vault-1", title: "Open Tools" },
        roundLabel: "Spring round",
        whereToApply: "https://harbour.example/apply",
        amount: 250000,
        currency: "eur",
        fundingRate: 70,
        rolling: true,
        status: "PREPARING",
        roundOpenedAt: "2026-09-01T07:00:00.000Z",
        steps: [
          {
            id: "step-cutoff",
            kind: "CUT_OFF",
            at: "2027-03-15T12:00:00.000Z",
            timeZone: "Europe/Vienna",
          },
          {
            id: "step-result",
            kind: "EXPECTED_RESULT",
            at: "2027-06-01T00:00:00.000Z",
            timeZone: "UTC",
          },
          {
            id: "step-interview",
            kind: "INTERVIEW",
            at: "2027-04-01T10:00:00.000Z",
            timeZone: "Europe/Vienna",
          },
        ],
      }),
      { funders, linkBase: LINK_BASE },
    );

    expect(converted).toEqual({
      sourceId: "opp-harbour-2027",
      title: "Harbour Open Tools 2027",
      status: "OPEN",
      powerBdUrl: `${LINK_BASE}/opp-harbour-2027`,
      details: {
        externalId: "opp-harbour-2027",
        title: "Harbour Open Tools 2027",
        funder: "Harbour Fund",
        programme: "Open Tools",
        url: "https://harbour.example/apply",
        rolling: true,
        amountMin: 250000,
        amountMax: 250000,
        currency: "EUR",
        fundingRate: 70,
      },
      dates: [
        {
          id: "powerbd-opens-opp-harbour-2027",
          kind: "OPENS",
          at: "2026-09-01T07:00:00.000Z",
          timeKnown: true,
          timeZone: "UTC",
        },
        {
          id: "step-cutoff",
          kind: "CUT_OFF",
          at: "2027-03-15T12:00:00.000Z",
          timeKnown: true,
          timeZone: "Europe/Vienna",
        },
        {
          id: "step-result",
          kind: "RESULT",
          at: "2027-06-01T00:00:00.000Z",
          timeKnown: false,
          timeZone: "UTC",
        },
      ],
      conditions: [],
    });

    const actions = powerBdLeadActions(converted);
    expect(actions.map((action) => action.type)).toEqual([
      "CORRECT_DETAILS",
      "ADD_DATE",
      "ADD_DATE",
      "ADD_DATE",
    ]);
    expect(actions[0]?.input).toEqual(converted.details);
    expect(actions[1]?.input).toEqual(converted.dates[0]);
  });

  it("maps Power BD conditions to conditions marked as our notes, with no file to fetch", () => {
    const converted = convertPowerBdOpportunity(
      opportunity("opp-cond", {
        name: "Harbour Call",
        conditions: [
          { id: "c1", kind: "LEGAL_FORM", text: "Be registered in the EU." },
          { id: "c2", kind: "PURPOSE", text: "   " },
          { id: "c3", kind: "COUNTRY", text: "Partner from Slovenia." },
        ],
      }),
      { linkBase: LINK_BASE },
    );
    expect(converted.conditions).toEqual([
      {
        id: "powerbd-opp-cond-condition-1",
        number: "BD-1",
        text: "Be registered in the EU.",
      },
      {
        id: "powerbd-opp-cond-condition-2",
        number: "BD-2",
        text: "Partner from Slovenia.",
      },
    ]);
    const actions = powerBdLeadActions(converted);
    expect(actions.map((action) => action.type)).toEqual([
      "CORRECT_DETAILS",
      "ADD_ITEM",
      "ADD_ITEM",
    ]);
    expect(actions[1]?.input).toEqual({
      condition: {
        id: "powerbd-opp-cond-condition-1",
        number: "BD-1",
        text: "Be registered in the EU.",
        appliesTo: "EVERYONE",
        checkedBy: "DOCUMENT",
        source: {
          fileId: POWERBD_NOTE_FILE,
          words: "Be registered in the EU.",
        },
      },
    });
    expect(isPowerBdNote({ fileId: POWERBD_NOTE_FILE })).toBe(true);
    // Calls imported before kept the record's id as the quote's file.
    expect(isPowerBdNote({ fileId: "powerbd-record-opp-cond" })).toBe(true);
    expect(isPowerBdNote({ fileId: "file-guide" })).toBe(false);
  });

  it("leaves out missing facts and keeps an expected opening as a day", () => {
    const converted = convertPowerBdOpportunity(
      opportunity("opp-watch", {
        funderId: "missing-contact",
        whereToApply: "portal.example/apply",
        expectedOpening: "2027-01-15",
        amount: -5,
        currency: "EURO",
        fundingRate: 120,
        status: "WATCHING",
        steps: [
          {
            id: "step-loi",
            kind: "LETTER_OF_INTENT",
            at: "2027-02-01T17:00:00.000Z",
            timeZone: "Europe/Lisbon",
          },
          { id: "step-bad", kind: "STAGE", at: "not a date" },
          { id: "step-odd", kind: "SOMETHING_ELSE" },
        ],
      }),
      { funders, linkBase: `${LINK_BASE}/` },
    );

    // The placeholder names the lead, but is never stored as a person's title.
    expect(converted.title).toBe("Untitled funding opportunity");
    expect(converted.status).toBe("UPCOMING");
    expect(converted.details).toEqual({
      externalId: "opp-watch",
      rolling: false,
      url: "https://portal.example/apply",
    });
    expect(converted.conditions).toEqual([]);
    expect(converted.dates).toEqual([
      {
        id: "powerbd-opens-opp-watch",
        kind: "OPENS",
        at: "2027-01-15T00:00:00.000Z",
        timeKnown: false,
        timeZone: "UTC",
      },
      {
        id: "step-loi",
        kind: "CUT_OFF",
        at: "2027-02-01T17:00:00.000Z",
        timeKnown: true,
        timeZone: "Europe/Lisbon",
      },
    ]);
  });

  it("falls back for an unknown status and keeps our own decisions open", () => {
    const noGo = convertPowerBdOpportunity(
      opportunity("opp-no-go", { name: "District Heat", status: "NO_GO" }),
      { linkBase: LINK_BASE },
    );
    // Our own stage isn't the funder's word, so the reading sets the status.
    expect(noGo.status).toBe("OPEN");
    expect(noGo.details.status).toBeUndefined();
    const withdrawn = convertPowerBdOpportunity(
      opportunity("opp-withdrawn", { name: "Old Call", status: "WITHDRAWN" }),
      { linkBase: LINK_BASE },
    );
    expect(withdrawn.status).toBe("OPEN");
    const deciding = convertPowerBdOpportunity(
      opportunity("opp-deciding", {
        name: "Deciding Call",
        status: "DECIDING",
      }),
      { linkBase: LINK_BASE },
    );
    expect(deciding.status).toBe("OPEN");
    const awarded = convertPowerBdOpportunity(
      opportunity("opp-awarded", { name: "Won Call", status: "AWARDED" }),
      { linkBase: LINK_BASE },
    );
    expect(awarded.details.status).toBe("CLOSED");

    const converted = convertPowerBdOpportunity(
      opportunity("opp-odd", {
        name: " ",
        status: "ODD",
        currency: "CHF",
        funderId: "contact-harbour",
        programme: { id: "vault-1", title: "Grid" },
        steps: [
          { id: "same", kind: "CUT_OFF", at: "2027-03-01T00:00:00.000Z" },
          { id: "same", kind: "FULL_PROPOSAL", at: "2027-04-01T00:00:00.000Z" },
        ],
      }),
      { funders: { "contact-harbour": "Harbour Fund" }, linkBase: LINK_BASE },
    );
    expect(converted.title).toBe("Grid");
    expect(converted.status).toBe("UPCOMING");
    expect(converted.details).toMatchObject({
      currency: "CHF",
      funder: "Harbour Fund",
      programme: "Grid",
    });
    expect(converted.details.title).toBeUndefined();
    expect(converted.dates.map((date) => date.id)).toEqual(["same", "same-1"]);
    expect(converted.dates.map((date) => date.timeZone)).toEqual([
      "UTC",
      "UTC",
    ]);
    // Midnight UTC with no zone named is a day, not a known time.
    expect(converted.dates.map((date) => date.timeKnown)).toEqual([
      false,
      false,
    ]);
  });

  it("imports a step given as a day as a day in its own zone", () => {
    const converted = convertPowerBdOpportunity(
      opportunity("opp-day", {
        name: "Day Call",
        roundOpenedAt: "2027-01-10",
        steps: [
          {
            id: "s1",
            kind: "CUT_OFF",
            at: "2027-03-01",
            timeZone: "Europe/Vienna",
          },
          {
            id: "s2",
            kind: "CUT_OFF",
            at: "2027-04-01T00:00:00.000Z",
            timeZone: "Europe/Vienna",
          },
        ],
      }),
      { linkBase: LINK_BASE },
    );
    expect(converted.dates).toEqual([
      {
        id: "powerbd-opens-opp-day",
        kind: "OPENS",
        at: "2027-01-10T00:00:00.000Z",
        timeKnown: false,
        timeZone: "UTC",
      },
      {
        id: "s1",
        kind: "CUT_OFF",
        at: "2027-03-01T00:00:00.000Z",
        timeKnown: false,
        timeZone: "Europe/Vienna",
      },
      {
        id: "s2",
        kind: "CUT_OFF",
        at: "2027-04-01T00:00:00.000Z",
        timeKnown: true,
        timeZone: "Europe/Vienna",
      },
    ]);
  });

  it("refuses an opportunity without an id or a link base", () => {
    expect(() =>
      convertPowerBdOpportunity(
        { id: "", state: { global: {} } },
        { linkBase: LINK_BASE },
      ),
    ).toThrow(/no id/);
    expect(() =>
      convertPowerBdOpportunity(opportunity("opp-1", {}), {
        linkBase: "///",
      }),
    ).toThrow(/empty/);
  });
});
