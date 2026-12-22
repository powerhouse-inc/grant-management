import { describe, expect, it } from "vitest";
import { TYPES } from "../documents.js";
import { companyProfile } from "../jobs/company-profile.js";
import { suggest } from "../jobs/suggest.js";
import { ModelFailed } from "../ports.js";
import {
  CALL,
  COMPANY,
  COMPANY_DRIVE,
  NOW,
  SETTINGS,
  asAlice,
  world,
  type World,
} from "./world.js";

const PLANNER = {
  id: "planner",
  title: "Bench planner",
  from: "Workshop handbook",
  topics: [],
  text: "Northwind Tools makes a bench planner that small workshops use to plan their batteries.",
};
const OVEN = {
  id: "oven",
  title: "Oven pilot",
  from: "Workshop handbook",
  topics: [],
  text: "The oven pilot ended in March and three bakeries kept the ovens.",
};

function withNotes(): World {
  const w = world()
    .put(
      TYPES.company,
      "company",
      COMPANY_DRIVE,
      COMPANY.setFact({
        id: "name",
        key: "NAME",
        value: "Northwind Tools",
        source: { kind: "PERSON", seenAt: NOW },
      }),
    )
    .act(
      "settings",
      asAlice(SETTINGS.setVaultDrive({ vaultDriveId: "vault" })),
      asAlice(SETTINGS.setSuggesting({ on: true })),
    );
  w.notes = [PLANNER, OVEN];
  return w;
}

const line = (over: object = {}) => ({
  id: null,
  kind: "BUILDS",
  text: "It makes a planner that small workshops use to plan their batteries.",
  sources: [
    { key: "note:planner", words: "a bench planner that small workshops" },
  ],
  ...over,
});
const answer = (...lines: object[]) => ({ lines, gone: [] });
const morning = (w: World) =>
  companyProfile(w.ports, "company", { asked: false });
const confirm = (w: World) =>
  w.act(
    "company",
    asAlice(
      COMPANY.confirmProfile({
        lines: w.company("company").proposedProfile?.lines ?? [],
        at: NOW,
      }),
    ),
  );

