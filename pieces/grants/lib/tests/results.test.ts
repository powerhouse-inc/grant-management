import { describe, expect, it } from "vitest";
import { zipFiles } from "../../../../editors/grant-management/kit/files/zip-files.js";
import { TYPES } from "../documents.js";
import {
  AWARDS_TIME_MS,
  MOST_PAST_AWARDS,
  closeness,
  closestAwards,
  results,
} from "../jobs/results.js";
import {
  CORDIS_URL,
  amountOf,
  readCordis,
  rowsOf,
  type WonProject,
} from "../sources/cordis.js";
import { brokenOn, scene, submit } from "./scene.js";
import {
  APPLICATION,
  CALL,
  COMPANY_DRIVE,
  COMPANY,
  NOW,
  SOURCE,
  asAlice,
  world,
  type World,
} from "./world.js";

const TOPIC = "HORIZON-CL5-2027-D3-01-04";
const text = (value: string) => new TextEncoder().encode(value);

const PROJECTS = [
  "id;acronym;status;title;startDate;ecMaxContribution;topics;frameworkProgramme;masterCall;ecSignatureDate",
  `101;GRIDBAT;SIGNED;"Battery storage; for clean energy grids";2027-09-01;2500000,5;${TOPIC};HORIZON;HORIZON-CL5-2027-D3-01;2027-06-01`,
  `102;SOLAR;SIGNED;Solar roofs for harbours;;1000000;HORIZON-CL5-2025-D3-02-07;HORIZON;HORIZON-CL5-2025-D3-02;2025-05-05`,
  `103;FISH;SIGNED;Sustainable fisheries;2024-01-01;900000;HORIZON-CL6-2024-FARM-01;HORIZON;HORIZON-CL6-2024-FARM;`,
  `104;NOLEAD;SIGNED;A project without a lead;2026-01-01;5;${TOPIC};HORIZON;HORIZON-CL5-2027-D3-01;`,
  ";;;A line without an id;;;;;;",
].join("\n");

const ORGANIZATIONS = [
  "projectID;projectAcronym;organisationID;vatNumber;name;role;ecContribution",
  "101;GRIDBAT;999888777;ATU1234;Alpine Grid GmbH;coordinator;1500000",
  "101;GRIDBAT;123456789;SI 12345678;NORTHWIND STORAGE D.O.O.;participant;400000.25",
  "102;SOLAR;555;;Harbour Power Ltd;coordinator;1000000",
  "103;FISH;556;;Adriatic Nets;coordinator;900000",
  "104;NOLEAD;557;;;participant;5",
  "999;GONE;1;;Nobody;coordinator;1",
].join("\r\n");

const zip = (projects = PROJECTS, organizations = ORGANIZATIONS) =>
  zipFiles([
    { path: "csv/project.csv", bytes: text(projects) },
    { path: "csv/organization.csv", bytes: text(organizations) },
    { path: "csv/topics.csv", bytes: text("not read") },
  ]);

/** A source of winners, and our application to an EU call, submitted. */
function waiting(served: Uint8Array | Error | number = zip()): World {
  const w = submit(
    scene({
      stage: "PREPARING",
      callDetails: {
        externalId: TOPIC,
        funder: "European Commission",
        title: "Battery storage pilots for clean energy grids",
      },
    }),
  );
  w.put(
    TYPES.source,
    "cordis",
    COMPANY_DRIVE,
    SOURCE.setSource({
      title: "Horizon winners",
      url: CORDIS_URL,
      reader: "CORDIS",
      gives: "WINNERS",
    }),
  );
  w.webFiles.set(CORDIS_URL, served);
  return w;
}

