import { describe, expect, it } from "vitest";
import { TYPES } from "../documents.js";
import {
  listedDetails,
  listSources,
  refetchOpenCalls,
  watchSource,
} from "../jobs/watch.js";
import { fingerprintOf } from "../sources/web-page.js";
import {
  APPLICATION,
  CALL,
  COMPANY_DRIVE,
  NOW,
  SETTINGS,
  SOURCE,
  asAlice,
  world,
  type World,
} from "./world.js";

const PAGE_URL = "https://northwind.example/calls";
const LINKS = [
  { href: "https://northwind.example/calls/round-3", text: "Round 3" },
  { href: "https://northwind.example/calls/seed", text: "Seed grants" },
];
const TEXT =
  "Open calls. Round 3: tools for open data. Seed grants for small teams.";
const SENT = `${TEXT}\nLinks on the page:\nRound 3 -> ${LINKS[0].href}\nSeed grants -> ${LINKS[1].href}`;

const people = [
  {
    address: "0x00000000000000000000000000000000000000a1",
    name: "Alice Example",
    mayDecide: true,
  },
];

function webSource(): World {
  const w = world().put(
    TYPES.source,
    "source",
    COMPANY_DRIVE,
    SOURCE.setSource({
      title: "Northwind Fund",
      url: PAGE_URL,
      reader: "WEB_PAGE",
      gives: "CALLS",
    }),
  );
  w.webPages.set(PAGE_URL, { status: 200, text: TEXT, links: LINKS });
  return w;
}

const listed = {
  calls: [
    { title: "Round 3", url: LINKS[0].href, summary: "Tools for open data." },
    { title: "Seed grants", url: LINKS[1].href, summary: null },
  ],
};

/** A result of the EU portal's search, invented. */
const euResult = (id: string, over: object = {}) => ({
  reference: id,
  summary: `Summary of ${id}`,
  metadata: {
    identifier: [id],
    title: [`Call ${id}`],
    status: ["31094502"],
    type: ["1"],
    deadlineDate: ["2027-06-10T00:00:00.000+0200"],
    ...over,
  },
});
const CASCADE_PAGE =
  "https://ec.europa.eu/info/funding-tenders/opportunities/portal/screen/opportunities/competitive-calls-cs/";
/** The link the portal gives every cascade call of one EU topic. */
const SHARED_LINK = `${CASCADE_PAGE}900001`;
/** A cascade call of the EU portal's search, invented: its identifier and title are its EU topic's. */
const cascadeResult = (
  topic: string,
  number: string,
  over: { url?: string; summary?: string } = {},
) => ({
  reference: `${number}COMPETITIVE_CALLen`,
  summary: over.summary ?? `Cascade ${number}`,
  url: over.url ?? SHARED_LINK,
  metadata: {
    identifier: [topic],
    title: [`Call ${topic}`],
    callccm2Id: [number],
    caName: [`Cascade call ${number}`],
    projectAcronym: ["EX-PROJECT"],
    status: ["31094502"],
    type: ["8"],
    deadlineDate: ["2027-06-10T00:00:00.000+0200"],
  },
});
const euPage = (results: unknown[]) => () => ({
  status: 200,
  text: JSON.stringify({ totalResults: results.length, results }),
});

function euSource(): World {
  return world().put(
    TYPES.source,
    "source",
    COMPANY_DRIVE,
    SOURCE.setSource({
      title: "EU Funding & Tenders",
      reader: "EU_PORTAL",
      gives: "CALLS",
    }),
  );
}

const callsOf = (w: World) =>
  [...w.entries.values()]
    .filter((entry) => entry.type === TYPES.call)
    .map((entry) => entry.id);

describe("Watch: which sources", () => {
  it("lists active sources of calls that have a reader", async () => {
    const w = webSource()
      .put(
        TYPES.source,
        "off",
        COMPANY_DRIVE,
        SOURCE.setSource({ title: "Off", reader: "WEB_PAGE", gives: "CALLS" }),
        SOURCE.setActive({ active: false }),
      )
      .put(
        TYPES.source,
        "by-hand",
        COMPANY_DRIVE,
        SOURCE.setSource({ title: "By hand", gives: "CALLS" }),
      )
      .put(
        TYPES.source,
        "winners",
        COMPANY_DRIVE,
        SOURCE.setSource({
          title: "Winners",
          reader: "CORDIS",
          gives: "WINNERS",
        }),
      );
    expect(await listSources(w.ports)).toEqual(["source"]);
  });

  it("lists nothing when no drive is a grants drive, whatever its slug", async () => {
    const w = webSource();
    w.drives.splice(0);
    w.drive(COMPANY_DRIVE, { slug: "grant-management", grants: false });
    expect(await listSources(w.ports)).toEqual([]);
    expect(await watchSource(w.ports, "source")).toMatchObject({
      skipped: "NOT_WATCHED",
    });
  });

  it("skips a source that isn't there, is off, or isn't watched", async () => {
    const w = webSource()
      .put(
        TYPES.source,
        "off",
        COMPANY_DRIVE,
        SOURCE.setSource({ title: "Off", reader: "WEB_PAGE", gives: "CALLS" }),
        SOURCE.setActive({ active: false }),
      )
      .put(
        TYPES.source,
        "by-hand",
        COMPANY_DRIVE,
        SOURCE.setSource({ title: "By hand", gives: "CALLS" }),
      )
      .put(
        TYPES.source,
        "winners",
        COMPANY_DRIVE,
        SOURCE.setSource({
          title: "Winners",
          reader: "CORDIS",
          gives: "WINNERS",
        }),
      );
    expect(await watchSource(w.ports, "nothing")).toMatchObject({
      skipped: "NO_SOURCE",
    });
    for (const id of ["off", "by-hand", "winners"]) {
      expect(await watchSource(w.ports, id)).toMatchObject({
        skipped: "NOT_WATCHED",
      });
    }
    expect(w.written).toEqual([]);
  });
});

