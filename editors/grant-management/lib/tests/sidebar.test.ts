import { describe, expect, it } from "vitest";
import {
  DRAWER_BELOW,
  RAIL_BELOW,
  frameBand,
  sidebarMode,
  toggleSidebar,
} from "../sidebar.js";

describe("frameBand", () => {
  it("keeps the full sidebar while the frame isn't measured", () => {
    expect(frameBand(0)).toBe("full");
    expect(frameBand(Number.NaN)).toBe("full");
    expect(frameBand(-5)).toBe("full");
  });

  it("puts the sidebar in a drawer on a phone", () => {
    expect(frameBand(320)).toBe("drawer");
    expect(frameBand(390)).toBe("drawer");
    expect(frameBand(DRAWER_BELOW - 1)).toBe("drawer");
  });

  it("makes it a rail between a phone and a tablet", () => {
    expect(frameBand(DRAWER_BELOW)).toBe("rail");
    // A 768 px tablet inside Connect, whose own rail takes 58 px.
    expect(frameBand(710)).toBe("rail");
    expect(frameBand(RAIL_BELOW - 1)).toBe("rail");
  });

  it("shows the full sidebar from a tablet up", () => {
    expect(frameBand(RAIL_BELOW)).toBe("full");
    expect(frameBand(1382)).toBe("full");
  });
});

describe("sidebarMode", () => {
  it("follows the frame until the person chooses", () => {
    expect(sidebarMode("full", undefined)).toBe("full");
    expect(sidebarMode("rail", undefined)).toBe("rail");
    expect(sidebarMode("drawer", undefined)).toBe("drawer");
  });

  it("lets the person's choice win in the band they made it in", () => {
    expect(sidebarMode("full", { mode: "rail", band: "full" })).toBe("rail");
    expect(sidebarMode("rail", { mode: "full", band: "rail" })).toBe("full");
  });

  it("drops the choice in another band, so a narrower frame still minimises", () => {
    expect(sidebarMode("rail", { mode: "full", band: "full" })).toBe("rail");
    expect(sidebarMode("full", { mode: "full", band: "rail" })).toBe("full");
    expect(sidebarMode("full", { mode: "rail", band: "rail" })).toBe("full");
  });

  it("always uses the drawer on a phone", () => {
    expect(sidebarMode("drawer", { mode: "full", band: "rail" })).toBe(
      "drawer",
    );
    expect(sidebarMode("drawer", { mode: "rail", band: "full" })).toBe(
      "drawer",
    );
  });
});

describe("toggleSidebar", () => {
  it("collapses a full sidebar and expands a rail, in the band it is pressed in", () => {
    expect(toggleSidebar("full", undefined)).toEqual({
      mode: "rail",
      band: "full",
    });
    expect(toggleSidebar("rail", undefined)).toEqual({
      mode: "full",
      band: "rail",
    });
  });

  it("turns back a choice made in the same band", () => {
    const collapsed = toggleSidebar("full", undefined);
    expect(toggleSidebar("full", collapsed)).toEqual({
      mode: "full",
      band: "full",
    });
  });

  it("starts from what shows when the choice was made in another band", () => {
    // Collapsed on a wide frame, then pressed on a narrower one: the rail shows, so the press expands it.
    expect(toggleSidebar("rail", { mode: "rail", band: "full" })).toEqual({
      mode: "full",
      band: "rail",
    });
  });

  it("chooses nothing on a phone, where the drawer opens instead", () => {
    const choice = { mode: "rail", band: "full" } as const;
    expect(toggleSidebar("drawer", choice)).toBe(choice);
    expect(toggleSidebar("drawer", undefined)).toBeUndefined();
  });
});