describe("the reader of the Horizon winners", () => {
  it("reads a separated table with quotes, line breaks and a byte order mark", () => {
    const table = '﻿a;b\r\n"one; two";"says ""hi"""\n\n"two\nlines";last';
    expect([...rowsOf(table)]).toEqual([
      ["a", "b"],
      ["one; two", 'says "hi"'],
      ["two\nlines", "last"],
    ]);
    expect([...rowsOf("a,b\n", ",")]).toEqual([["a", "b"]]);
    expect([...rowsOf("")]).toEqual([]);
  });

  it("reads an amount with a dot or a comma", () => {
    expect(amountOf("2500000,5")).toBe(2500000.5);
    expect(amountOf("1 000.25")).toBe(1000.25);
    expect(amountOf("")).toBeNull();
    expect(amountOf(undefined)).toBeNull();
    expect(amountOf("n/a")).toBeNull();
  });

  it("lists every project with its lead, and the participants of the wanted topics only", () => {
    const read = readCordis(zip(), new Set([TOPIC.toLowerCase()]));
    if (!read.ok) throw new Error(read.why);
    expect(read.projects).toHaveLength(4);
    expect(read.projects[0]).toEqual({
      id: "101",
      acronym: "GRIDBAT",
      title: "Battery storage; for clean energy grids",
      topic: TOPIC,
      programme: "HORIZON-CL5-2027-D3-01",
      year: 2027,
      amount: 2500000.5,
      coordinator: "Alpine Grid GmbH",
      url: "https://cordis.europa.eu/project/id/101",
    });
    expect(read.projects[1]).toMatchObject({
      year: 2025,
      coordinator: "Harbour Power Ltd",
    });
    expect(read.projects[2].year).toBe(2024);
    expect(read.participants).toEqual([
      {
        projectId: "101",
        name: "Alpine Grid GmbH",
        code: "999888777",
        taxNumber: "ATU1234",
        amount: 1500000,
      },
      {
        projectId: "101",
        name: "NORTHWIND STORAGE D.O.O.",
        code: "123456789",
        taxNumber: "SI 12345678",
        amount: 400000.25,
      },
    ]);
  });

  it("says a zip is unreadable or empty, and never returns half a list", () => {
    const none = new Set<string>();
    expect(readCordis(text("not a zip"), none)).toMatchObject({
      ok: false,
      problem: "UNREADABLE",
    });
    expect(
      readCordis(
        zipFiles([{ path: "project.csv", bytes: text(PROJECTS) }]),
        none,
      ),
    ).toMatchObject({ ok: false, problem: "UNREADABLE" });
    expect(readCordis(zip("name;other\nx;y"), none)).toMatchObject({
      ok: false,
      problem: "UNREADABLE",
      why: "project.csv lacks its columns.",
    });
    expect(readCordis(zip(PROJECTS, "a;b\n1;2"), none)).toMatchObject({
      ok: false,
      problem: "UNREADABLE",
      why: "organization.csv lacks its columns.",
    });
    expect(readCordis(zip("id;title\n"), none)).toMatchObject({
      ok: false,
      problem: "EMPTY",
    });
    expect(readCordis(zip(""), none)).toMatchObject({ problem: "UNREADABLE" });
    // The columns that only help may be missing.
    expect(readCordis(zip("id;title\n7;Bare"), none)).toMatchObject({
      ok: true,
      projects: [{ id: "7", topic: null, programme: null, year: null }],
    });
  });
});