describe("Watch: a web page", () => {
  it("asks a model about a new page, adds its calls and records a good check", async () => {
    const w = webSource().reply(listed);
    const result = await watchSource(w.ports, "source");
    expect(result).toMatchObject({ found: 2, added: 2, changed: 0, failed: 0 });
    expect(result.problem).toBeUndefined();
    expect(w.sent).toHaveLength(1);
    expect(w.sent[0].user).toContain(SENT);
    expect(w.source("source")).toMatchObject({
      lastCheckAt: NOW,
      lastGoodAt: NOW,
      lastGoodCount: 2,
      problem: null,
      fingerprint: fingerprintOf(SENT),
    });
    const [first, second] = callsOf(w);
    expect(w.call(first)).toMatchObject({
      externalId: LINKS[0].href,
      sourceId: "source",
      title: "Round 3",
      url: LINKS[0].href,
      summary: "Tools for open data.",
      status: "OPEN",
      dates: [],
      changes: [],
    });
    expect(w.call(second).title).toBe("Seed grants");
    expect(w.entries.get(first)?.name).toBe("Round 3");
  });

  it("asks no model when the page didn't change", async () => {
    const w = webSource().reply(listed);
    await watchSource(w.ports, "source");
    w.now = "2027-03-02T06:00:00.000Z";
    const again = await watchSource(w.ports, "source");
    expect(again).toMatchObject({ found: 2, added: 0, changed: 0 });
    expect(w.sent).toHaveLength(1);
    expect(w.source("source")).toMatchObject({
      lastGoodAt: w.now,
      lastGoodCount: 2,
      problem: null,
    });
    expect(callsOf(w)).toHaveLength(2);
  });

  it("drops a call whose link isn't on the page", async () => {
    const w = webSource().reply({
      calls: [
        ...listed.calls,
        {
          title: "Invented round",
          url: "https://northwind.example/calls/round-9",
          summary: null,
        },
      ],
    });
    expect(await watchSource(w.ports, "source")).toMatchObject({
      found: 2,
      added: 2,
    });
    expect(callsOf(w)).toHaveLength(2);
  });

  it("records an empty source as failed, and keeps when it last worked", async () => {
    const w = webSource().reply(listed, { calls: [] });
    await watchSource(w.ports, "source");
    w.now = "2027-03-02T06:00:00.000Z";
    w.webPages.set(PAGE_URL, {
      status: 200,
      text: "We are redesigning this page.",
      links: [],
    });
    const result = await watchSource(w.ports, "source");
    expect(result).toMatchObject({ problem: "EMPTY", found: 0, changed: 0 });
    expect(w.source("source")).toMatchObject({
      problem: "EMPTY",
      lastCheckAt: w.now,
      lastGoodAt: NOW,
      lastGoodCount: 2,
    });
    // An empty list says nothing about the calls we hold.
    expect(callsOf(w).map((id) => w.call(id).status)).toEqual(["OPEN", "OPEN"]);
  });

  it("records a page without text as empty, without a model", async () => {
    const w = webSource();
    w.webPages.set(PAGE_URL, { status: 200, text: "  \n ", links: [] });
    expect(await watchSource(w.ports, "source")).toMatchObject({
      problem: "EMPTY",
    });
    expect(w.sent).toEqual([]);
  });

  it.each([
    [403, "REFUSED"],
    [503, "UNREACHABLE"],
  ])("records status %i as %s", async (status, problem) => {
    const w = webSource();
    w.webPages.set(PAGE_URL, { status, text: "", links: [] });
    expect(await watchSource(w.ports, "source")).toMatchObject({ problem });
    expect(w.source("source").problem).toBe(problem);
    expect(w.sent).toEqual([]);
  });

  it("records a page that can't be fetched as unreachable", async () => {
    const w = webSource();
    w.webPages.set(PAGE_URL, new Error("getaddrinfo ENOTFOUND"));
    expect(await watchSource(w.ports, "source")).toMatchObject({
      problem: "UNREACHABLE",
      error: "Error: getaddrinfo ENOTFOUND",
    });
    expect(w.source("source")).toMatchObject({
      problem: "UNREACHABLE",
      lastGoodAt: null,
    });
  });

  it("records a source without an address as unreachable", async () => {
    const w = world().put(
      TYPES.source,
      "source",
      COMPANY_DRIVE,
      SOURCE.setSource({
        title: "No address",
        reader: "WEB_PAGE",
        gives: "CALLS",
      }),
    );
    expect(await watchSource(w.ports, "source")).toMatchObject({
      problem: "UNREACHABLE",
    });
  });

  it("records a source whose reader lists no calls as unreadable", async () => {
    const w = world().put(
      TYPES.source,
      "source",
      COMPANY_DRIVE,
      SOURCE.setSource({ title: "Winners", reader: "CORDIS", gives: "CALLS" }),
    );
    expect(await watchSource(w.ports, "source")).toMatchObject({
      problem: "UNREADABLE",
    });
    expect(w.source("source").problem).toBe("UNREADABLE");
  });

  it("records an answer of the wrong shape as unreadable", async () => {
    const w = webSource().reply("Here are the calls: Round 3 and Seed.");
    expect(await watchSource(w.ports, "source")).toMatchObject({
      problem: "UNREADABLE",
    });
    expect(w.source("source").problem).toBe("UNREADABLE");
    expect(callsOf(w)).toEqual([]);
  });

  it("records a page that quotes a kept text as unreadable, and sends nothing", async () => {
    const secret = "our margin on the Larkspur contract is forty one percent";
    const w = webSource().act(
      "settings",
      asAlice(SETTINGS.keepFromModels({ id: "k", text: secret, at: NOW })),
    );
    w.webPages.set(PAGE_URL, {
      status: 200,
      text: `Leaked: ${secret}.`,
      links: LINKS,
    });
    expect(await watchSource(w.ports, "source")).toMatchObject({
      problem: "UNREADABLE",
    });
    expect(w.source("source").problem).toBe("UNREADABLE");
    expect(w.sent).toEqual([]);
  });

  it("sends a model the page and nothing we hold: no file, no note, no fact", async () => {
    const w = webSource()
      .file("cv", { kind: "CV", confidential: true, personal: true }, [
        "PRIVATE-FILE-TEXT",
      ])
      .file(
        "extract",
        { kind: "REGISTER_EXTRACT", confidential: false, personal: false },
        ["OPEN-FILE-TEXT"],
      )
      .act(
        "settings",
        asAlice(SETTINGS.setVaultDrive({ vaultDriveId: "vault" })),
        asAlice(SETTINGS.approveTopic({ topic: "product" })),
      )
      .reply(listed);
    w.notes = [
      { id: "n1", title: "Note", topics: ["product"], text: "VAULT-NOTE-TEXT" },
    ];
    await watchSource(w.ports, "source");
    expect(w.sent).toHaveLength(1);
    const sent = w.sentText();
    for (const text of [
      "PRIVATE-FILE-TEXT",
      "OPEN-FILE-TEXT",
      "VAULT-NOTE-TEXT",
    ]) {
      expect(sent).not.toContain(text);
    }
    expect(w.pagesRead).toEqual([]);
  });

  it("records nothing when the monthly limit stops the model", async () => {
    const w = webSource();
    await w.ports.writer.execute("settings", [
      SETTINGS.recordSpending({ month: "2027-03", eur: 100 }),
    ]);
    expect(await watchSource(w.ports, "source")).toMatchObject({
      stopped: "SPENDING_LIMIT",
    });
    expect(w.source("source").lastCheckAt).toBeNull();
    expect(w.sent).toEqual([]);
  });

  it("closes a call the page no longer lists, and refreshes its applications", async () => {
    const w = webSource().reply(listed, { calls: [listed.calls[0]] });
    await watchSource(w.ports, "source");
    const [round, seed] = callsOf(w);
    w.put(
      TYPES.application,
      "on-seed",
      COMPANY_DRIVE,
      APPLICATION.setCall({
        callId: seed,
        companyId: "company",
        role: "ALONE",
        people,
      }),
    );
    w.put(
      TYPES.application,
      "on-round",
      COMPANY_DRIVE,
      APPLICATION.setCall({
        callId: round,
        companyId: "company",
        role: "ALONE",
        people,
      }),
    );
    w.now = "2027-03-02T06:00:00.000Z";
    // The seed grants are gone from the page, link and all.
    w.webPages.set(PAGE_URL, {
      status: 200,
      text: "Open calls. Round 3 only.",
      links: [LINKS[0]],
    });
    const result = await watchSource(w.ports, "source");
    expect(result).toMatchObject({
      found: 1,
      changed: 1,
      refresh: { refreshed: ["on-seed"], failed: [] },
    });
    expect(w.call(seed)).toMatchObject({
      status: "CLOSED",
      changes: [{ at: w.now, what: "status", before: "OPEN", after: "CLOSED" }],
    });
    expect(w.call(round).status).toBe("OPEN");
  });

  it("keeps open a call the model left out while its link is still on the page, and asks again next time", async () => {
    const w = webSource().reply(listed);
    await watchSource(w.ports, "source");
    const [round, seed] = callsOf(w);
    const fingerprint = w.source("source").fingerprint;

    // The page changes a little, and a weaker answer lists only Round 3.
    w.now = "2027-03-02T06:00:00.000Z";
    w.webPages.set(PAGE_URL, {
      status: 200,
      text: `${TEXT} Updated today.`,
      links: LINKS,
    });
    w.reply({ calls: [listed.calls[0]] });
    expect(await watchSource(w.ports, "source")).toMatchObject({
      found: 1,
      changed: 0,
    });
    expect(w.call(seed).status).toBe("OPEN");
    expect(w.call(round).status).toBe("OPEN");
    // The weak answer isn't remembered, so the same page is read again.
    expect(w.source("source")).toMatchObject({
      fingerprint,
      problem: null,
      lastCheckAt: w.now,
    });

    w.now = "2027-03-03T06:00:00.000Z";
    w.reply(listed);
    await watchSource(w.ports, "source");
    expect(w.sent).toHaveLength(3);
    expect(w.source("source").fingerprint).not.toBe(fingerprint);
  });

  it("remembers the page when the only call it left out is closed already", async () => {
    const w = webSource().reply(listed);
    await watchSource(w.ports, "source");
    const [, seed] = callsOf(w);
    w.act(seed, CALL.setCallDetails({ status: "CLOSED" }));

    // The page keeps the old round's link, under "Closed calls".
    const text = `${TEXT} Closed calls: Seed grants.`;
    w.webPages.set(PAGE_URL, { status: 200, text, links: LINKS });
    w.reply({ calls: [listed.calls[0]] });
    await watchSource(w.ports, "source");
    expect(w.source("source").fingerprint).toBe(
      fingerprintOf(
        `${text}\nLinks on the page:\nRound 3 -> ${LINKS[0].href}\nSeed grants -> ${LINKS[1].href}`,
      ),
    );
    expect(w.call(seed).status).toBe("CLOSED");
  });

  it("leaves a status and a title a person set, and a call that is closed already", async () => {
    const w = webSource().reply(listed);
    await watchSource(w.ports, "source");
    const [round, seed] = callsOf(w);
    w.act(seed, CALL.correctDetails({ status: "OPEN" }));
    w.act(round, CALL.correctDetails({ title: "Round 3 (our name)" }));
    w.put(
      TYPES.call,
      "old",
      COMPANY_DRIVE,
      CALL.setCallDetails({
        externalId: "old",
        sourceId: "source",
        status: "CLOSED",
      }),
    );
    w.put(
      TYPES.call,
      "elsewhere",
      COMPANY_DRIVE,
      CALL.setCallDetails({
        externalId: "x",
        sourceId: "another-source",
        status: "OPEN",
      }),
    );
    w.webPages.set(PAGE_URL, {
      status: 200,
      text: "Round 3, renamed by the funder.",
      links: LINKS,
    });
    w.reply({
      calls: [
        {
          title: "Round Three",
          url: LINKS[0].href,
          summary: "Tools for open data.",
        },
      ],
    });
    const result = await watchSource(w.ports, "source");
    expect(result).toMatchObject({ found: 1, changed: 0 });
    expect(w.call(seed).status).toBe("OPEN");
    expect(w.call(round).title).toBe("Round 3 (our name)");
    expect(w.wrote("old")).toEqual([]);
    expect(w.call("elsewhere").status).toBe("OPEN");
  });

  it("records a change of title", async () => {
    const w = webSource().reply(listed);
    await watchSource(w.ports, "source");
    const [round] = callsOf(w);
    w.webPages.set(PAGE_URL, {
      status: 200,
      text: "Round 3 has a new name.",
      links: LINKS,
    });
    w.reply({
      calls: [
        { ...listed.calls[0], title: "Round 3: open data tools" },
        listed.calls[1],
      ],
    });
    expect(await watchSource(w.ports, "source")).toMatchObject({
      changed: 1,
      added: 0,
    });
    expect(w.call(round)).toMatchObject({
      title: "Round 3: open data tools",
      changes: [
        { what: "title", before: "Round 3", after: "Round 3: open data tools" },
      ],
    });
  });
});

