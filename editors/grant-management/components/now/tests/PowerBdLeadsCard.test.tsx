import { GrantCall } from "document-models/grant-call";
import type { ComponentProps, ReactElement, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setServerPorts } from "../../../lib/server.js";
import { Button, Dialog } from "../../../ui/components.js";
import { PowerBdLeadsChooser } from "../../settings/PowerBdLeadsChooser.js";
import { PowerBdLeadsCard } from "../PowerBdLeadsCard.js";

type Cell = { value?: unknown; deps?: readonly unknown[]; stop?: unknown };

const at = vi.hoisted(() => ({
  address: "0x1111111111111111111111111111111111111111",
  documents: [] as unknown[],
  // The card's own hooks while it is shown; null leaves React to itself.
  hooks: null as Record<string, (...given: never[]) => unknown> | null,
}));

vi.mock("react", async (original) => {
  const react = await original<Record<string, unknown>>();
  const own = (name: string) =>
    ((...given: never[]) =>
      (at.hooks?.[name] ?? (react[name] as (...all: never[]) => unknown))(
        ...given,
      )) as unknown;
  return {
    ...react,
    useState: own("useState"),
    useEffect: own("useEffect"),
    useMemo: own("useMemo"),
    useCallback: own("useCallback"),
  };
});

vi.mock("@powerhousedao/reactor-browser", () => ({
  useRenownAuth: () => ({ address: at.address }),
  usePHToast: () => undefined,
}));

vi.mock("../../data/driveData.js", () => ({
  useDriveBackend: () => undefined,
  useDriveCreate: () => ({}),
  useDriveDocuments: () => at.documents,
  useDriveWritable: () => true,
  useRefreshDrive: () => () => undefined,
}));

/** Shows the card the way Now does, with its state and effects, without a browser. */
function showCard() {
  const cells: Cell[] = [];
  let next = 0;
  let dirty = true;
  let effects: (() => void)[] = [];
  let tree: ReactNode = null;
  const cell = () => (cells[next++] ??= {});
  const same = (one: Cell, deps: readonly unknown[]) =>
    one.deps?.length === deps.length &&
    deps.every((dep, index) => Object.is(dep, one.deps?.[index]));
  const memo = (make: () => unknown, deps: readonly unknown[]) => {
    const one = cell();
    if (!same(one, deps)) Object.assign(one, { value: make(), deps });
    return one.value;
  };
  const hooks = {
    useState: (first: unknown) => {
      const one = cell();
      if (!("value" in one)) {
        one.value = typeof first === "function" ? first() : first;
      }
      const set = (to: unknown) => {
        one.value = typeof to === "function" ? to(one.value) : to;
        dirty = true;
      };
      return [one.value, set];
    },
    useMemo: memo,
    useCallback: (made: unknown, deps: readonly unknown[]) =>
      memo(() => made, deps),
    useEffect: (run: () => unknown, deps: readonly unknown[]) => {
      const one = cell();
      if (same(one, deps)) return;
      one.deps = deps;
      effects.push(() => {
        if (typeof one.stop === "function") one.stop();
        one.stop = run();
      });
    },
  };
  const draw = () => {
    while (dirty) {
      dirty = false;
      next = 0;
      at.hooks = hooks;
      try {
        tree = PowerBdLeadsCard({ onOpenCall: () => undefined });
      } finally {
        at.hooks = null;
      }
      for (const run of effects.splice(0)) run();
    }
  };
  const find = <P,>(type: unknown, node: ReactNode): P | undefined => {
    if (Array.isArray(node)) {
      for (const each of node as ReactNode[]) {
        const found = find<P>(type, each);
        if (found) return found;
      }
      return undefined;
    }
    if (typeof node !== "object" || node === null) return undefined;
    const { type: is, props } = node as ReactElement<{
      children?: ReactNode;
      action?: ReactNode;
    }>;
    if (is === type) return props as P;
    return find<P>(type, props.action) ?? find<P>(type, props.children);
  };
  draw();
  return {
    /** Draws again, for a change from outside. */
    again: () => {
      dirty = true;
      draw();
    },
    /** Lets the server's answers arrive. */
    settle: async () => {
      for (let round = 0; round < 5; round++) {
        await new Promise((resolve) => setTimeout(resolve));
        draw();
      }
    },
    choose: () => {
      find<ComponentProps<typeof Button>>(Button, tree)?.onClick?.(
        undefined as never,
      );
      draw();
    },
    close: () => {
      find<ComponentProps<typeof Dialog>>(Dialog, tree)?.close();
      draw();
    },
    chooser: () =>
      find<ComponentProps<typeof PowerBdLeadsChooser>>(
        PowerBdLeadsChooser,
        tree,
      ),
    draw,
    text: () =>
      renderToStaticMarkup(tree)
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " "),
  };
}

const LEADS = ["opp-a", "opp-b", "opp-c"];
let asked: { query: string; type: unknown }[] = [];
/** What the server does with a request, when it isn't simply answered. */
let instead: ((query: string) => Promise<unknown> | undefined) | undefined;
let restore: () => void;