describe("Results proposes a result", () => {
  it("does nothing without a grants drive, even with a drive named grant-management", async () => {
    const w = world();
    w.drives.splice(0);
    w.drive(COMPANY_DRIVE, { slug: "grant-management", grants: false });
    expect(await results(w.ports)).toMatchObject({ skipped: "NO_CALLS_DRIVE" });
  });

  it("finds our company among the winners of the call we applied to, by its name", async () => {
    const w = waiting();
    const result = await results(w.ports);
    expect(result).toMatchObject({
      sources: [{ id: "cordis", winners: 4 }],
      proposed: ["application"],
    });
    expect(w.application("application").proposedResult).toEqual({
      company: "NORTHWIND STORAGE D.O.O.",
      amount: 400000.25,
      url: "https://cordis.europa.eu/project/id/101",
      page: null,
      foundAt: NOW,
      rejected: false,
    });
    expect(w.source("cordis")).toMatchObject({
      lastCheckAt: NOW,
      lastGoodAt: NOW,
      lastGoodCount: 4,
      problem: null,
    });
    // No model takes part.
    expect(w.sent).toEqual([]);
  });

  it.each([
    ["participant code", "PARTICIPANT_CODE", "123456789"],
    ["tax number", "TAX_NUMBER", "si12345678"],
  ] as const)("finds our company by its %s", async (_name, key, value) => {
    const w = waiting(
      zip(
        PROJECTS,
        ORGANIZATIONS.replace("NORTHWIND STORAGE D.O.O.", "Another name"),
      ),
    );
    w.act(
      "company",
      COMPANY.setFact({
        id: "extra",
        key,
        value,
        source: { kind: "PERSON", seenAt: NOW },
      }),
    );
    expect((await results(w.ports)).proposed).toEqual(["application"]);
    expect(w.application("application").proposedResult?.company).toBe(
      "Another name",
    );
  });

  it("proposes nothing when another company won, or we won another call", async () => {
    const other = waiting(
      zip(
        PROJECTS,
        ORGANIZATIONS.replace("NORTHWIND STORAGE D.O.O.", "Southwind"),
      ),
    );
    expect((await results(other.ports)).proposed).toEqual([]);

    const elsewhere = waiting(
      zip(PROJECTS.replaceAll(TOPIC, "HORIZON-CL5-2027-D3-01-09")),
    );
    expect((await results(elsewhere.ports)).proposed).toEqual([]);
    expect(elsewhere.application("application").proposedResult).toBeNull();
  });

  it("never proposes again what a person rejected, or what is proposed or decided already", async () => {
    const w = waiting();
    await results(w.ports);
    const once = w.wrote("application").length;
    await results(w.ports);
    expect(w.wrote("application")).toHaveLength(once);

    w.act("application", asAlice(APPLICATION.rejectProposedResult({})));
    expect((await results(w.ports)).proposed).toEqual([]);
    expect(w.application("application").proposedResult?.rejected).toBe(true);
    expect(w.wrote("application")).toHaveLength(once);

    const decided = waiting();
    decided.act(
      "application",
      asAlice(
        APPLICATION.recordResult({
          funded: false,
          reason: "BELOW_THRESHOLD",
          decidedOn: "2027-03-01T00:00:00.000Z",
          points: [],
        }),
      ),
    );
    expect((await results(decided.ports)).proposed).toEqual([]);
  });

  it("proposes nothing on an application that wasn't sent, or whose call or company is unknown", async () => {
    const w = scene({
      stage: "PREPARING",
      callDetails: { externalId: TOPIC, funder: "European Commission" },
    });
    w.put(
      TYPES.source,
      "cordis",
      COMPANY_DRIVE,
      SOURCE.setSource({
        title: "Horizon winners",
        url: CORDIS_URL,
        reader: "CORDIS",
        gives: "WINNERS",
      }),
    );
    w.webFiles.set(CORDIS_URL, zip());
    expect((await results(w.ports)).proposed).toEqual([]);

    const noCompany = waiting();
    noCompany.entries.delete("company");
    expect((await results(noCompany.ports)).proposed).toEqual([]);

    const noCall = waiting();
    noCall.entries.delete("call");
    expect((await results(noCall.ports)).proposed).toEqual([]);
  });

  it("gives way when a person records the result at the same moment", async () => {
    const w = waiting();
    const ports = {
      ...w.ports,
      writer: {
        ...w.ports.writer,
        execute: (
          id: string,
          actions: Parameters<typeof w.ports.writer.execute>[1],
        ) =>
          actions.some((each) => each.type === "PROPOSE_RESULT")
            ? Promise.resolve([{ type: "PROPOSE_RESULT", message: "Refused." }])
            : w.ports.writer.execute(id, actions),
      },
    };
    expect((await results(ports)).proposed).toEqual([]);
  });
});