describe("Watch: what a listing changes on a call", () => {
  const held = {
    title: "Javni razpis za hranilnike",
    funder: "Severni sklad",
    programme: "Hranilniki",
    url: "https://fund.example/old",
    summary: "Kratek opis.",
    status: "UPCOMING" as const,
    setByPerson: [],
  };
  const listing = {
    title: "Javni razpis za hranilnike 2027",
    funder: "Severni sklad d.o.o.",
    programme: "Hranilniki 2027",
    url: "https://fund.example/new",
    summary: "Daljši opis razpisa.",
    status: "OPEN",
  };

  it("keeps a read call's own words, and its link and status in step", () => {
    const { details, changes } = listedDetails(
      { ...held, reading: "READ" },
      listing,
      false,
    );
    expect(details).toEqual({ url: listing.url, status: "OPEN" });
    expect(changes).toEqual([
      { what: "status", before: "UPCOMING", after: "OPEN" },
    ]);
  });

  it("keeps a call that wasn't read in step with every listed detail", () => {
    for (const reading of ["NOT_READ", "FAILED"] as const) {
      const { details, changes } = listedDetails(
        { ...held, reading },
        listing,
        false,
      );
      expect(details).toEqual(listing);
      expect(changes.map((change) => change.what)).toEqual(["title", "status"]);
    }
  });
});