describe("Company profile", () => {
  it("proposes the lines whose words are in the note they name", async () => {
    const w = withNotes().reply(
      answer(
        line(),
        line({
          text: "It makes no such thing.",
          sources: [{ key: "note:planner", words: "a rocket" }],
        }),
        line({
          text: "Its name says it all.",
          sources: [{ key: "company", words: "Northwind Tools" }],
        }),
        line({ kind: "SLOGAN" }),
      ),
    );
    expect(await morning(w)).toEqual({ proposed: 1 });
    const { proposedProfile, profile } = w.company("company");
    expect(profile).toBeNull();
    expect(proposedProfile?.lines).toMatchObject([
      {
        kind: "BUILDS",
        sources: [
          {
            kind: "VAULT",
            documentId: "planner",
            quote: "a bench planner that small workshops",
          },
        ],
      },
    ]);
  });

  it("knows a note by its key when the model copied the page along with it", async () => {
    const w = withNotes().reply(
      answer(
        line({
          sources: [
            {
              key: "key=note:planner page=1",
              words: "a bench planner that small workshops",
            },
          ],
        }),
      ),
    );
    expect(await morning(w)).toEqual({ proposed: 1 });
  });

  it("asks a model again only when a note changed or a person asks, and never over a waiting proposal", async () => {
    const w = withNotes().reply(answer(line()), answer());
    await morning(w);
    expect(await morning(w)).toEqual({ skipped: "WAITING", proposed: 0 });
    confirm(w);
    expect(await morning(w)).toEqual({ skipped: "UNCHANGED", proposed: 0 });
    expect(w.sent).toHaveLength(1);

    w.notes = [PLANNER, { ...OVEN, text: `${OVEN.text} A fourth joined.` }];
    expect(await morning(w)).toEqual({ proposed: 0 });
    expect(w.sent).toHaveLength(2);
    expect(await morning(w)).toMatchObject({ skipped: "UNCHANGED" });

    w.act("company", COMPANY.requestProfile({ at: NOW })).reply(answer());
    await companyProfile(w.ports, "company", { asked: true });
    expect(w.sent).toHaveLength(3);
    expect(w.company("company").profileOutcome).toMatchObject({
      outcome: "NOTHING_FOUND",
    });
  });

  it("proposes what differs from the confirmed profile, line by line", async () => {
    const w = withNotes().reply(
      answer(
        line(),
        line({
          kind: "DONE",
          text: "Three bakeries use its ovens.",
          sources: [
            { key: "note:oven", words: "three bakeries kept the ovens" },
          ],
        }),
      ),
    );
    await morning(w);
    confirm(w);
    const [first, second] = w.company("company").profile?.lines ?? [];
    w.notes = [PLANNER, { ...OVEN, text: "Only one bakery kept the oven." }];
    w.reply({
      lines: [
        line(),
        line({
          id: second.id,
          kind: "DONE",
          text: "One bakery uses its oven.",
          sources: [{ key: "note:oven", words: "one bakery kept the oven" }],
        }),
      ],
      gone: [],
    });
    expect(await morning(w)).toEqual({ proposed: 1 });
    expect(w.company("company").proposedProfile?.lines).toMatchObject([
      first,
      { id: second.id, text: "One bakery uses its oven." },
    ]);

    // Dropping a line is a change too.
    w.act("company", asAlice(COMPANY.dismissProfile({ at: NOW })));
    w.notes = [PLANNER];
    w.reply({ lines: [], gone: [second.id] });
    await morning(w);
    expect(w.company("company").proposedProfile?.lines).toEqual([first]);
  });

  it("reads no note a person left out, that a newer one replaced, or that is kept from models", async () => {
    const w = withNotes().act(
      "company",
      asAlice(COMPANY.leaveOutNote({ noteId: "oven", leftOut: true })),
    );
    w.notes = [
      PLANNER,
      OVEN,
      { ...OVEN, id: "old", text: "An OLD-NOTE.", doubt: "REPLACED" },
    ];
    w.reply(answer(line()));
    await morning(w);
    expect(w.sentText()).toContain("bench planner");
    expect(w.sentText()).not.toContain("bakeries");
    expect(w.sentText()).not.toContain("OLD-NOTE");

    w.act(
      "settings",
      asAlice(
        SETTINGS.keepFromModels({
          id: "k",
          documentId: "planner",
          text: "the planner",
          at: NOW,
        }),
      ),
    ).act("company", COMPANY.requestProfile({ at: NOW }));
    expect(
      await companyProfile(w.ports, "company", { asked: true }),
    ).toMatchObject({ skipped: "NOTHING_TO_READ" });
  });

  it("says why it stopped to the person who asked, and tries again the next morning", async () => {
    const w = withNotes()
      .act("company", COMPANY.requestProfile({ at: NOW }))
      .reply(new ModelFailed(503, true));
    expect(await companyProfile(w.ports, "company", { asked: true })).toEqual({
      stopped: "MODEL_FAILED",
      proposed: 0,
    });
    expect(w.company("company")).toMatchObject({
      profileAskedAt: null,
      profileBasis: null,
      profileOutcome: { outcome: "STOPPED", reason: "MODEL_FAILED" },
    });
    w.reply(new ModelFailed(503, true), answer(line()));
    expect(await morning(w)).toMatchObject({ stopped: "MODEL_FAILED" });
    expect(await morning(w)).toEqual({ proposed: 1 });
    expect(await companyProfile(w.ports, "none", { asked: false })).toEqual({
      skipped: "NO_COMPANY",
      proposed: 0,
    });
    expect(await companyProfile(w.ports, "company", { asked: true })).toEqual({
      skipped: "NOT_ASKED",
      proposed: 0,
    });
  });
});

describe("Suggest with a confirmed profile", () => {
  const listed = (w: World, id: string, title: string) =>
    w.put(
      TYPES.call,
      id,
      COMPANY_DRIVE,
      CALL.setCallDetails({ title, status: "OPEN" }),
    );
  const TITLE = "Tools with which small workshops plan their batteries";

  it("ranks with it only once a person confirmed it, and cites the line", async () => {
    const w = listed(withNotes(), "planning", TITLE)
      .reply(answer(line()))
      .alwaysReply({
        calls: [{ call: "file:c1", fits: false, score: 5, line: null }],
      });
    expect(await suggest(w.ports)).toMatchObject({ profiles: 1 });
    expect(w.sentText()).not.toContain("p1: BUILDS");
    expect(w.call("planning").fits[0]).toMatchObject({
      fits: false,
      profile: null,
    });

    confirm(w).alwaysReply({
      calls: [{ call: "file:c1", fits: true, score: 80, line: "p1" }],
    });
    expect(await suggest(w.ports)).toMatchObject({ ranked: 1, refined: 1 });
    expect(w.sentText()).toContain("p1: BUILDS");
    expect(w.call("planning").fits[0]).toMatchObject({
      fits: true,
      because:
        "It is for what the company builds: “It makes a planner that small workshops use to plan their batteries.”",
    });
    // Nothing changed, so nothing is ranked again.
    expect(await suggest(w.ports)).toMatchObject({ ranked: 0 });
  });

  it("links a call to a line by code when no model answers", async () => {
    const w = listed(
      listed(withNotes(), "planning", TITLE),
      "fish",
      "Sustainable fisheries in the Adriatic",
    ).reply(answer(line()));
    await morning(w);
    confirm(w).alwaysReply(new ModelFailed(503, true));
    await suggest(w.ports);
    expect(w.call("planning").fits[0]).toMatchObject({ fits: true });
    expect(w.call("planning").fits[0].because).toContain(
      "It is for what the company builds",
    );
    expect(w.call("fish").fits[0]).toMatchObject({ fits: false });
  });
});
