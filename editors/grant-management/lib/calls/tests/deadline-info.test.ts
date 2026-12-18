import { afterEach, describe, expect, it, vi } from "vitest";
import { viewerZone } from "../../dates.js";
import { amountText } from "../amounts.js";
import { deadlineInfo, sharedDeadlineTime } from "../deadline-info.js";

const NOW = "2026-12-17T09:00:00.000Z";
const HERE = "Europe/Ljubljana";

/** Makes the browser say it is in `zone`, or name no zone at all. */
function viewerIn(zone: string | undefined) {
  const real = new Intl.DateTimeFormat().resolvedOptions();
  vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({
    ...real,
    timeZone: zone as string,
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("deadlineInfo", () => {
  it("shows a timed deadline where the funder is and where we are", () => {
    // 17:00 in Lisbon in January is 18:00 in Ljubljana.
    expect(
      deadlineInfo(
        {
          at: "2027-01-15T17:00:00.000Z",
          timeKnown: true,
          timeZone: "Europe/Lisbon",
        },
        { now: NOW, ourZone: HERE },
      ),
    ).toEqual({
      kind: "dated",
      funderTime: "15 Jan 2027, 17:00 (Europe/Lisbon)",
      ourTime: "15 Jan 2027, 18:00 (Europe/Ljubljana)",
      daysLeft: 29,
    });
  });

  it("shows the other day when the zones fall on different days", () => {
    const info = deadlineInfo(
      {
        at: "2027-01-16T04:59:00.000Z",
        timeKnown: true,
        timeZone: "America/New_York",
      },
      { now: NOW, ourZone: HERE },
    );
    expect(info?.funderTime).toBe("15 Jan 2027, 23:59 (America/New_York)");
    expect(info?.ourTime).toBe("16 Jan 2027, 05:59 (Europe/Ljubljana)");
  });

  it("shows only the day when the funder gave no time", () => {
    const info = deadlineInfo(
      {
        at: "2027-01-15T00:00:00.000Z",
        timeKnown: false,
        timeZone: "Europe/Brussels",
      },
      { now: NOW, ourZone: HERE },
    );
    expect(info).toMatchObject({
      kind: "no_time",
      dateOnly: "15 Jan 2027",
      funderZone: "Europe/Brussels",
      ourZone: "Europe/Ljubljana",
    });
    expect(info?.funderTime).toBeUndefined();
  });

  it("counts a passed deadline's days below zero", () => {
    const info = deadlineInfo(
      {
        at: "2026-12-10T12:00:00.000Z",
        timeKnown: true,
        timeZone: "Europe/Ljubljana",
      },
      { now: NOW, ourZone: HERE },
    );
    expect(info?.daysLeft).toBe(-7);
  });

  it("says a rolling call has no deadline", () => {
    expect(
      deadlineInfo(
        { at: null, timeKnown: null, timeZone: null },
        { now: NOW, rolling: true },
      ),
    ).toEqual({ kind: "no_deadline" });
  });

  it("has nothing to show when the deadline is simply not known", () => {
    expect(
      deadlineInfo({ at: null, timeKnown: null, timeZone: null }, { now: NOW }),
    ).toBeNull();
    expect(
      deadlineInfo(
        { at: null, timeKnown: null, timeZone: null },
        { now: NOW, rolling: false },
      ),
    ).toBeNull();
  });

  it("shows our time in another zone when asked", () => {
    const info = deadlineInfo(
      {
        at: "2027-01-15T17:00:00.000Z",
        timeKnown: true,
        timeZone: "Europe/Lisbon",
      },
      { now: NOW, ourZone: "Europe/Helsinki" },
    );
    expect(info?.ourTime).toBe("15 Jan 2027, 19:00 (Europe/Helsinki)");
  });
});

describe("our zone is where the viewer is", () => {
  const funderInLjubljana = {
    at: "2027-04-01T12:00:00.000Z",
    timeKnown: true,
    timeZone: "Europe/Ljubljana",
  };

  it("shows a funder's time in Ljubljana and ours in Lisbon to a viewer in Lisbon", () => {
    viewerIn("Europe/Lisbon");
    const info = deadlineInfo(funderInLjubljana, { now: NOW });
    expect(info?.funderTime).toBe("1 Apr 2027, 14:00 (Europe/Ljubljana)");
    expect(info?.ourTime).toBe("1 Apr 2027, 13:00 (Europe/Lisbon)");
    if (!info) throw Error("Expected a deadline");
    expect(sharedDeadlineTime(info)).toBeNull();
  });

  it("shows the time once to a viewer in the funder's zone", () => {
    viewerIn("Europe/Ljubljana");
    const info = deadlineInfo(funderInLjubljana, { now: NOW });
    if (!info) throw Error("Expected a deadline");
    expect(sharedDeadlineTime(info)).toBe(
      "1 Apr 2027, 14:00 (Europe/Ljubljana)",
    );
  });

  it("names the viewer's zone, and falls back to ours when the browser names none or one it can't use", () => {
    viewerIn("America/Chicago");
    expect(viewerZone()).toBe("America/Chicago");
    viewerIn(undefined);
    expect(viewerZone()).toBe(HERE);
    viewerIn("Not/A_Zone");
    expect(viewerZone()).toBe(HERE);
  });
});

describe("sharedDeadlineTime", () => {
  function shared(timeZone: string, timeKnown = true) {
    const due = deadlineInfo(
      { at: "2027-01-15T17:00:00.000Z", timeKnown, timeZone },
      { now: NOW, ourZone: "Europe/Ljubljana" },
    );
    if (!due) throw Error("Expected a deadline");
    return sharedDeadlineTime(due);
  }

  it("shows a shared zone once, with a time only when supplied", () => {
    expect(shared("Europe/Ljubljana")).toBe(
      "15 Jan 2027, 18:00 (Europe/Ljubljana)",
    );
    expect(shared("Europe/Ljubljana", false)).toBe(
      "15 Jan 2027 (Europe/Ljubljana)",
    );
  });

  it("keeps both zones even at the same offset or without a time", () => {
    expect(shared("Europe/Lisbon")).toBeNull();
    expect(shared("Europe/Brussels")).toBeNull();
    expect(shared("Europe/Brussels", false)).toBeNull();
  });

  it("leaves rolling calls alone", () => {
    expect(sharedDeadlineTime({ kind: "no_deadline" })).toBeNull();
  });
});

describe("amountText", () => {
  const amounts = (
    amountMin: number | null,
    amountMax: number | null,
    currency: string | null = "EUR",
  ) => amountText({ amountMin, amountMax, currency });

  it("gives a range, an upper limit or a single amount", () => {
    expect(amounts(50000, 200000)).toBe("€50,000 to €200,000");
    expect(amounts(null, 200000)).toBe("Up to €200,000");
    expect(amounts(200000, 200000)).toBe("€200,000");
    // A smallest grant alone is no exact amount.
    expect(amounts(50000, null)).toBe("From €50,000");
  });

  it("gives nothing when the call names no amount", () => {
    expect(amounts(null, null)).toBeNull();
  });

  it("says so when the call names no currency, never taking euros", () => {
    expect(amounts(null, 1000, null)).toBe("Up to 1,000 (currency not given)");
    expect(amounts(5000, 5000, " ")).toBe("5,000 (currency not given)");
  });

  it("still shows the number for a currency it doesn't know", () => {
    expect(amounts(null, 1000, "not a code")).toBe("Up to 1,000 NOT A CODE");
  });
});
