import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { APP_ICON_URL, driveIconToSet } from "./app-icon.js";

const designSystemIcon = readFileSync(
  new URL("../../../design-system/app-icon.svg", import.meta.url),
  "utf8",
);

const decode = (uri: string) => {
  const prefix = "data:image/svg+xml,";
  expect(uri.startsWith(prefix)).toBe(true);
  return decodeURIComponent(uri.slice(prefix.length));
};

describe("driveIconToSet", () => {
  it("gives a drive without an icon the design system's app icon", () => {
    for (const none of [null, undefined, "", "   "]) {
      const icon = driveIconToSet(none);
      expect(icon).not.toBeNull();
      expect(decode(icon ?? "")).toBe(designSystemIcon.trim());
    }
  });

  it("leaves an icon the drive already has", () => {
    expect(driveIconToSet("https://example.org/team-logo.png")).toBeNull();
    expect(driveIconToSet("data:image/png;base64,iVBORw0KGgo=")).toBeNull();
  });
});

describe("an earlier version of the app's own icon", () => {
  const svgUrl = (svg: string) =>
    `data:image/svg+xml,${encodeURIComponent(svg)}`;

  it("is replaced by the current one", () => {
    const earlier = svgUrl(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" id="grant-management-app-icon"><rect width="512" height="512" fill="#000"/></svg>',
    );
    expect(driveIconToSet(earlier)).toBe(APP_ICON_URL);
  });

  it("is left alone once it is the current one", () => {
    expect(driveIconToSet(APP_ICON_URL)).toBeNull();
  });

  it("is not confused with someone's own SVG icon", () => {
    const theirs = svgUrl(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/></svg>',
    );
    expect(driveIconToSet(theirs)).toBeNull();
  });
});

describe("the icon's colours", () => {
  const hexes = (text: string) =>
    new Set(
      [...text.matchAll(/#[0-9a-f]{6}\b/gi)].map((m) => m[0].toLowerCase()),
    );

  it("are the colours the design system documents for the icon", () => {
    const documented = new Set(["#1ea070", "#0f6148", "#ffffff", "#ffd25c"]);
    expect(
      [...hexes(designSystemIcon)].filter((c) => !documented.has(c)),
    ).toEqual([]);
    expect([...hexes(designSystemIcon)]).toEqual(
      expect.arrayContaining(["#1ea070", "#0f6148", "#ffd25c"]),
    );
  });
});

describe("the host configs", () => {
  const readHost = async (path: string) =>
    (await import(path)) as {
      default: {
        reactor: {
          drives:
            | {
                slug?: string;
                name: string;
                icon?: string;
                preferredEditor?: string;
              }[]
            | Record<string, unknown>;
        };
      };
    };
  const drivesOf = (host: { reactor: { drives: unknown } }) =>
    host.reactor.drives as {
      slug?: string;
      name: string;
      icon?: string;
      preferredEditor?: string;
    }[];

  it("gives the Grant Management drive its own slug, editor and icon", async () => {
    const source = readFileSync(
      new URL("../../../hosts/switchboard/host.js", import.meta.url),
      "utf8",
    );
    expect(source).toContain(
      `const GRANT_MANAGEMENT_DRIVE_ICON =\n  "${APP_ICON_URL}";`,
    );
    expect(source).toContain(`icon: GRANT_MANAGEMENT_DRIVE_ICON`);
    const host = await readHost("../../../hosts/switchboard/host.js");
    const drive = drivesOf(host.default)[0];
    expect(drive).toMatchObject({
      slug: "grant-management",
      name: "Grant Management",
      preferredEditor: "grant-management",
      icon: APP_ICON_URL,
    });
  });

  it("leaves Connect's own default drive a plain Powerhouse drive", async () => {
    const host = await readHost("../../../hosts/connect/host.js");
    expect(drivesOf(host.default)).toEqual([
      { slug: "powerhouse", name: "Powerhouse" },
    ]);
  });
});
