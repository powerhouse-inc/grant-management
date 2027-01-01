import { describe, expect, it } from "vitest";
import {
  peopleWithoutEdit,
  gateVerdict,
  mayChange,
  probeVerdict,
  readAddress,
  readAnswer,
  refusesReading,
  lockOf,
  rosterRows,
  shortAddress,
  VIEW_ONLY,
  type Grant,
} from "./access.js";

const ADDRESS = "0x1234567890abcdef1234567890abcdef12345678";

describe("readAddress", () => {
  it("accepts a 42-character address in any case", () => {
    expect(readAddress(`  ${ADDRESS.toUpperCase()}  `)).toEqual({
      address: ADDRESS.toLowerCase(),
    });
  });

  it("says what is wrong with an empty or malformed address", () => {
    const empty = readAddress("");
    expect("problem" in empty && empty.problem).toBeTruthy();
    const malformed = readAddress("0xabc");
    expect("problem" in malformed && malformed.problem).toBeTruthy();
  });
});

describe("rosterRows", () => {
  const grants: Grant[] = [
    {
      documentId: "d",
      userAddress: ADDRESS,
      permission: "READ",
      grantedBy: "0xabcdefabcdefabcdefabcdefabcdefabcdefabcd",
      createdAt: "2026-01-01T00:00:00.000Z",
    },
    {
      documentId: "d",
      userAddress: "0xabcdefabcdefabcdefabcdefabcdefabcdefabcd",
      permission: "ADMIN",
      grantedBy: ADDRESS,
      createdAt: "2026-01-02T00:00:00.000Z",
    },
  ];

  it("puts managers first and marks the signed-in person", () => {
    const rows = rosterRows(grants, ADDRESS);
    expect(rows[0]).toMatchObject({
      level: "ADMIN",
      isYou: false,
      grantedBy: "you",
    });
    expect(rows[1]).toMatchObject({
      level: "READ",
      isYou: true,
      grantedBy: shortAddress("0xabcdefabcdefabcdefabcdefabcdefabcdefabcd"),
    });
    expect(rows[0].label).toBe("Manage");
  });

  it("sorts equal levels by address", () => {
    const same = rosterRows(
      [
        {
          ...grants[0],
          userAddress: "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
        },
        {
          ...grants[0],
          userAddress: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        },
      ],
      undefined,
    );
    expect(same.map((r) => r.address.slice(0, 6))).toEqual([
      "0xaaaa",
      "0xbbbb",
    ]);
    expect(same[0].grantedBy).not.toBe("you");
  });
});

describe("readAnswer", () => {
  it("reads an ok body", () => {
    expect(readAnswer(200, { data: { canExecuteOperation: true } })).toEqual({
      data: { canExecuteOperation: true },
    });
  });

  it("reads a 401 as forbidden", () => {
    expect(readAnswer(401, null)).toMatchObject({ forbidden: true });
  });

  it("reads another HTTP error", () => {
    expect(readAnswer(500, null).error).toContain("500");
  });

  it("passes through the first GraphQL error and its forbidden code", () => {
    expect(
      readAnswer(200, {
        errors: [{ message: "No", extensions: { code: "FORBIDDEN" } }],
      }),
    ).toEqual({ error: "No", forbidden: true });
    expect(readAnswer(200, { errors: [{}] }).error).toBeTruthy();
  });
});

describe("probeVerdict", () => {
  it("recognises each answer", () => {
    expect(probeVerdict(401, null)).toEqual({ kind: "anonymous" });
    expect(probeVerdict(500, null).kind).toBe("unreachable");
    expect(
      probeVerdict(200, {
        errors: [{ message: "x", extensions: { code: "UNAUTHENTICATED" } }],
      }),
    ).toEqual({ kind: "anonymous" });
    expect(
      probeVerdict(200, {
        errors: [{ message: "x", extensions: { code: "FORBIDDEN" } }],
      }),
    ).toEqual({ kind: "unauthorized" });
    expect(probeVerdict(200, { errors: [{ message: "x" }] }).kind).toBe(
      "unreachable",
    );
    expect(probeVerdict(200, { errors: [{}] }).kind).toBe("unreachable");
    expect(
      probeVerdict(200, {
        data: { documentOutgoingRelationships: { items: [] } },
      }),
    ).toEqual({ kind: "allowed" });
    for (const data of [{ documentOutgoingRelationships: null }, {}, null])
      expect(probeVerdict(200, { data }).kind).toBe("unreachable");
  });
});