describe("Results and a source that fails", () => {
  it.each([
    ["can't be reached", new Error("fetch failed"), "UNREACHABLE"],
    ["refuses us", 403, "REFUSED"],
    ["answers with an error", 500, "UNREACHABLE"],
    ["sends something that is no zip", text("<html>"), "UNREADABLE"],
    ["lists no project", zip("id;title\n"), "EMPTY"],
  ] as const)(
    "records a source that %s, and changes nothing",
    async (_name, served, problem) => {
      const w = waiting(served);
      w.act(
        "call",
        CALL.setPastAwards({
          pastAwards: [
            {
              id: "old",
              company: "Earlier winner",
              url: "https://fund.example/w",
            },
          ],
        }),
      );
      const result = await results(w.ports);
      expect(result).toMatchObject({
        sources: [{ id: "cordis", winners: 0, problem }],
        proposed: [],
        callsUpdated: 0,
      });
      expect(w.source("cordis")).toMatchObject({ problem, lastGoodAt: null });
      expect(w.application("application").proposedResult).toBeNull();
      expect(w.call("call").pastAwards).toHaveLength(1);
    },
  );

  it("reads only active lists of winners that have a reader and an address", async () => {
    const w = waiting();
    w.act("cordis", SOURCE.setActive({ active: false }))
      .put(
        TYPES.source,
        "calls",
        COMPANY_DRIVE,
        SOURCE.setSource({
          title: "A portal",
          reader: "EU_PORTAL",
          gives: "CALLS",
        }),
      )
      .put(
        TYPES.source,
        "page",
        COMPANY_DRIVE,
        SOURCE.setSource({
          title: "A page of winners",
          url: "https://fund.example/winners",
          reader: "WEB_PAGE",
          gives: "WINNERS",
        }),
      )
      .put(
        TYPES.source,
        "no-address",
        COMPANY_DRIVE,
        SOURCE.setSource({
          title: "No address",
          reader: "CORDIS",
          gives: "WINNERS",
        }),
      )
      .put(
        TYPES.source,
        "by-hand",
        COMPANY_DRIVE,
        SOURCE.setSource({
          title: "Winners we note by hand",
          url: "https://fund.example/our-notes",
          gives: "WINNERS",
        }),
      );
    const result = await results(w.ports);
    // A source kept by hand has no reader, so it is neither read nor marked failed.
    expect(w.wrote("by-hand")).toEqual([]);
    expect(result.sources).toEqual([
      { id: "page", winners: 0, problem: "UNREADABLE" },
      { id: "no-address", winners: 0, problem: "UNREADABLE" },
    ]);
    expect(w.webRequests).toEqual([]);
    expect(w.wrote("cordis")).toEqual([]);
    expect(w.wrote("calls")).toEqual([]);
  });
});

describe("Results keeps the closest past awards", () => {
  it("puts the same call first, then its family, and leaves out what is far", async () => {
    const w = waiting();
    const result = await results(w.ports);
    expect(result.callsUpdated).toBe(1);
    expect(w.call("call").pastAwards).toEqual([
      {
        id: "cordis-101",
        company: "Alpine Grid GmbH",
        project: "GRIDBAT: Battery storage; for clean energy grids",
        amount: 2500000.5,
        year: 2027,
        url: "https://cordis.europa.eu/project/id/101",
        page: null,
      },
      {
        id: "cordis-102",
        company: "Harbour Power Ltd",
        project: "SOLAR: Solar roofs for harbours",
        amount: 1000000,
        year: 2025,
        url: "https://cordis.europa.eu/project/id/102",
        page: null,
      },
    ]);
  });

  it("writes nothing when the list is the same, and keeps a list when nothing close is found", async () => {
    const w = waiting();
    await results(w.ports);
    const before = w.wrote("call").length;
    expect((await results(w.ports)).callsUpdated).toBe(0);
    expect(w.wrote("call")).toHaveLength(before);

    w.webFiles.set(
      CORDIS_URL,
      zip(PROJECTS.replaceAll("HORIZON-CL5", "HORIZON-CL9")),
    );
    expect((await results(w.ports)).callsUpdated).toBe(0);
    expect(w.call("call").pastAwards).toHaveLength(2);
  });

  it("leaves another funder's calls and closed calls alone", async () => {
    const w = waiting();
    w.put(
      TYPES.call,
      "other-funder",
      COMPANY_DRIVE,
      CALL.setCallDetails({
        externalId: TOPIC,
        funder: "Northwind Fund",
        status: "OPEN",
      }),
    ).put(
      TYPES.call,
      "closed",
      COMPANY_DRIVE,
      CALL.setCallDetails({
        externalId: TOPIC,
        funder: "European Commission",
        status: "CLOSED",
      }),
    );
    await results(w.ports);
    expect(w.wrote("other-funder")).toEqual([]);
    expect(w.wrote("closed")).toEqual([]);
  });

  it("stops before the step is cut off", async () => {
    const w = waiting();
    let reads = 0;
    const ports = {
      ...w.ports,
      clock: {
        now: () =>
          ++reads > 1
            ? new Date(Date.parse(NOW) + AWARDS_TIME_MS + 1000).toISOString()
            : NOW,
      },
    };
    expect(await results(ports)).toMatchObject({
      callsUpdated: 0,
      callsLeft: 1,
    });
  });

  const project = (over: Partial<WonProject>): WonProject => ({
    id: "1",
    acronym: null,
    title: null,
    topic: null,
    programme: null,
    year: null,
    amount: null,
    coordinator: "A lead",
    url: "https://cordis.europa.eu/project/id/1",
    ...over,
  });
  const call = {
    externalId: TOPIC,
    programme: "Cluster 5",
    title: "Battery storage",
    summary: null,
  };

  it("orders by how close a project is", () => {
    const same = closeness(call, project({ topic: TOPIC.toLowerCase() }));
    const family = closeness(
      call,
      project({ topic: "HORIZON-CL5-2024-D3-02-01" }),
    );
    const cluster = closeness(
      call,
      project({ topic: "HORIZON-CL5-2024-D9-01" }),
    );
    const programme = closeness(call, project({ programme: "cluster 5" }));
    const words = closeness(
      call,
      project({ programme: "cluster 5", title: "Battery storage at sea" }),
    );
    expect(same).toBeGreaterThan(family);
    expect(family).toBeGreaterThan(cluster);
    expect(cluster).toBeGreaterThan(programme);
    expect(words).toBeGreaterThan(programme);
    // Only the framework's name in common is not close.
    expect(closeness(call, project({ topic: "HORIZON-CL6-2024-FARM" }))).toBe(
      0,
    );
    expect(closeness(call, project({}))).toBe(0);
    expect(
      closeness(
        { ...call, externalId: null, programme: null },
        project({ topic: TOPIC }),
      ),
    ).toBe(0);
  });

  it("keeps fifty at most, the newest first among equals", () => {
    const many = Array.from({ length: MOST_PAST_AWARDS + 10 }, (_, index) =>
      project({ id: String(index), topic: TOPIC, year: 2000 + index }),
    );
    const closest = closestAwards(call, [
      ...many,
      project({ id: "no-lead", topic: TOPIC, coordinator: null }),
      project({ id: "no-year", topic: TOPIC }),
    ]);
    expect(closest).toHaveLength(MOST_PAST_AWARDS);
    expect(closest[0]).toMatchObject({
      id: "cordis-59",
      year: 2059,
      project: null,
    });
    expect(closest.map((each) => each.id)).not.toContain("cordis-no-lead");
  });

  it("orders equals by project id, so the same winners give the same list", () => {
    const winners = ["c", "a", "b"].map((id) =>
      project({ id, topic: TOPIC, year: 2025 }),
    );
    const ids = (list: typeof winners) =>
      closestAwards(call, list).map((each) => each.id);
    expect(ids(winners)).toEqual(["cordis-a", "cordis-b", "cordis-c"]);
    expect(ids([...winners].reverse())).toEqual(ids(winners));
  });
});