const kinds = () =>
  asked.map(({ query, type }) =>
    query.includes("documentIncomingRelationships")
      ? "parent"
      : `${String(type)}${/\bstate\b/.test(query) ? " with state" : ""}`,
  );
const FULL = [
  "powerbd/opportunity with state",
  "powerbd/contact with state",
  ...LEADS.map(() => "parent"),
];
const asksForState = (query: string) => /\bstate\b/.test(query);

beforeEach(() => {
  vi.stubGlobal("window", { location: { origin: "https://connect.example" } });
  const held = GrantCall.utils.createDocument();
  held.state.global.externalId = "opp-c";
  at.documents = [held];
  at.address = "0x1111111111111111111111111111111111111111";
  asked = [];
  instead = undefined;
  restore = setServerPorts({
    graphqlUrl: () => Promise.resolve("https://switchboard.example/graphql"),
    vaultGraphqlUrl: () => Promise.reject(new Error("no vault")),
    signedIn: () => true,
    upload: () => Promise.reject(new Error("no upload")),
    client: () => ({
      request: <T,>(query: string, variables?: Record<string, unknown>) => {
        asked.push({ query, type: variables?.type });
        const other = instead?.(query);
        if (other) return other as Promise<T>;
        const ids = variables?.type === "powerbd/opportunity" ? LEADS : [];
        return Promise.resolve({
          findDocuments: {
            items: ids.map((id) => ({
              id,
              ...(asksForState(query)
                ? { state: { global: { name: `Lead ${id}` } } }
                : {}),
            })),
            hasNextPage: false,
            cursor: null,
          },
        } as T);
      },
      execute: () => Promise.reject(new Error("no write")),
      newDocument: () => Promise.reject(new Error("no write")),
      create: () => Promise.reject(new Error("no write")),
    }),
  });
});

afterEach(() => {
  restore();
  vi.unstubAllGlobals();
});

describe("the Power BD card on Now", () => {
  it("asks the server once, for ids alone, to show its count", async () => {
    const card = showCard();
    await card.settle();
    expect(card.text()).toContain("2 funding leads in Power BD");
    expect(kinds()).toEqual(["powerbd/opportunity"]);
  });

  it("loads the leads once, when the chooser first opens, and stays open meanwhile", async () => {
    const card = showCard();
    await card.settle();
    asked = [];
    card.choose();
    expect(card.text()).toContain("Looking for Power BD opportunities");
    expect(card.text()).toContain("2 funding leads in Power BD");
    await card.settle();
    expect(kinds()).toEqual(FULL);
    expect(card.text()).not.toContain("Looking for Power BD opportunities");
    expect(card.text()).toContain("Lead opp-a");
    expect(card.text()).toContain("2 funding leads in Power BD");
    expect(
      card.chooser()?.data.unimported.map((lead) => lead.sourceId),
    ).toEqual(["opp-a", "opp-b"]);
    card.close();
    card.choose();
    await card.settle();
    expect(kinds()).toEqual(FULL);
  });

  it("counts an import at once, and keeps a half import for the next opening", async () => {
    const card = showCard();
    await card.settle();
    card.choose();
    await card.settle();
    const progress = { callId: "call-b" } as never;
    card.chooser()?.data.markImported("opp-a", "call-a");
    card.chooser()?.data.setUnfinished(new Map([["opp-b", progress]]));
    card.draw();
    card.close();
    expect(card.text()).toContain("1 funding lead in Power BD");
    card.choose();
    expect(card.chooser()?.data.unfinished.get("opp-b")).toBe(progress);
  });

  it("keeps the dialog when the leads can't be loaded, to try again", async () => {
    const card = showCard();
    await card.settle();
    instead = (query) =>
      asksForState(query)
        ? Promise.reject(new Error("Failed to fetch"))
        : undefined;
    card.choose();
    await card.settle();
    expect(card.text()).toContain("Try again");
    instead = undefined;
    card.chooser()?.data.reload();
    card.draw();
    await card.settle();
    expect(card.text()).toContain("Lead opp-a");
    expect(card.text()).not.toContain("Try again");
  });

  it("asks again at every showing, and shows nothing when refused", async () => {
    await showCard().settle();
    instead = () =>
      Promise.reject(
        Object.assign(new Error("Forbidden"), { response: { status: 403 } }),
      );
    const card = showCard();
    await card.settle();
    expect(asked.length).toBeGreaterThan(1);
    expect(card.text().trim()).toBe("");
  });

  it("drops the count as soon as somebody else is signed in", async () => {
    const card = showCard();
    await card.settle();
    expect(card.text()).toContain("2 funding leads");
    instead = () => Promise.resolve({ findDocuments: { items: [] } });
    at.address = "0x2222222222222222222222222222222222222222";
    card.again();
    expect(card.text().trim()).toBe("");
    await card.settle();
    expect(card.text().trim()).toBe("");
  });
});