describe("Watch: the EU portal", () => {
  it("adds calls with their days, without any model", async () => {
    const w = euSource();
    w.webAnswers.push(
      euPage([euResult("EX-1"), euResult("EX-2", { status: ["31094501"] })]),
    );
    const result = await watchSource(w.ports, "source");
    expect(result).toMatchObject({ found: 2, added: 2 });
    expect(w.sent).toEqual([]);
    const [first, second] = callsOf(w);
    expect(w.call(first)).toMatchObject({
      externalId: "EX-1",
      sourceId: "source",
      title: "Call EX-1",
      funder: "European Commission",
      status: "OPEN",
      dates: [
        {
          kind: "CUT_OFF",
          at: "2027-06-10T00:00:00.000Z",
          timeKnown: false,
          timeZone: "Europe/Brussels",
          source: null,
          gone: false,
        },
      ],
      changes: [],
    });
    expect(w.call(second).status).toBe("UPCOMING");
    expect(w.source("source")).toMatchObject({
      lastGoodCount: 2,
      problem: null,
      fingerprint: null,
    });
  });

  it("writes nothing to a call that didn't change", async () => {
    const w = euSource();
    w.webAnswers.push(euPage([euResult("EX-1")]), euPage([euResult("EX-1")]));
    await watchSource(w.ports, "source");
    const before = w.written.length;
    expect(await watchSource(w.ports, "source")).toMatchObject({
      found: 1,
      added: 0,
      changed: 0,
    });
    expect(w.written.slice(before).map((each) => each.action.type)).toEqual([
      "RECORD_CHECK",
    ]);
  });

  it("records a moved deadline, raises the call's version, and refreshes its applications", async () => {
    const w = euSource();
    w.webAnswers.push(
      euPage([euResult("EX-1")]),
      euPage([
        euResult("EX-1", { deadlineDate: ["2027-06-24T00:00:00.000+0200"] }),
      ]),
    );
    await watchSource(w.ports, "source");
    const [call] = callsOf(w);
    const version = w.call(call).version;
    w.put(
      TYPES.application,
      "application",
      COMPANY_DRIVE,
      APPLICATION.setCall({
        callId: call,
        companyId: "company",
        role: "ALONE",
        people,
      }),
    );
    const result = await watchSource(w.ports, "source");
    expect(result).toMatchObject({
      changed: 1,
      refresh: { refreshed: ["application"] },
    });
    expect(w.call(call)).toMatchObject({
      version: version + 1,
      dates: [{ at: "2027-06-24T00:00:00.000Z" }],
      changes: [
        {
          what: "Date moved",
          before: "CUT_OFF 2027-06-10",
          after: "CUT_OFF 2027-06-24",
        },
      ],
    });
    expect(w.call(call).dates).toHaveLength(1);
  });

  it("leaves the time a reading found on the same day", async () => {
    const w = euSource();
    w.webAnswers.push(euPage([euResult("EX-1")]), euPage([euResult("EX-1")]));
    await watchSource(w.ports, "source");
    const [call] = callsOf(w);
    const date = w.call(call).dates[0];
    w.act(
      call,
      CALL.setCallDate({
        id: date.id,
        kind: "CUT_OFF",
        at: "2027-06-10T15:00:00.000Z",
        timeKnown: true,
        timeZone: "Europe/Brussels",
        gone: false,
      }),
    );
    expect(await watchSource(w.ports, "source")).toMatchObject({ changed: 0 });
    expect(w.call(call).dates[0].at).toBe("2027-06-10T15:00:00.000Z");
  });

  it("records far fewer calls than last time as failed, and closes nothing", async () => {
    const w = euSource();
    const twelve = Array.from({ length: 12 }, (_, n) => euResult(`EX-${n}`));
    w.webAnswers.push(
      euPage(twelve),
      euPage(twelve.slice(0, 5)),
      euPage(twelve.slice(0, 6)),
    );
    await watchSource(w.ports, "source");
    const result = await watchSource(w.ports, "source");
    expect(result).toMatchObject({
      problem: "FAR_FEWER",
      found: 5,
      changed: 0,
    });
    expect(w.source("source")).toMatchObject({
      problem: "FAR_FEWER",
      lastGoodCount: 12,
    });
    expect(callsOf(w).every((id) => w.call(id).status === "OPEN")).toBe(true);
    // Half of the last good count is not a sudden drop.
    expect((await watchSource(w.ports, "source")).problem).toBeUndefined();
  });

  it("closes nothing, and records a problem, when the portal's list stops before its total", async () => {
    const w = euSource();
    w.webAnswers.push(
      euPage([euResult("EX-1"), euResult("EX-2"), euResult("EX-3")]),
      () => ({
        status: 200,
        text: JSON.stringify({ totalResults: 3, results: [euResult("EX-1")] }),
      }),
      () => ({
        status: 200,
        text: JSON.stringify({ totalResults: 3, results: [] }),
      }),
    );
    await watchSource(w.ports, "source");
    w.now = "2027-03-02T06:00:00.000Z";
    expect(await watchSource(w.ports, "source")).toMatchObject({
      problem: "FAR_FEWER",
      found: 1,
      changed: 0,
    });
    expect(callsOf(w).every((id) => w.call(id).status === "OPEN")).toBe(true);
    expect(w.source("source")).toMatchObject({
      problem: "FAR_FEWER",
      lastGoodCount: 3,
    });
  });

  it("makes a cascade call once, under its own number, with the portal's page for it", async () => {
    const w = euSource();
    const listing = euPage([
      cascadeResult("EX-TOPIC", "77", { url: "/topic-details/ex-1.json" }),
    ]);
    w.webAnswers.push(listing, listing);
    expect(await watchSource(w.ports, "source")).toMatchObject({
      added: 1,
      failed: 0,
    });
    expect(await watchSource(w.ports, "source")).toMatchObject({
      added: 0,
      failed: 0,
    });
    expect(callsOf(w)).toHaveLength(1);
    expect(w.call(callsOf(w)[0])).toMatchObject({
      externalId: "CASCADE-77",
      sourceId: "source",
      url: `${CASCADE_PAGE}77`,
      title: "Cascade call 77",
      funder: "EX-PROJECT",
      programme: "Call EX-TOPIC",
    });
  });

  it("finds a call it half made on an earlier run, and makes no other", async () => {
    const w = euSource();
    w.webAnswers.push(euPage([euResult("EX-1")]), euPage([euResult("EX-1")]));
    const execute = w.ports.writer.execute.bind(w.ports.writer);
    w.ports.writer.execute = (id, actions) =>
      actions.some((action) => action.type === "SET_CALL_DATE")
        ? Promise.reject(new Error("the reactor went away"))
        : execute(id, actions);
    expect(await watchSource(w.ports, "source")).toMatchObject({
      added: 0,
      failed: 1,
    });
    expect(w.call(callsOf(w)[0])).toMatchObject({
      externalId: "EX-1",
      sourceId: "source",
      dates: [],
    });

    // Finished now, it counts as added, and records no changes.
    w.ports.writer.execute = execute;
    expect(await watchSource(w.ports, "source")).toMatchObject({
      added: 1,
      changed: 0,
      failed: 0,
    });
    expect(callsOf(w)).toHaveLength(1);
    expect(w.call(callsOf(w)[0])).toMatchObject({
      title: "Call EX-1",
      changes: [],
    });
    expect(w.call(callsOf(w)[0]).dates).toHaveLength(1);
  });

  it("takes up the blank call a failed first write left behind", async () => {
    const w = euSource();
    w.webAnswers.push(euPage([euResult("EX-1")]), euPage([euResult("EX-1")]));
    const execute = w.ports.writer.execute.bind(w.ports.writer);
    w.ports.writer.execute = (id, actions) =>
      actions.some((action) => action.type === "SET_CALL_DETAILS")
        ? Promise.reject(new Error("locked"))
        : execute(id, actions);
    expect(await watchSource(w.ports, "source")).toMatchObject({ failed: 1 });
    expect(callsOf(w)).toHaveLength(1);

    w.ports.writer.execute = execute;
    expect(await watchSource(w.ports, "source")).toMatchObject({
      added: 1,
      failed: 0,
    });
    expect(callsOf(w)).toHaveLength(1);
    expect(w.call(callsOf(w)[0])).toMatchObject({
      externalId: "EX-1",
      sourceId: "source",
      title: "Call EX-1",
    });
  });

  it("goes on with the next call when one can't be brought in step", async () => {
    const w = euSource();
    w.webAnswers.push(
      euPage([
        euResult("EX-1", { deadlineDate: ["2027-02-30T00:00:00.000+0100"] }),
        euResult("EX-2"),
      ]),
    );
    expect(await watchSource(w.ports, "source")).toMatchObject({
      added: 2,
      failed: 0,
    });
  });

  it("records an empty list as failed", async () => {
    const w = euSource();
    w.webAnswers.push(euPage([]));
    expect(await watchSource(w.ports, "source")).toMatchObject({
      problem: "EMPTY",
    });
    expect(w.source("source")).toMatchObject({
      problem: "EMPTY",
      lastGoodAt: null,
    });
  });

  it("records a refusal and a changed answer", async () => {
    const w = euSource();
    w.webAnswers.push(
      () => ({ status: 403, text: "" }),
      () => ({ status: 200, text: "<html>" }),
    );
    expect(await watchSource(w.ports, "source")).toMatchObject({
      problem: "REFUSED",
    });
    expect(await watchSource(w.ports, "source")).toMatchObject({
      problem: "UNREADABLE",
    });
    expect(await watchSource(w.ports, "source")).toMatchObject({
      problem: "UNREACHABLE",
    });
  });

  it("goes on with the other calls when one can't be written", async () => {
    const w = euSource();
    w.webAnswers.push(
      euPage([euResult("EX-1"), euResult("EX-2"), euResult("EX-3")]),
    );
    const create = w.ports.writer.create.bind(w.ports.writer);
    let created = 0;
    w.ports.writer.create = (type, driveId, name) =>
      ++created === 2
        ? Promise.reject(new Error("disk full"))
        : create(type, driveId, name);
    expect(await watchSource(w.ports, "source")).toMatchObject({
      found: 3,
      added: 2,
      failed: 1,
    });
    expect(w.source("source").lastGoodCount).toBe(3);
  });

  it("counts a call that can't be closed, and goes on", async () => {
    const w = euSource();
    w.webAnswers.push(
      euPage([euResult("EX-1"), euResult("EX-2")]),
      euPage([euResult("EX-1"), euResult("EX-3")]),
    );
    await watchSource(w.ports, "source");
    const execute = w.ports.writer.execute.bind(w.ports.writer);
    w.ports.writer.execute = (id, actions) =>
      actions.some((action) => action.type === "RECORD_CHANGE")
        ? Promise.reject(new Error("locked"))
        : execute(id, actions);
    expect(await watchSource(w.ports, "source")).toMatchObject({
      added: 1,
      changed: 0,
      failed: 1,
    });
    expect(w.source("source").lastGoodCount).toBe(2);
  });

  it("counts a call that can't be read back after it was created", async () => {
    const w = euSource();
    w.webAnswers.push(euPage([euResult("EX-1")]));
    const get = w.ports.documents.get.bind(w.ports.documents);
    w.ports.documents.get = (id) =>
      id.startsWith("created-") ? Promise.resolve(null) : get(id);
    expect(await watchSource(w.ports, "source")).toMatchObject({
      added: 0,
      failed: 1,
    });
  });

  it("reports an error that isn't the source's fault, and never throws", async () => {
    const w = euSource();
    w.ports.documents.drives = () =>
      Promise.reject(new Error("reactor is down"));
    expect(await watchSource(w.ports, "source")).toMatchObject({
      error: "Error: reactor is down",
    });
  });
});