describe("Results when the server fails", () => {
  it("goes on to the past awards when a proposal can't be written", async () => {
    const w = waiting();
    const result = await results(brokenOn(w, "PROPOSE_RESULT"));
    expect(result).toMatchObject({
      proposed: [],
      callsUpdated: 1,
      failed: ["application"],
    });
    expect(w.application("application").proposedResult).toBeNull();
    // The next run proposes it.
    expect((await results(w.ports)).proposed).toEqual(["application"]);
  });

  it("uses what a list of winners gave when its check can't be recorded", async () => {
    const result = await results(brokenOn(waiting(), "RECORD_CHECK"));
    expect(result).toMatchObject({
      sources: [{ id: "cordis", winners: 4 }],
      proposed: ["application"],
      callsUpdated: 1,
      failed: ["cordis"],
    });
  });

  it("goes on with the next call when one call's past awards can't be written", async () => {
    const w = waiting().put(
      TYPES.call,
      "second",
      COMPANY_DRIVE,
      CALL.setCallDetails({
        externalId: TOPIC,
        funder: "European Commission",
        title: "Battery storage pilots for clean energy grids",
        status: "OPEN",
      }),
    );
    const ports = {
      ...w.ports,
      writer: {
        ...w.ports.writer,
        execute: (
          id: string,
          actions: Parameters<typeof w.ports.writer.execute>[1],
        ) =>
          id === "call" && actions[0]?.type === "SET_PAST_AWARDS"
            ? Promise.reject(new Error("The server is gone."))
            : w.ports.writer.execute(id, actions),
      },
    };
    const result = await results(ports);
    expect(result).toMatchObject({ callsUpdated: 1, failed: ["call"] });
    expect(w.call("second").pastAwards).toHaveLength(2);
  });

  it("goes on with the other drives when one can't be read", async () => {
    const w = waiting().drive("drive-a", { slug: "power-grants" });
    type Query = Parameters<typeof w.ports.documents.find>[0];
    const ports = {
      ...w.ports,
      documents: {
        ...w.ports.documents,
        find: (query: Query) =>
          query.driveId === "drive-a"
            ? Promise.reject(new Error("The drive can't be read."))
            : w.ports.documents.find(query),
      },
    };
    expect(await results(ports)).toMatchObject({
      proposed: ["application"],
      callsUpdated: 1,
      failed: ["drive-a"],
    });
  });

  it("keeps a call's past awards while one of the drive's lists of winners fails", async () => {
    const second = "https://cordis.example/second.zip";
    const w = waiting().put(
      TYPES.source,
      "cordis-2",
      COMPANY_DRIVE,
      SOURCE.setSource({
        title: "More Horizon winners",
        url: second,
        reader: "CORDIS",
        gives: "WINNERS",
      }),
    );
    w.webFiles.set(
      second,
      zip(
        [
          PROJECTS.split("\n")[0],
          `105;GRIDTWO;SIGNED;Grid batteries for clean energy;2027-09-01;700000;${TOPIC};HORIZON;HORIZON-CL5-2027-D3-01;2027-06-01`,
        ].join("\n"),
        [
          ORGANIZATIONS.split("\r\n")[0],
          "105;GRIDTWO;777;;Fjord Storage AS;coordinator;700000",
        ].join("\r\n"),
      ),
    );
    await results(w.ports);
    expect(w.call("call").pastAwards).toHaveLength(3);

    // The second list can't be reached today: a list from the first alone would be thinner.
    w.webFiles.set(second, new Error("fetch failed"));
    const result = await results(w.ports);
    expect(result.callsUpdated).toBe(0);
    expect(w.call("call").pastAwards).toHaveLength(3);
    // A list that can never be read by this job doesn't hold the others back.
    w.act("cordis-2", SOURCE.setActive({ active: false })).put(
      TYPES.source,
      "page",
      COMPANY_DRIVE,
      SOURCE.setSource({
        title: "A page of winners",
        url: "https://fund.example/winners",
        reader: "WEB_PAGE",
        gives: "WINNERS",
      }),
    );
    expect((await results(w.ports)).callsUpdated).toBe(1);
    expect(w.call("call").pastAwards).toHaveLength(2);
  });

  it("gives the project's amount when the company's own share isn't listed", async () => {
    const w = waiting(
      zip(
        PROJECTS,
        ORGANIZATIONS.replace(";participant;400000.25", ";participant;"),
      ),
    );
    await results(w.ports);
    expect(w.application("application").proposedResult?.amount).toBe(2500000.5);
  });
});

