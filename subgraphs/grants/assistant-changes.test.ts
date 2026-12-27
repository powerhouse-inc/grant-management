/** What Grant Management lets bots change: shown before, done once, read back, by the app's own rules. */
import { deriveDocumentId, type Action, type PHDocument } from "document-model";
import { beforeEach, describe, expect, it } from "vitest";
import { GrantCall } from "../../document-models/grant-call/index.js";
import { GrantSource } from "../../document-models/grant-source/index.js";
import type { ChangeContext } from "./assistant-changes.js";
import { assistant } from "./assistant.js";

const CALL = "grant-management/call";
const SOURCE = "grant-management/source";
const KEPT = "we plan to sell the harbour workshop before the summer";
const NOT_A_CALL =
  "That isn't a call that can be changed from here. People find everything in Grant Management.";
const LINK = "https://harbour.example/calls/2027";

type Doc = PHDocument;
const models = { [CALL]: GrantCall, [SOURCE]: GrantSource };

/** A Switchboard in memory: the real reducers, whose refusals fail nothing. */
class Switchboard {
  docs = new Map<string, Doc>();
  revisions = new Map<string, number>();
  mutations: string[] = [];
  /** Takes the next mutation, then answers with an error or not at all. */
  broken: string | null = null;
  /** Texts kept as files, by their references. */
  texts = new Map<string, string>();
  settings = { people: [], keptFromModels: [{ id: "k", text: KEPT }] };

  add(type: keyof typeof models, name: string, actions: Action[]) {
    const doc = models[type].utils.createDocument() as Doc;
    doc.header.name = name;
    this.docs.set(doc.header.id, doc);
    this.apply(doc.header.id, actions);
    return doc.header.id;
  }

  apply(id: string, actions: Action[]) {
    const doc = this.docs.get(id);
    if (!doc) throw new Error("Document not found");
    const { reducer } = models[doc.header.documentType as typeof CALL];
    const sorted = [...actions].sort((a, b) =>
      `${a.timestampUtcMs}${a.id}`.localeCompare(`${b.timestampUtcMs}${b.id}`),
    );
    const next = sorted.reduce(
      (state, action) => reducer(state as never, action as never) as Doc,
      doc,
    );
    this.docs.set(id, next);
    this.revisions.set(id, (this.revisions.get(id) ?? 0) + actions.length);
  }

  state(id: string) {
    const doc = this.docs.get(id);
    if (!doc) throw new Error(`no document ${id}`);
    return (doc.state as unknown as { global: Record<string, unknown> }).global;
  }