describe("refusesReading", () => {
  it("counts a refusal, signed out or without access, and nothing else", () => {
    expect(refusesReading({ kind: "anonymous" })).toBe(true);
    expect(refusesReading({ kind: "unauthorized" })).toBe(true);
    expect(refusesReading({ kind: "allowed" })).toBe(false);
    expect(refusesReading({ kind: "unreachable", detail: "HTTP 502" })).toBe(
      false,
    );
  });
});

describe("gateVerdict", () => {
  it("passes allowed and unreachable through", () => {
    expect(gateVerdict({ kind: "allowed" }, undefined)).toEqual({
      kind: "allowed",
    });
    const unreachable = { kind: "unreachable" as const, detail: "down" };
    expect(gateVerdict(unreachable, undefined)).toBe(unreachable);
  });

  it("asks to sign in when signed out", () => {
    expect(gateVerdict({ kind: "anonymous" }, undefined)).toEqual({
      kind: "anonymous",
    });
    expect(gateVerdict({ kind: "unauthorized" }, undefined)).toEqual({
      kind: "anonymous",
    });
  });

  it("asks somebody whose sign-in no longer counts to sign in again, not to ask an admin", () => {
    expect(gateVerdict({ kind: "anonymous" }, ADDRESS)).toEqual({
      kind: "ended",
    });
  });

  it("names the address when signed in", () => {
    expect(gateVerdict({ kind: "unauthorized" }, ADDRESS)).toEqual({
      kind: "unauthorized",
      address: ADDRESS,
    });
  });
});

describe("mayChange and words", () => {
  it("reads only a boolean answer", () => {
    expect(mayChange({ data: { canExecuteOperation: true } })).toBe(true);
    expect(mayChange({ data: { canExecuteOperation: false } })).toBe(false);
    expect(mayChange({ data: {} })).toBeUndefined();
    expect(mayChange({ error: "x" })).toBeUndefined();
  });

  it("says why a view-only member cannot change", () => {
    expect(VIEW_ONLY).toContain("view");
  });
});

describe("peopleWithoutEdit", () => {
  const A = "0x" + "a".repeat(40);
  const B = "0x" + "b".repeat(40);
  const C = "0x" + "c".repeat(40);
  const grant = (
    userAddress: string,
    permission: "READ" | "WRITE" | "ADMIN",
  ) => ({
    documentId: "drive-1",
    userAddress,
    permission,
    grantedBy: A,
    createdAt: "2026-11-01T00:00:00.000Z",
  });

  it("lists the people whose address can't change the drive", () => {
    const people = [
      { name: "Ana", address: A.toUpperCase().replace("0X", "0x") },
      { name: "Ben", address: B },
      { name: "Cy", address: C },
      { name: "Cy again", address: C },
      { name: "No address", address: null },
    ];
    const grants = [
      grant(A, "ADMIN"),
      grant(B, "READ"),
      grant(B, "WRITE"),
      grant(C, "READ"),
    ];
    expect(peopleWithoutEdit(people, grants)).toEqual([
      { name: "Cy", address: C, level: "READ" },
    ]);
    expect(peopleWithoutEdit([{ name: "Ben", address: B }], [])).toEqual([
      { name: "Ben", address: B, level: null },
    ]);
  });
});

describe("lockOf", () => {
  const row = (level: "READ" | "WRITE" | "ADMIN", isYou = false) => ({
    level,
    isYou,
  });

  it("locks your own row whatever its level", () => {
    expect(lockOf(row("READ", true), [row("ADMIN"), row("READ", true)])).toBe(
      "OWN",
    );
    expect(lockOf(row("ADMIN", true), [row("ADMIN", true), row("ADMIN")])).toBe(
      "OWN",
    );
  });

  it("locks the only admin, so somebody can still change the list", () => {
    expect(lockOf(row("ADMIN"), [row("ADMIN"), row("WRITE", true)])).toBe(
      "LAST_ADMIN",
    );
  });

  it("leaves an admin free when there is another, and any other level", () => {
    expect(
      lockOf(row("ADMIN"), [row("ADMIN"), row("ADMIN", true)]),
    ).toBeUndefined();
    expect(
      lockOf(row("WRITE"), [row("WRITE"), row("ADMIN", true)]),
    ).toBeUndefined();
    expect(lockOf(row("READ"), [row("READ")])).toBeUndefined();
  });
});
