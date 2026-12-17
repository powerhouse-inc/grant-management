import { describe, expect, it } from "vitest";
import {
  POWERBD_CONTACT_TYPE,
  POWERBD_OPPORTUNITY_TYPE,
  POWERBD_RELATIONSHIP,
  convertPowerBdOpportunity,
  globalStateOf,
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
      powerBdUrl: `${LINK_BASE}/opp-harbour-2027`,
      details: {
        externalId: "opp-harbour-2027",
        title: "Harbour Open Tools 2027",
        funder: "Harbour Fund",
        programme: "Open Tools · Spring round",
        url: "https://harbour.example/apply",
        status: "OPEN",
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
          timeKnown: true,
          timeZone: "UTC",
        },
      ],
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

    expect(converted.title).toBe("Untitled funding opportunity");
    expect(converted.details).toEqual({
      externalId: "opp-watch",
      title: "Untitled funding opportunity",
      status: "UPCOMING",
      rolling: false,
    });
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

  it("falls back for an unknown status and keeps a no-go call open", () => {
    const noGo = convertPowerBdOpportunity(
      opportunity("opp-no-go", { name: "District Heat", status: "NO_GO" }),
      { linkBase: LINK_BASE },
    );
    expect(noGo.details.status).toBe("OPEN");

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
    expect(converted.details).toMatchObject({
      status: "UPCOMING",
      currency: "CHF",
      funder: "Harbour Fund",
    });
    expect(converted.dates.map((date) => date.id)).toEqual(["same", "same-1"]);
    expect(converted.dates.map((date) => date.timeZone)).toEqual(["UTC", "UTC"]);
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