  ctx(more: Partial<ChangeContext> = {}): ChangeContext {
    return {
      driveId: "grants-1",
      types: null,
      now: Date.parse("2026-12-26T10:00:00.000Z"),
      names: () => Promise.resolve(new Map()),
      changeId: "change-1",
      ask: (subgraph, query, variables = {}) => {
        expect(subgraph).toBeNull();
        expect(query).not.toContain("mutation");
        const all = [...this.docs.values()];
        if (query.includes("query Drive")) {
          const nodes = all.map(({ header }) => ({
            id: header.id,
            kind: "file",
            documentType: header.documentType,
          }));
          return Promise.resolve({
            document: { document: { state: { global: { nodes } } } },
          });
        }
        const items = all
          .filter(({ header }) => header.documentType === variables.type)
          .map(({ header, state }) => ({
            id: header.id,
            documentType: header.documentType,
            name: header.name,
            revisionsList: [
              { scope: "document", revision: 2 },
              { scope: "global", revision: this.revisions.get(header.id) },
            ],
            state,
          }));
        if (variables.type === "grant-management/settings")
          items.push({ state: { global: this.settings } } as never);
        return Promise.resolve({ findDocuments: { items } });
      },
      change: (subgraph, mutation, variables = {}) => {
        const [, name] = /mutation (\w+)/.exec(mutation) ?? [];
        this.mutations.push(name);
        if (this.broken) return Promise.reject(new Error(this.broken));
        // What goes to the Switchboard is JSON.
        const given = JSON.parse(JSON.stringify(variables)) as {
          id: string;
          document: Doc;
          actions: Action[];
        };
        if (name === "Keep") {
          expect(subgraph).toBe("grants");
          const { callId, text } = variables as Record<string, string>;
          // As the Switchboard does: only for a document that is there.
          if (!this.docs.has(callId))
            return Promise.reject(new Error("Document not found"));
          const ref = `attachment://v1:${String(this.texts.size + 1).padStart(64, "0")}`;
          this.texts.set(ref, text);
          return Promise.resolve({ grantsKeepText: ref });
        }
        expect(subgraph).toBeNull();
        if (name === "Add") {
          const { header } = given.document;
          const { id } = header;
          // The Switchboard takes no other id for a new document.
          expect(id).toBe(
            deriveDocumentId({
              documentType: header.documentType,
              createdAtUtcIso: header.createdAtUtcIso,
              nonce: header.sig.nonce,
              protocolVersions: header.protocolVersions ?? {},
            }),
          );
          if (this.docs.has(id))
            return Promise.reject(new Error("already exists"));
          this.docs.set(id, given.document);
        } else if (name === "Delete") this.docs.delete(given.id);
        else this.apply(given.id, given.actions);
        return Promise.resolve({});
      },
      ...more,
    };
  }
}

const change = (name: string) => {
  const found = assistant.changes.find((each) => each.name === name);
  if (!found) throw new Error(`no change ${name}`);
  return found;
};
/** As Power Chat keeps a plan: as JSON. */
const kept = (todo: unknown): unknown => JSON.parse(JSON.stringify(todo));

let board: Switchboard;
const plan = (name: string, args: Record<string, unknown>, ctx = board.ctx()) =>
  change(name).plan(args, ctx);
const run = (name: string, todo: unknown, ctx = board.ctx()) =>
  change(name).run(kept(todo), ctx);
const texts = (lines: { label: string; before?: string; after: string }[]) =>
  lines.map(
    ({ label, before, after }) => `${label}: ${before ?? "—"} → ${after}`,
  );

const deadline = (id: string, day: string) =>
  GrantCall.actions.addDate({
    id,
    kind: "CUT_OFF",
    at: `${day}T00:00:00.000Z`,
    timeKnown: false,
    timeZone: "Europe/Vienna",
  });

beforeEach(() => {
  board = new Switchboard();
});

