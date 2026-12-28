import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { NOTHING_BLOCKS, type Blocking } from "../../../lib/call/requests.js";
import type { ScreenContext } from "../context.js";
import { Waiting } from "../ApplicationScreen.js";

vi.mock("@powerhousedao/reactor-browser", () => ({}));

const AT = "2026-12-28T10:00:00.000Z";

function render(blocking: Blocking, refreshAskedAt: string | null = AT) {
  const ctx = {
    state: { stage: "PREPARING", callVersion: 1, refreshAskedAt },
    call: null,
    now: "2026-12-28T10:01:00.000Z",
    blocking,
    busy: false,
  } as unknown as ScreenContext;
  return renderToStaticMarkup(<Waiting ctx={ctx} />);
}

describe("an update to the latest call that was asked for", () => {
  it("is under way while the workflows run", () => {
    expect(render(NOTHING_BLOCKS)).toContain("Updating to the latest call…");
  });

  it("is said to be stopped, and why, while no workflow runs", () => {
    const html = render({ ...NOTHING_BLOCKS, runtime: "OFF" });
    expect(html).toContain("The checks can&#x27;t run right now");
    expect(html).not.toContain("Updating to the latest call…");
  });

  it("says nothing when nothing was asked for", () => {
    expect(render({ ...NOTHING_BLOCKS, runtime: "OFF" }, null)).toBe("");
  });
});