describe("Watch: a call the portal now lists under another id", () => {
  /** A call the reader before ADR 0042 made: under its EU topic's id, with the last of its calls' details. */
  function heldCall(
    w: World,
    details: { externalId: string; url: string; summary: string | null },
  ) {
    return w.put(
      TYPES.call,
      "held",
      COMPANY_DRIVE,
      CALL.setCallDetails({
        ...details,
        sourceId: "source",
        title: "Call EX-TOPIC",
        funder: "European Commission",
        status: "OPEN",
      }),
    );
  }

  it("moves a cascade call made under its EU topic's id to its own id, and makes none twice", async () => {
    const w = heldCall(euSource(), {
      externalId: "EX-TOPIC",
      url: SHARED_LINK,
      summary: "Cascade 12",
    }).put(
      TYPES.application,
      "application",
      COMPANY_DRIVE,
      APPLICATION.setCall({
        callId: "held",
        companyId: "company",
        role: "ALONE",
        people,
      }),
    );
    w.webAnswers.push(
      euPage([
        cascadeResult("EX-TOPIC", "11"),
        cascadeResult("EX-TOPIC", "12"),
      ]),
    );
    const result = await watchSource(w.ports, "source");
    expect(result).toMatchObject({
      found: 2,
      added: 1,
      changed: 1,
      failed: 0,
      refresh: { refreshed: ["application"] },
    });
    expect(callsOf(w)).toHaveLength(2);
    expect(w.call("held")).toMatchObject({
      externalId: "CASCADE-12",
      title: "Cascade call 12",
      funder: "EX-PROJECT",
      url: `${CASCADE_PAGE}12`,
      status: "OPEN",
      changes: [
        { what: "title", before: "Call EX-TOPIC", after: "Cascade call 12" },
        { what: "Date added", after: "CUT_OFF 2027-06-10" },
      ],
    });
    const made = callsOf(w).find((id) => id !== "held") ?? "";
    expect(w.call(made)).toMatchObject({
      externalId: "CASCADE-11",
      title: "Cascade call 11",
    });
  });

  it("goes by the link alone when only one listed call had it", async () => {
    const w = heldCall(euSource(), {
      externalId: "EX-TOPIC",
      url: "https://ec.europa.eu/info/funding-tenders/opportunities/data/topicDetails/12COMPETITIVE_CALLen",
      summary: "A summary a reading wrote",
    });
    w.webAnswers.push(
      euPage([
        cascadeResult("EX-TOPIC", "11"),
        cascadeResult("EX-TOPIC", "12", {
          url: "https://ec.europa.eu/info/funding-tenders/opportunities/data/topicDetails/12COMPETITIVE_CALLen",
        }),
      ]),
    );
    expect(await watchSource(w.ports, "source")).toMatchObject({ added: 1 });
    expect(w.call("held").externalId).toBe("CASCADE-12");
    expect(callsOf(w)).toHaveLength(2);
  });

  it("moves nothing when the link and the summary don't pick out one call, and closes the held one", async () => {
    const w = heldCall(euSource(), {
      externalId: "EX-TOPIC",
      url: SHARED_LINK,
      summary: "A summary a reading wrote",
    });
    w.webAnswers.push(
      euPage([
        cascadeResult("EX-TOPIC", "11"),
        cascadeResult("EX-TOPIC", "12"),
      ]),
    );
    expect(await watchSource(w.ports, "source")).toMatchObject({
      added: 2,
      changed: 1,
    });
    expect(callsOf(w)).toHaveLength(3);
    expect(w.call("held")).toMatchObject({
      externalId: "EX-TOPIC",
      status: "CLOSED",
    });
  });

  it("keeps a topic it holds under that id, and makes the topic's cascade calls apart", async () => {
    const w = heldCall(euSource(), {
      externalId: "EX-TOPIC",
      url: "https://ec.europa.eu/info/funding-tenders/opportunities/portal/screen/opportunities/topic-details/ex-topic",
      summary: "Summary of EX-TOPIC",
    });
    w.webAnswers.push(
      euPage([euResult("EX-TOPIC"), cascadeResult("EX-TOPIC", "11")]),
    );
    expect(await watchSource(w.ports, "source")).toMatchObject({ added: 1 });
    expect(w.call("held")).toMatchObject({
      externalId: "EX-TOPIC",
      status: "OPEN",
      funder: "European Commission",
    });
    expect(callsOf(w)).toHaveLength(2);
  });

  it("tries a move that failed again next time, and makes and closes nothing meanwhile", async () => {
    const w = heldCall(euSource(), {
      externalId: "EX-TOPIC",
      url: SHARED_LINK,
      summary: "Cascade 11",
    });
    const listing = euPage([cascadeResult("EX-TOPIC", "11")]);
    w.webAnswers.push(listing, listing);
    const execute = w.ports.writer.execute.bind(w.ports.writer);
    w.ports.writer.execute = (id, actions) =>
      id === "held"
        ? Promise.reject(new Error("locked"))
        : execute(id, actions);
    expect(await watchSource(w.ports, "source")).toMatchObject({
      added: 0,
      changed: 0,
      failed: 1,
    });
    expect(callsOf(w)).toEqual(["held"]);
    expect(w.call("held")).toMatchObject({
      externalId: "EX-TOPIC",
      status: "OPEN",
    });

    w.ports.writer.execute = execute;
    expect(await watchSource(w.ports, "source")).toMatchObject({
      changed: 1,
      failed: 0,
    });
    expect(callsOf(w)).toEqual(["held"]);
    expect(w.call("held").externalId).toBe("CASCADE-11");
  });
});

