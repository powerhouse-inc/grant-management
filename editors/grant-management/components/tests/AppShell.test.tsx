import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AppShell } from "../AppShell.js";

const render = () =>
  renderToStaticMarkup(
    <AppShell
      nav="Calls"
      routeKey="calls"
      onNavigate={() => {}}
      counts={{ Applications: 3, Now: 0 }}
    >
      <h1>Calls</h1>
    </AppShell>,
  );

describe("AppShell before its frame is measured", () => {
  // The frame is measured before the first paint; until then nothing may jump.
  it("shows the whole sidebar, its collapse button and no menu button", () => {
    const html = render();
    expect(html).toContain('data-sidebar="full"');
    expect(html).not.toContain("gs-collapsed");
    expect(html).toContain('aria-label="Grant Management sidebar"');
    expect(html).toMatch(
      /aria-label="Collapse sidebar"[^>]*aria-expanded="true"/,
    );
    expect(html).not.toContain("Open menu");
    expect(html).not.toContain("<dialog");
  });

  it("lights the current screen and keeps counts for a screen reader", () => {
    const html = render();
    expect(html).toMatch(/aria-label="Calls"[^>]*aria-current="page"/);
    expect(html).toContain('aria-description="3 items"');
    expect(html).toContain('data-count="3"');
    // A zero count shows nothing.
    expect(html).not.toContain('data-count="0"');
  });
});
