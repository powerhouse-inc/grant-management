import { describe, expect, it } from "vitest";
import { GrantSourceV1 } from "../../index.js";

const { actions, reducer, utils } = GrantSourceV1;

const monday = "2026-12-14T05:00:00.000Z";
const tuesday = "2026-12-15T05:00:00.000Z";

describe("Grant Source v1", () => {
  it("describes a source and turns it off", () => {
    let document = reducer(
      utils.createDocument(),
      actions.setSource({
        title: "Example Fund calls",
        url: "https://fund.example/calls",
        reader: "WEB_PAGE",
        gives: "CALLS",
      }),
    );
    document = reducer(document, actions.setActive({ active: false }));
    expect(document.state.global).toMatchObject({
      title: "Example Fund calls",
      url: "https://fund.example/calls",
      reader: "WEB_PAGE",
      gives: "CALLS",
      active: false,
    });
  });

  it("holds a source that a person fills by hand, without address or reader", () => {
    const document = reducer(
      utils.createDocument(),
      actions.setSource({ title: "Added by hand", gives: "WINNERS" }),
    );
    expect(document.state.global).toMatchObject({
      url: null,
      reader: null,
      gives: "WINNERS",
    });
  });

  it("records a good check", () => {
    const document = reducer(
      utils.createDocument(),
      actions.recordCheck({ at: monday, count: 12, fingerprint: "abc" }),
    );
    expect(document.state.global).toMatchObject({
      lastCheckAt: monday,
      lastGoodAt: monday,
      lastGoodCount: 12,
      fingerprint: "abc",
      problem: null,
    });
  });

  it("keeps the last good time and count when a check fails", () => {
    let document = reducer(
      utils.createDocument(),
      actions.recordCheck({ at: monday, count: 12, fingerprint: "abc" }),
    );
    document = reducer(
      document,
      actions.recordCheck({ at: tuesday, count: 0, problem: "EMPTY" }),
    );
    expect(document.state.global).toMatchObject({
      lastCheckAt: tuesday,
      lastGoodAt: monday,
      lastGoodCount: 12,
      fingerprint: "abc",
      problem: "EMPTY",
    });
  });

  it("clears the problem on the next good check and keeps the fingerprint when none is given", () => {
    let document = reducer(
      utils.createDocument(),
      actions.recordCheck({ at: monday, count: 12, fingerprint: "abc" }),
    );
    document = reducer(
      document,
      actions.recordCheck({ at: monday, count: 0, problem: "UNREACHABLE" }),
    );
    document = reducer(
      document,
      actions.recordCheck({ at: tuesday, count: 0 }),
    );
    expect(document.state.global).toMatchObject({
      lastGoodAt: tuesday,
      lastGoodCount: 0,
      fingerprint: "abc",
      problem: null,
    });
  });
});