describe("Results in each grants drive on its own", () => {
  it("works the same in a grants drive with another slug", async () => {
    const w = waiting()
      .drive("drive-south", { slug: "power-grants" })
      .moveTo("drive-south");
    const result = await results(w.ports);
    expect(result).toMatchObject({
      sources: [{ id: "cordis", winners: 4 }],
      proposed: ["application"],
      callsUpdated: 1,
    });
  });

  it("uses a drive's lists of winners for that drive alone", async () => {
    const w = waiting()
      .drive("drive-south", { slug: "power-grants" })
      .moveTo("drive-south", "cordis");
    const result = await results(w.ports);
    expect(result).toMatchObject({
      sources: [{ id: "cordis", winners: 4 }],
      proposed: [],
      callsUpdated: 0,
    });
    expect(w.application("application").proposedResult).toBeNull();
    expect(w.call("call").pastAwards).toEqual([]);
  });

  it("matches an application only with the call and the company of its own drive", async () => {
    const w = waiting()
      .drive("drive-south", { slug: "power-grants" })
      .moveTo("drive-south", "call");
    expect((await results(w.ports)).proposed).toEqual([]);
  });

  it("reads nothing in a drive that isn't a grants drive", async () => {
    const w = waiting()
      .drive("drive-other", {
        slug: "grant-management",
        grants: false,
      })
      .moveTo("drive-other");
    expect(await results(w.ports)).toEqual({
      sources: [],
      proposed: [],
      callsUpdated: 0,
      callsLeft: 0,
    });
    expect(w.webRequests).toEqual([]);
    expect(w.written).toEqual([]);
  });
});