describe("Watch: one failing source doesn't stop the others", () => {
  it("watches each source on its own", async () => {
    const w = webSource()
      .put(
        TYPES.source,
        "broken",
        COMPANY_DRIVE,
        SOURCE.setSource({
          title: "Broken",
          url: "https://gone.example/calls",
          reader: "WEB_PAGE",
          gives: "CALLS",
        }),
      )
      .reply(listed);
    const results = [];
    for (const id of ["broken", "source"])
      results.push(await watchSource(w.ports, id));
    expect(results.map((each) => each.problem)).toEqual([
      "UNREACHABLE",
      undefined,
    ]);
    expect(w.source("broken").problem).toBe("UNREACHABLE");
    expect(w.source("source").lastGoodCount).toBe(2);
  });
});

describe("Watch: calls with an open application", () => {
  it("has their files fetched again, each call once, even one added by hand", async () => {
    const file = {
      id: "f1",
      name: "Guide",
      url: "https://northwind.example/guide.pdf",
    };
    const set = (callId: string) =>
      APPLICATION.setCall({
        callId,
        companyId: "company",
        role: "ALONE",
        people,
      });
    const w = world()
      .put(TYPES.call, "by-hand", COMPANY_DRIVE, CALL.addCallFile(file))
      .put(
        TYPES.call,
        "upload-only",
        COMPANY_DRIVE,
        CALL.addCallFile({
          id: "f1",
          name: "Scan",
          copy: `attachment://v1:${"c".repeat(64)}`,
        }),
      )
      .put(TYPES.call, "unused", COMPANY_DRIVE, CALL.addCallFile(file))
      .put(TYPES.call, "of-closed", COMPANY_DRIVE, CALL.addCallFile(file))
      .put(TYPES.application, "a1", COMPANY_DRIVE, set("by-hand"))
      .put(TYPES.application, "a2", COMPANY_DRIVE, set("by-hand"))
      .put(TYPES.application, "a3", COMPANY_DRIVE, set("upload-only"))
      .put(TYPES.application, "a4", COMPANY_DRIVE, set("missing-call"))
      .put(TYPES.application, "a5", COMPANY_DRIVE)
      .put(
        TYPES.application,
        "a6",
        COMPANY_DRIVE,
        set("of-closed"),
        asAlice(APPLICATION.decide({ go: false, reason: "No time", at: NOW })),
      );
    expect(await refetchOpenCalls(w.ports)).toEqual({
      asked: ["by-hand"],
      failed: [],
    });
    expect(
      w.written.map((each) => `${each.documentId} ${each.action.type}`),
    ).toEqual(["by-hand REQUEST_FETCH"]);
  });

  it("goes on when one call can't be asked", async () => {
    const file = {
      id: "f1",
      name: "Guide",
      url: "https://northwind.example/guide.pdf",
    };
    const set = (callId: string) =>
      APPLICATION.setCall({
        callId,
        companyId: "company",
        role: "ALONE",
        people,
      });
    const w = world()
      .put(TYPES.call, "c1", COMPANY_DRIVE, CALL.addCallFile(file))
      .put(TYPES.call, "c2", COMPANY_DRIVE, CALL.addCallFile(file))
      .put(TYPES.application, "a1", COMPANY_DRIVE, set("c1"))
      .put(TYPES.application, "a2", COMPANY_DRIVE, set("c2"));
    const execute = w.ports.writer.execute.bind(w.ports.writer);
    w.ports.writer.execute = (id, actions) =>
      id === "c1" ? Promise.reject(new Error("busy")) : execute(id, actions);
    expect(await refetchOpenCalls(w.ports)).toEqual({
      asked: ["c2"],
      failed: ["c1"],
    });
  });
});

