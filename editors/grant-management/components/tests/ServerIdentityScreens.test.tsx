import type { ComponentProps, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { GrantsNowData } from "../../lib/grants-types.js";
import { NOTHING_BLOCKS } from "../../lib/call/requests.js";
import type { GrantsQueryState } from "../../lib/use-grants.js";
import { localDeadline, NowScreen } from "../now/NowScreen.js";
import { SettingsScreen } from "../SettingsScreen.js";

const ALICE = "0x1111111111111111111111111111111111111111";
const BOB = "0x2222222222222222222222222222222222222222";
const OTHER = "0x3333333333333333333333333333333333333333";

const people = [
  {
    id: "p1",
    name: "Alice",
    address: ALICE,
    email: null,
    mayDecide: true,
  },
  {
    id: "p2",
    name: "Bob",
    address: BOB,
    email: null,
    mayDecide: false,
  },
];

vi.mock("@powerhousedao/reactor-browser", () => ({
  useRenownAuth: () => ({ address: ALICE }),
  usePHToast: () => undefined,
  useDrives: () => [],
}));

vi.mock("../data/driveData.js", () => ({
  useEditorRecord: <D,>(document: D) => [document, () => undefined],
  useDriveWrite: () => ({}),
  useDriveDocuments: () => [],
  useDriveBackend: () => undefined,
}));

vi.mock("../settings/AccessPanel.js", () => ({
  AccessPanel: () => null,
}));

vi.mock("../settings/PowerBdPanel.js", () => ({
  PowerBdPanel: () => null,
}));

vi.mock("../settings/VaultTopicsPanel.js", () => ({
  VaultTopicsPanel: () => null,
}));

vi.mock("../settings/SettingsSections.js", () => ({
  SettingsSections: ({ panels }: { panels: { people: ReactNode } }) => (
    <div>{panels.people}</div>
  ),
}));

const settingsDoc = {
  header: { id: "settings-1", name: "Grant Settings" },
  state: {
    global: {
      people,
      vaultDriveId: null,
      approvedTopics: [],
      keptFromModels: [],
      suggesting: false,
      monthlyLimitEur: 100,
      pendingErasures: [],
      spending: [],
    },
  },
} as unknown as ComponentProps<typeof SettingsScreen>["settingsDoc"];

function renderSettings(switchboardAddress?: string | null) {
  return renderToStaticMarkup(
    <SettingsScreen
      driveId="drive-1"
      settingsDoc={settingsDoc}
      switchboardAddress={switchboardAddress}
      onOpenCall={() => {}}
    />,
  );
}

const nowQuery = {
  data: {
    grantsNow: { now: "2026-12-18T10:00:00.000Z", items: [] },
  } as unknown as GrantsNowData,
  problem: undefined,
  loading: false,
  reload: () => {},
} as GrantsQueryState<GrantsNowData>;

function renderNow(switchboardAddress?: string | null) {
  return renderToStaticMarkup(
    <NowScreen
      onAddCall={() => {}}
      query={nowQuery}
      applications={[]}
      calls={[]}
      blocking={NOTHING_BLOCKS}
      companies={[]}
      people={people}
      suggesting={false}
      address={ALICE}
      switchboardAddress={switchboardAddress}
      actor={{ signedIn: true, mayDecide: true, deciders: ["Alice"] }}
      go={() => {}}
    />,
  );
}

describe("the Switchboard identity warning on Settings", () => {
  it("warns in the people section when the Switchboard signs as a listed person", () => {
    const html = renderSettings(ALICE.toUpperCase());
    expect(html).toContain("A job could then act as Alice.");
    expect(html).toContain(
      "Ask whoever looks after your workspace to give the automatic tasks an address of their own, or take that address off the people list.",
    );
    expect(html).toContain('data-tone="amber"');
    expect(html).toContain('role="status"');
  });

  it("shows nothing when the address is unknown or matches nobody", () => {
    for (const address of [null, undefined, OTHER, OTHER.toUpperCase()]) {
      const html = renderSettings(address);
      expect(html).not.toContain("A job could then act as");
    }
  });
});

describe("the Switchboard identity warning on Now", () => {
  it("shows the calm notice with a way to Settings when a person matches", () => {
    const html = renderNow(ALICE);
    expect(html).toContain("Automatic tasks use Alice&#x27;s address");
    expect(html).toContain("A job could then act as Alice.");
    expect(html).toContain("Open Settings");
    expect(html).toContain('data-tone="amber"');
    expect(html).toContain('role="status"');
  });

  it("shows nothing when the address is unknown or matches nobody", () => {
    for (const address of [null, undefined, OTHER]) {
      const html = renderNow(address);
      expect(html).not.toContain("A job could then act as");
    }
  });
});

it("offers both ways to get calls on empty Now", () => {
  const html = renderNow();
  expect(html).toContain("Add call");
  expect(html).toContain("Choose sources");
});
it("formats the time in the zone it labels", () => {
  expect(localDeadline("2027-01-03T11:00:00Z", "Europe/Lisbon")).toBe(
    "3 Jan 2027, 11:00 (Europe/Lisbon)",
  );
});
