import { describe, expect, it } from "vitest";
import { ownShare } from "../own-share.js";

describe("ownShare", () => {
  it("works from the largest grant when there is no project cost", () => {
    expect(ownShare({ fundingRate: 70, amountMax: 70000 })).toEqual({
      basis: "LARGEST_GRANT",
      rate: 70,
      cost: 100000,
      grant: 70000,
      own: 30000,
      capped: false,
    });
  });

  it("works from the brief's cost when there is one", () => {
    expect(
      ownShare({ fundingRate: 70, amountMax: 70000, cost: 50000 }),
    ).toMatchObject({ basis: "BRIEF", cost: 50000, grant: 35000, own: 15000 });
  });

  it("holds the grant at the call's largest grant", () => {
    expect(
      ownShare({ fundingRate: 80, amountMax: 60000, cost: 100000 }),
    ).toMatchObject({ grant: 60000, own: 40000, capped: true });
  });

  it("leaves nothing to pay at a rate of 100%", () => {
    expect(ownShare({ fundingRate: 100, amountMax: 25000 })?.own).toBe(0);
  });

  it("keeps cents exact", () => {
    expect(ownShare({ fundingRate: 30, amountMax: 1000 })).toMatchObject({
      cost: 3333.33,
      own: 2333.33,
    });
  });

  it("gives no answer without a usable rate", () => {
    expect(ownShare({ fundingRate: null, amountMax: 70000 })).toBeNull();
    expect(ownShare({ fundingRate: 0, amountMax: 70000 })).toBeNull();
    expect(ownShare({ fundingRate: 120, amountMax: 70000 })).toBeNull();
  });

  it("gives no answer without a cost or a largest grant", () => {
    expect(ownShare({ fundingRate: 70, amountMax: null })).toBeNull();
    expect(ownShare({ fundingRate: 70, amountMax: null, cost: 0 })).toBeNull();
  });

  it("works from a cost alone when the call names no largest grant", () => {
    expect(
      ownShare({ fundingRate: 50, amountMax: null, cost: 40000 }),
    ).toMatchObject({ grant: 20000, own: 20000, capped: false });
  });
});