describe("what is offered", () => {
  it("is few kinds, and what corrects a funder or deletes waits for a person", () => {
    expect(
      assistant.changes.map(({ name, careful }) => [name, careful]),
    ).toEqual([
      ["add_call", true],
      ["update_call", true],
      ["add_to_call", true],
      ["read_call", false],
      ["add_source", false],
      ["update_source", false],
      ["delete_source", true],
    ]);
    for (const { label, about } of assistant.changes) {
      expect(label.length).toBeLessThanOrEqual(60);
      expect(about.length).toBeLessThanOrEqual(200);
    }
  });

  it("names neither fit scores nor the AI rule as something to give", () => {
    const given = JSON.stringify(assistant.changes.map((c) => c.parameters));
    expect(given).not.toMatch(/score|"fit|aiRule|chance/i);
  });
});

describe("adding a call", () => {
  const args = {
    title: "Harbour fund",
    link: LINK,
    funder: "Harbour Trust",
    summary: "",
    programme: null,
    currency: "eur",
    amountMax: 60000,
    deadline: { day: "2027-03-01", time: "17:00", timeZone: "Europe/Brussels" },
  };

  it("shows it in the words of the screens and changes nothing", async () => {
    const { title, lines, touches } = await plan("add_call", args);
    expect(title).toBe("Add the call “Harbour fund”");
    expect(texts(lines)).toEqual([
      "Title: — → Harbour fund",
      "Funder: — → Harbour Trust",
      `Link: — → ${LINK}`,
      "Largest grant: — → 60,000",
      "Currency: — → EUR",
      "Deadline: — → 1 Mar 2027, 17:00 (Europe/Brussels)",
      "After that: — → The app opens the link, keeps a copy, and AI reads the dates and conditions from it.",
    ]);
    expect(touches).toEqual(["grants-1"]);
    expect(board.mutations).toEqual([]);
  });

  it("adds exactly that, with the link to read, as the app's own dialog does", async () => {
    const { todo } = await plan("add_call", args);
    const { text, documents } = await run("add_call", todo);
    expect(text).toBe(
      "The call “Harbour fund” is added. Its reading is on the way.",
    );
    expect(board.state(documents[0].id)).toMatchObject({
      title: "Harbour fund",
      funder: "Harbour Trust",
      url: LINK,
      programme: null,
      amountMax: 60000,
      dates: [{ at: "2027-03-01T16:00:00.000Z", timeKnown: true }],
      files: [{ url: LINK }],
      readAskedAt: "2026-12-26T10:00:00.000Z",
    });
    expect(board.docs.get(documents[0].id)?.header.name).toBe("Harbour fund");
  });

  it("never adds it twice", async () => {
    const { todo } = await plan("add_call", args);
    await run("add_call", todo);
    await expect(run("add_call", todo)).rejects.toThrow(
      "This drive already has a call with this link: “Harbour fund”.",
    );
    // Nor when the first run stopped before the link was written.
    const other = await plan("add_call", { title: "Other", link: `${LINK}/b` });
    const again = board.ctx({ changeId: "change-2" });
    const { documents } = await run("add_call", other.todo, again);
    board.docs.set(documents[0].id, {
      ...(GrantCall.utils.createDocument() as Doc),
      header: board.docs.get(documents[0].id)!.header,
    });
    await expect(run("add_call", other.todo, again)).rejects.toThrow(
      "added before",
    );
    expect(board.docs.size).toBe(2);
  });

  it("says when the server took none or only a part of it", async () => {
    const { todo } = await plan("add_call", args);
    board.broken = "Forbidden";
    await expect(run("add_call", todo)).rejects.toThrow(
      "“Harbour fund” couldn't be added to Grant Management.",
    );
    board.broken = null;
    // A plan that the app wouldn't have made: its reducer refuses the details.
    const { details } = todo as { details: object };
    Object.assign(details, { amountMin: 70000 });
    await expect(run("add_call", todo)).rejects.toThrow(
      /was added, but not all of it was saved: Title, Funder, .*Complete it/,
    );
  });

  it("refuses what the app's form refuses, in its words", async () => {
    const refusal = async (more: object) =>
      plan("add_call", { ...args, ...more }).then(
        () => "none",
        (error: Error) => error.message,
      );
    expect(await refusal({ link: "harbour" })).toContain("http://");
    expect(await refusal({ title: 7 })).toBe(
      "Missing, or not as it has to be: title.",
    );
    expect(await refusal({ amountMin: 90000 })).toContain("smallest grant");
    expect(await refusal({ deadline: { day: "2027-03-01" } })).toContain(
      "time zone",
    );
  });
});

describe("correcting a call", () => {
  let id: string;
  beforeEach(() => {
    id = board.add(CALL, "Harbour fund", [
      GrantCall.actions.correctDetails({
        title: "Harbour fund",
        status: "OPEN",
        fundingRate: 50,
      }),
      deadline("d1", "2027-03-01"),
    ]);
  });

  it("shows before and after, and changes only that", async () => {
    const shown = await plan("update_call", {
      callId: id,
      status: "CLOSED",
      title: "Harbour fund",
      deadline: { day: "2027-03-15" },
    });
    expect(shown.title).toBe("Correct the call “Harbour fund”");
    expect(texts(shown.lines).slice(0, 2)).toEqual([
      "Status: Open → Closed",
      "Deadline: 1 Mar 2027, no time given (Europe/Vienna) → 15 Mar 2027, no time given (Europe/Vienna)",
    ]);
    expect(shown.touches).toEqual([id]);
    expect(shown.basis).toBe(`${id}:2`);
    await run("update_call", shown.todo);
    expect(board.state(id)).toMatchObject({
      status: "CLOSED",
      fundingRate: 50,
      dates: [{ id: "d1", at: "2027-03-15T00:00:00.000Z", corrected: true }],
      setByPerson: ["title", "status", "fundingRate"],
    });
  });

  it("asks which one when there are several deadlines", async () => {
    board.apply(id, [deadline("d2", "2027-10-01")]);
    const args = { callId: id, deadline: { day: "2027-10-08" } };
    await expect(plan("update_call", args)).rejects.toThrow(
      "This call has several deadlines: 1 Mar 2027",
    );
    const insteadOf = "2027-10-01";
    const { todo } = await plan("update_call", {
      callId: id,
      deadline: { day: "2027-10-08", insteadOf },
    });
    await run("update_call", todo);
    expect(board.state(id).dates).toMatchObject([
      { id: "d1", at: "2027-03-01T00:00:00.000Z" },
      { id: "d2", at: "2027-10-08T00:00:00.000Z" },
    ]);
  });

  it("does nothing when nothing would change or the call changed meanwhile", async () => {
    await expect(
      plan("update_call", { callId: id, status: "OPEN" }),
    ).rejects.toThrow("nothing would change");
    const { todo } = await plan("update_call", { callId: id, funder: "Trust" });
    board.apply(id, [GrantCall.actions.correctDetails({ status: "CLOSED" })]);
    await expect(run("update_call", todo)).rejects.toThrow("in the meantime");
    expect(board.mutations).toEqual([]);
  });

  it("believes what it reads back, not that the server took it", async () => {
    const { todo } = await plan("update_call", { callId: id, amountMax: 10 });
    Object.assign((todo as { details: object }).details, { amountMin: 50 });
    await expect(run("update_call", todo)).rejects.toThrow(
      "Not saved in Grant Management: Smallest grant, Largest grant.",
    );
    expect(board.state(id).amountMax).toBeNull();
  });
});

/** What a job reports of a call's pages and their reading. */
const { addCallFile, setFileCopy, failReading, recordReading, setCallDate } =
  GrantCall.actions;
const COPY = `attachment://v1:${"c".repeat(64)}` as const;
const fetched = (id: string, problem?: string) =>
  setFileCopy({
    id,
    copy: COPY,
    pages: 1,
    problem,
    copiedAt: "2026-12-26T10:00:05.000Z",
    newText: false,
  });
const quote = (id: string) => ({ fileId: id, page: 1, words: "as it says" });

describe("having a call read", () => {
  const PASTED = `Round 3. Applications close on 10 January 2027.\n${"Each project shows what it did. ".repeat(100)}`;
  const follow = (name: string, what: unknown, ctx = board.ctx()) => {
    const { follow: ask } = change(name) as {
      follow?: (
        what: unknown,
        ctx: ChangeContext,
      ) => Promise<{ state: string; text: string }>;
    };
    if (!ask) throw new Error(`${name} isn't followed`);
    return ask(kept(what), ctx);
  };
  const filesOf = (id: string) =>
    board.state(id).files as { id: string; url: string; copy: string }[];
  const failed = (why: string, problem?: string) => {
    const id = board.add(CALL, "Winter", [
      GrantCall.actions.correctDetails({ title: "Winter", url: LINK }),
      addCallFile({ id: "page", name: "winter", url: LINK }),
      fetched("page", problem),
      failReading({ tryAgain: false, why }),
    ]);
    return id;
  };

  it("follows a new call to what was found, or to what helps", async () => {
    const { todo } = await plan("add_call", { link: LINK });
    const { documents, follow: what } = await run("add_call", todo);
    const [{ id, title }] = documents;
    expect(title).toBe("harbour.example · 2027");
    // Nobody said a title, so the reading may find one.
    expect(board.state(id).setByPerson).not.toContain("title");
    // However it goes on, the card still says that the call is there.
    const added = "The call “harbour.example · 2027” is added.";
    expect(await follow("add_call", what)).toEqual({
      state: "WAITING",
      text: `${added} The app is opening the call's page. AI reads it after that.`,
    });
    const [file] = filesOf(id);
    const unread = board.docs.get(id)!;
    board.apply(id, [
      setFileCopy({
        id: file.id,
        problem: "The server answered with an error.",
        copiedAt: "2026-12-26T10:00:05.000Z",
        newText: false,
      }),
    ]);
    expect(await follow("add_call", what)).toEqual({
      state: "WAITING",
      text: `${added} The call's page couldn't be opened. The server answered with an error. Paste its text here, or give another link.`,
    });
    board.docs.set(id, unread);
    board.apply(id, [fetched(file.id)]);
    expect(await follow("add_call", what)).toMatchObject({
      state: "WAITING",
      text: `${added} AI is reading the call.`,
    });
    const before = board.docs.get(id)!;
    board.apply(id, [failReading({ tryAgain: false, why: "NEEDS_BROWSER" })]);
    const stuck = await follow("add_call", what);
    expect(stuck.state).toBe("STUCK");
    expect(stuck.text).toContain(`${added} Couldn't be read.`);
    expect(stuck.text).toMatch(/only in a browser.*PDF, or paste its text/);

    board.docs.set(id, before);
    board.apply(id, [
      GrantCall.actions.setCallDetails({ title: "Winter", funder: "Harbour" }),
      setCallDate({
        id: "d",
        kind: "CUT_OFF",
        at: "2027-01-10T00:00:00.000Z",
        timeKnown: false,
        timeZone: "Etc/UTC",
        source: quote(file.id),
        gone: false,
      }),
    ]);
    board.apply(id, [
      recordReading({
        conditions: ["1", "2"].map((number) => ({
          id: `c${number}`,
          number,
          text: `Condition ${number}`,
          appliesTo: "EVERYONE",
          checkedBy: "DOCUMENT",
          source: quote(file.id),
        })),
        requirements: [],
        criteria: [],
        readWith: "a stand-in",
      }),
    ]);
    expect(await follow("add_call", what)).toEqual({
      state: "WELL",
      text: `${added} Read: deadline 10 Jan 2027, 2 conditions. Not found: amounts. A person still confirms the reading in the app.`,
    });
  });

  it("adds a call from its text alone, kept as the app keeps a pasted one", async () => {
    await expect(plan("add_call", { text: PASTED })).rejects.toThrow(
      "without a link needs its title",
    );
    await expect(plan("add_call", { title: "Winter" })).rejects.toThrow(
      "needs its link or its text",
    );
    const { lines, todo } = await plan("add_call", {
      title: "Winter",
      text: PASTED,
    });
    // All of it is on the card, since somebody says yes to all of it.
    const shown = lines.filter(({ label }) => label.startsWith("Text"));
    expect(shown.map(({ after }) => after).join("")).toBe(PASTED.trim());
    const { documents } = await run("add_call", todo);
    const [file] = filesOf(documents[0].id);
    expect(file).toMatchObject({ name: "Pasted call text.txt", url: null });
    expect(board.texts.get(file.copy)).toBe(PASTED.trim());
    expect(board.state(documents[0].id).readAskedAt).toBeTruthy();
  });

  it("fits the longest call on a card that Power Chat takes", async () => {
    const { title, lines, touches, basis, todo } = await plan("add_call", {
      title: "T".repeat(300),
      link: `${LINK}?${"q".repeat(1900)}`,
      funder: "F".repeat(200),
      programme: "P".repeat(200),
      summary: "S".repeat(1500),
      status: "OPEN",
      rolling: true,
      amountMin: 1000,
      amountMax: 50_000,
      currency: "EUR",
      fundingRate: 80,
      deadline: { day: "2027-01-10", timeZone: "Europe/Brussels" },
      text: "w".repeat(32_000),
    });
    expect(title.length).toBeLessThanOrEqual(120);
    expect(lines.length).toBeLessThanOrEqual(30);
    for (const { after } of lines)
      expect(after.length).toBeLessThanOrEqual(2000);
    expect(touches).toEqual(["grants-1"]);
    expect(basis).toBeTruthy();
    expect(JSON.stringify(todo).length).toBeLessThan(200_000);
  });

  it("gives a call that couldn't be read its text, and has it read", async () => {
    const id = failed("NEEDS_BROWSER");
    const args = { callId: id, text: PASTED };
    const { title, todo, touches } = await plan("add_to_call", args);
    expect(title).toBe("Add to the call “Winter”");
    expect(touches).toEqual([id]);
    const { follow: what } = await run("add_to_call", todo);
    expect(filesOf(id)).toHaveLength(2);
    expect(await follow("add_to_call", what)).toMatchObject({
      state: "WAITING",
    });
    // The page that is there already isn't added again: that changed nothing before.
    await expect(
      plan("add_to_call", { callId: id, link: `${LINK}/` }),
    ).rejects.toThrow("has this page already");
    // Beside a text it only says where that is from.
    const both = { callId: id, link: LINK, text: PASTED };
    const { lines } = await plan("add_to_call", both);
    expect(lines.map(({ label }) => label)).not.toContain("Link");
    expect(lines[0]).toMatchObject({ label: "Text" });
    await expect(plan("add_to_call", { callId: id })).rejects.toThrow(
      "Give a link or a text",
    );
  });

  it("calls one without a title what its link called it, as the app does", async () => {
    const { todo } = await plan("add_call", { link: LINK });
    const { documents } = await run("add_call", todo);
    const [{ id, title }] = documents;
    expect(title).toContain(" · ");
    const added = await plan("add_to_call", { callId: id, text: PASTED });
    expect(added.title).toBe(`Add to the call “${title}”`);
    const corrected = await plan("update_call", {
      callId: id,
      funder: "Trust",
    });
    expect(corrected.title).toBe(`Correct the call “${title}”`);
  });

  it("says when the text couldn't be kept, and adds nothing", async () => {
    const id = failed("NEEDS_BROWSER");
    const { todo } = await plan("add_to_call", { callId: id, text: PASTED });
    board.broken = "Forbidden";
    await expect(run("add_to_call", todo)).rejects.toThrow(
      "Not saved in Grant Management: the text to read.",
    );
    expect(filesOf(id)).toHaveLength(1);
  });

  it("reads a call again, unless that can't help", async () => {
    const id = failed("MODEL_FAILED");
    const { todo } = await plan("read_call", { callId: id });
    await run("read_call", todo);
    expect(board.state(id)).toMatchObject({
      fetchWaitsFor: ["page"],
      readAskedAt: "2026-12-26T10:00:00.000Z",
    });
    await expect(plan("read_call", { callId: id })).rejects.toThrow(
      "being read right now",
    );
    await expect(
      plan("read_call", { callId: failed("NEEDS_BROWSER") }),
    ).rejects.toThrow("Ask for its text and add it with add_to_call");
    // One that a restart cut off, say, doesn't wait for ever.
    const cut = board.add(CALL, "Cut off", [
      addCallFile({ id: "page", name: "winter", url: LINK }),
      fetched("page"),
      GrantCall.actions.requestReading({ at: "2026-12-26T09:50:00.000Z" }),
    ]);
    expect(
      await follow("read_call", { callId: cut, done: "Asked." }),
    ).toMatchObject({
      state: "WAITING",
      text: expect.stringContaining("takes longer than usual") as string,
    });
    await plan("read_call", { callId: cut });
    const lost = board.add(CALL, "Lost", [
      addCallFile({ id: "page", name: "winter", url: LINK }),
      GrantCall.actions.requestReading({ at: "2026-12-26T08:50:00.000Z" }),
    ]);
    expect(
      await follow("read_call", { callId: lost, done: "Asked." }),
    ).toMatchObject({
      state: "STUCK",
      text: expect.stringContaining("didn't finish") as string,
    });
    const empty = board.add(CALL, "Empty", []);
    await expect(plan("read_call", { callId: empty })).rejects.toThrow(
      "no page or text to read",
    );
  });

  it("opens and reads a corrected link, and nothing for another correction", async () => {
    const id = failed("NOTHING_TO_READ", "The link answered with 404.");
    const link = `${LINK}/rules`;
    const { lines, todo } = await plan("update_call", { callId: id, link });
    expect(texts(lines)[0]).toBe(`Link: ${LINK} → ${link}`);
    expect(lines.at(-1)?.after).toContain("The app opens the link");
    const { follow: what } = await run("update_call", todo);
    expect(board.state(id)).toMatchObject({
      url: link,
      files: [{ url: LINK }, { url: link }],
      readAskedAt: "2026-12-26T10:00:00.000Z",
    });
    expect(await follow("update_call", what)).toMatchObject({
      state: "WAITING",
    });
    const other = await plan("update_call", { callId: id, funder: "Trust" });
    const done = await run("update_call", other.todo);
    expect(done).not.toHaveProperty("follow");
    // Another call's link stays that call's.
    const second = board.add(CALL, "Second", []);
    await expect(plan("update_call", { callId: second, link })).rejects.toThrow(
      "already has a call with this link: “Winter”",
    );
  });

  it("tells no more of a call once its funder turns out to ban AI", async () => {
    const id = failed("NO_ITEMS");
    board.apply(id, [GrantCall.actions.setCallAiRule({ rule: "BANNED" })]);
    const { state, text } = await follow("add_call", {
      callId: id,
      done: "The call “Winter” is added.",
    });
    expect(state).toBe("STUCK");
    expect(text).not.toContain("Winter");
    expect(text).toMatch(/keeps this call from AI now/);
    for (const name of ["add_to_call", "read_call"])
      await expect(plan(name, { callId: id, text: PASTED })).rejects.toThrow(
        NOT_A_CALL,
      );
  });

  it("names what went wrong with a link, and keeps an older reading in mind", async () => {
    const problem = "The link answered with 404.";
    const id = failed("NOTHING_TO_READ", problem);
    const { text } = await follow("read_call", { callId: id, done: "Asked." });
    expect(text).toContain(problem);
  });
});

describe("what AI may not see", () => {
  it("is answered like a call that isn't there, also when it was closed after the plan", async () => {
    const add = (
      details: Parameters<typeof GrantCall.actions.correctDetails>[0],
    ) => board.add(CALL, "Quiet", [GrantCall.actions.correctDetails(details)]);
    const banned = add({
      title: "Quiet",
      url: LINK,
      aiRule: { rule: "BANNED" },
    });
    const quoting = add({ title: "Lantern", summary: `Note: ${KEPT}.` });
    const source = board.add(SOURCE, "Portal", []);
    for (const callId of [banned, quoting, source, "nowhere"])
      await expect(
        plan("update_call", { callId, status: "CLOSED" }),
      ).rejects.toThrow(NOT_A_CALL);
    // Not told of either: people can add one twice in the app, too.
    const { lines } = await plan("add_call", { title: "New", link: LINK });
    expect(JSON.stringify(lines)).not.toContain("Quiet");

    const open = add({ title: "Open" });
    const { todo } = await plan("update_call", { callId: open, funder: "T" });
    board.settings.keptFromModels.push({ id: "k2", documentId: open } as never);
    await expect(run("update_call", todo)).rejects.toThrow(NOT_A_CALL);
    expect(board.mutations).toEqual([]);
  });

  it("holds for kinds of records that aren't ticked", async () => {
    const source = board.add(SOURCE, "Portal", []);
    const calls = board.ctx({ types: [CALL] });
    const sources = board.ctx({ types: [SOURCE] });
    const link = "https://a.example";
    for (const [name, args, ctx] of [
      ["add_call", { title: "A", link }, sources],
      ["update_call", { callId: source, status: "OPEN" }, sources],
      ["add_source", { name: "A", link }, calls],
      ["update_source", { sourceId: source, watch: false }, calls],
      ["delete_source", { sourceId: source }, calls],
    ] as const)
      await expect(plan(name, args, ctx)).rejects.toThrow("has no access to");
    const { todo } = await plan("delete_source", { sourceId: source });
    await expect(run("delete_source", todo, calls)).rejects.toThrow(
      "has no access to",
    );
    expect(board.docs.has(source)).toBe(true);
  });
});

describe("sources", () => {
  const args = { name: "Harbour list", link: "https://harbour.example/calls" };

  it("adds one once, read as a web page", async () => {
    const { lines, todo } = await plan("add_source", args);
    expect(texts(lines).slice(0, 3)).toEqual([
      "Name: — → Harbour list",
      "Web address: — → https://harbour.example/calls",
      "How it is read: — → A web page",
    ]);
    const { documents } = await run("add_source", todo);
    expect(board.state(documents[0].id)).toMatchObject({
      title: "Harbour list",
      url: "https://harbour.example/calls",
      reader: "WEB_PAGE",
      gives: "CALLS",
      active: true,
    });
    await expect(
      plan("add_source", { name: "Again", link: `${args.link}/` }),
    ).rejects.toThrow("already has a source with this address: “Harbour list”");
    await expect(run("add_source", todo)).rejects.toThrow("already has");
  });

  it("knows the address of the EU portal, and needs one for a page", async () => {
    const { todo } = await plan("add_source", {
      name: "EU",
      howRead: "EU_PORTAL",
    });
    expect(todo).toMatchObject({
      draft: {
        reader: "EU_PORTAL",
        url: expect.stringContaining("ec.europa.eu") as string,
      },
    });
    await expect(plan("add_source", { name: "Page" })).rejects.toThrow(
      "A source that is read needs a web address.",
    );
  });

  it("changes one, and turns watching it off", async () => {
    const { documents } = await run(
      "add_source",
      (await plan("add_source", args)).todo,
    );
    const [{ id: sourceId }] = documents;
    const { lines, todo } = await plan("update_source", {
      sourceId,
      name: "Harbour",
      watch: false,
    });
    expect(texts(lines)).toEqual([
      "Name: Harbour list → Harbour",
      "Watch this source: On → Off",
    ]);
    await run("update_source", todo);
    expect(board.state(sourceId)).toMatchObject({
      title: "Harbour",
      url: args.link,
      active: false,
    });
    await expect(
      plan("update_source", { sourceId, watch: false }),
    ).rejects.toThrow("nothing would change");
  });

  it("deletes one, and says when it is still there", async () => {
    const id = board.add(SOURCE, "Old", [
      GrantSource.actions.setSource({ title: "Old", gives: "CALLS" }),
    ]);
    const { lines, touches, todo } = await plan("delete_source", {
      sourceId: id,
    });
    expect(lines.at(-1)?.after).toContain("This can't be brought back.");
    expect(touches).toEqual([id, "grants-1"]);
    board.broken = "Forbidden";
    await expect(run("delete_source", todo)).rejects.toThrow(
      "The source “Old” couldn't be deleted.",
    );
    board.broken = null;
    expect(await run("delete_source", todo)).toEqual({
      text: "The source “Old” is deleted.",
      documents: [],
    });
    expect(board.docs.has(id)).toBe(false);
  });
});