describe("Watch: each grants drive on its own", () => {
  const eu = SOURCE.setSource({
    title: "EU Funding & Tenders",
    reader: "EU_PORTAL",
    gives: "CALLS",
  });
  /**
   * Two grants drives, neither with the slug `grant-management`, a drive of
   * another app that has that slug, and a source whose drive is gone.
   */
  const drives = () =>
    euSource()
      .drive("drive-south", { slug: "power-grants" })
      .drive("drive-other", { slug: "grant-management", grants: false })
      .put(TYPES.source, "south-source", "drive-south", eu)
      .put(TYPES.source, "other-source", "drive-other", eu)
      .put(TYPES.source, "loose-source", "drive-gone", eu);
  const open = (callId: string) =>
    APPLICATION.setCall({
      callId,
      companyId: "company",
      role: "ALONE",
      people,
    });

  it("lists the sources of every grants drive and of no other drive", async () => {
    expect(await listSources(drives().ports)).toEqual([
      "source",
      "south-source",
    ]);
  });

  it("writes the calls a source finds into the source's own drive, and touches no other drive", async () => {
    const w = drives()
      .put(
        TYPES.call,
        "south-call",
        "drive-south",
        CALL.setCallDetails({
          externalId: "EX-1",
          sourceId: "south-source",
          title: "Old title",
          status: "OPEN",
        }),
      )
      // The same source and id in another drive: it isn't the south drive's call.
      .put(
        TYPES.call,
        "north-call",
        COMPANY_DRIVE,
        CALL.setCallDetails({
          externalId: "EX-2",
          sourceId: "south-source",
          status: "OPEN",
        }),
      )
      .put(
        TYPES.application,
        "south-application",
        "drive-south",
        open("south-call"),
      )
      .put(
        TYPES.application,
        "north-application",
        COMPANY_DRIVE,
        open("south-call"),
      );
    w.webAnswers.push(euPage([euResult("EX-1"), euResult("EX-2")]));
    const result = await watchSource(w.ports, "south-source");
    expect(result).toMatchObject({ found: 2, added: 1, changed: 1, failed: 0 });
    expect(w.created.map((id) => w.entries.get(id)?.driveId)).toEqual([
      "drive-south",
    ]);
    expect(w.call(w.created[0]).externalId).toBe("EX-2");
    expect(w.call("south-call").title).toBe("Call EX-1");
    expect(w.wrote("north-call")).toEqual([]);
    expect(w.call("north-call").status).toBe("OPEN");
    expect(result.refresh.refreshed).toEqual(["south-application"]);
  });

  it("watches no source outside the grants drives", async () => {
    const w = drives();
    for (const id of ["other-source", "loose-source"]) {
      expect(await watchSource(w.ports, id)).toMatchObject({
        skipped: "NOT_WATCHED",
      });
    }
    expect(w.written).toEqual([]);
    expect(w.webRequests).toEqual([]);
  });

  it("fetches again only the calls of applications in a grants drive", async () => {
    const file = {
      id: "f1",
      name: "Guide",
      url: "https://northwind.example/guide.pdf",
    };
    const w = drives()
      .put(TYPES.call, "south-call", "drive-south", CALL.addCallFile(file))
      .put(TYPES.call, "other-call", "drive-other", CALL.addCallFile(file))
      .put(TYPES.application, "a1", "drive-south", open("south-call"))
      .put(TYPES.application, "a2", "drive-other", open("other-call"));
    expect(await refetchOpenCalls(w.ports)).toEqual({
      asked: ["south-call"],
      failed: [],
    });
  });
});
