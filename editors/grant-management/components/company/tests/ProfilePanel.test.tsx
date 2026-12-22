import { renderToStaticMarkup } from "react-dom/server";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";
import { ProfilePanel } from "../ProfilePanel.js";

vi.mock("../../data/useVaultNotes.js", () => ({
  useVaultNotes: () =>
    new Map([["note-1", { title: "Bench planner", from: null, fromId: null }]]),
  useVaultDriveId: () => "vault",
}));
vi.mock("../../vault/links.js", () => ({ useVaultLinkProps: () => undefined }));

const at = "2026-12-21T07:00:00.000Z";
const line = (
  id: string,
  text: string,
  kind: "BUILDS" | "DONE" | "PLANS" = "BUILDS",
) => ({
  id,
  kind,
  text,
  sources: [
    {
      kind: "VAULT" as const,
      documentId: "note-1",
      fileId: null,
      url: null,
      page: null,
      quote: "a bench planner for small workshops",
      seenAt: at,
    },
  ],
});
type Props = ComponentProps<typeof ProfilePanel>;
const show = (state: Partial<Props["state"]>, props: Partial<Props> = {}) =>
  renderToStaticMarkup(
    <ProfilePanel
      state={{
        profile: null,
        proposedProfile: null,
        profileAskedAt: null,
        profileOutcome: null,
        profileLeftOut: null,
        ...state,
      }}
      headingId="profile"
      nowMs={Date.parse(at)}
      mayDecide
      hasVault
      confirmedByName="Mira Lindqvist"
      onAsk={() => {}}
      onConfirm={() => {}}
      onDismiss={() => {}}
      onLeaveOut={() => {}}
      {...props}
    />,
  );

describe("ProfilePanel", () => {
  it("says what it is for while empty, and how to fill it", () => {
    expect(show({})).toContain("Read from the vault");
    const none = show({}, { hasVault: false });
    expect(none).toContain("name a vault in Settings");
    expect(none).not.toContain("Read from the vault");
    expect(show({ profileAskedAt: at })).toContain("Reading the vault");
  });

  it("shows a proposal as a form, with what changed and where it comes from", () => {
    const html = show({
      profile: {
        lines: [line("a", "It makes planners."), line("b", "It makes ovens.")],
        confirmedBy: "0x1",
        confirmedAt: at,
      },
      proposedProfile: {
        lines: [
          line("a", "It makes bench planners."),
          line("c", "Three bakeries use it.", "DONE"),
        ],
        at,
      },
    });
    for (const words of [
      "The vault has changed. Is this still right?",
      "Before: It makes planners.",
      "It makes bench planners.",
      "New",
      "No longer true?",
      "Bench planner",
      "a bench planner for small workshops",
      "Confirm what it does",
      "Not now",
    ])
      expect(html).toContain(words);
  });

  it("lets only a person who may decide answer it", () => {
    const html = show(
      { proposedProfile: { lines: [line("a", "It makes planners.")], at } },
      { mayDecide: false },
    );
    expect(html).toContain("A person who may decide confirms it");
    expect(html).not.toContain("Confirm what it does");
    expect(html).not.toContain("Leave this note out");
  });

  it("reads as short lists once confirmed, and says how the last look ended", () => {
    const html = show({
      profile: {
        lines: [
          line("a", "It makes planners."),
          line("p", "It plans a shop.", "PLANS"),
        ],
        confirmedBy: "0x1",
        confirmedAt: at,
      },
      profileOutcome: {
        at,
        outcome: "NOTHING_FOUND",
        count: null,
        reason: null,
      },
      profileLeftOut: ["note-1"],
    });
    expect(html).toContain("Confirmed by Mira Lindqvist");
    expect(html).toContain("Nothing has changed");
    expect(html).toContain("1 note is left out");
    expect(html).not.toContain("Has done");
    expect(
      show({
        profileOutcome: {
          at,
          outcome: "STOPPED",
          count: null,
          reason: "SPENDING_LIMIT",
        },
      }),
    ).toContain("stopped");
  });
});
