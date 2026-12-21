import { readdirSync, readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  ChangedBadge,
  ConditionOutcomeBadge,
  MakerBadge,
  RowStateBadge,
} from "../components.js";
import { conditionOutcomes, makers, rowStates } from "../vocabulary.js";

const label = (entry: readonly unknown[]) => String(entry[0]);

describe("badges as icons alone, as in a table column", () => {
  it("shows the words by default", () => {
    const html = renderToStaticMarkup(<RowStateBadge value="CONFIRMED" />);
    expect(html).not.toContain("gm-badge-icon");
    expect(html).not.toContain("gm-visually-hidden");
    expect(html).not.toContain("title=");
    expect(html).toContain(label(rowStates.CONFIRMED));
  });

  it.each([
    [
      "state",
      <RowStateBadge key="s" value="DRAFTED" iconOnly />,
      label(rowStates.DRAFTED),
    ],
    [
      "maker",
      <MakerBadge key="m" value="MODEL" iconOnly />,
      label(makers.MODEL),
    ],
    ["change", <ChangedBadge key="c" version={12} iconOnly />, "12"],
    [
      "outcome",
      <ConditionOutcomeBadge key="o" value="NOT_KNOWN" iconOnly />,
      label(conditionOutcomes.NOT_KNOWN),
    ],
  ])(
    "keeps the %s's words for screen readers and on hover",
    (_, badge, words) => {
      const html = renderToStaticMarkup(badge);
      expect(html).toContain('class="gm-badge');
      expect(html).toContain("gm-badge-icon");
      expect(html).toMatch(new RegExp(`title="[^"]*${words}`));
      expect(html).toMatch(
        new RegExp(`<span class="gm-visually-hidden">[^<]*${words}`),
      );
    },
  );

  it("draws every badge as a plain pill, a drafted or unknown one too", () => {
    for (const badge of [
      <RowStateBadge key="d" value="DRAFTED" />,
      <RowStateBadge key="i" value="DRAFTED" iconOnly />,
      <ConditionOutcomeBadge key="n" value="NOT_KNOWN" />,
      <ConditionOutcomeBadge key="t" value="TO_DECLARE" />,
      <MakerBadge key="m" value="MODEL" />,
    ]) {
      expect(renderToStaticMarkup(badge)).not.toContain("dashed");
    }
  });

  it("has no dashed or dotted line anywhere in the design system", () => {
    const folder = new URL("../../../../design-system/", import.meta.url);
    const sheets = readdirSync(folder).filter((name) => name.endsWith(".css"));
    expect(sheets).toContain("components.css");
    for (const sheet of sheets) {
      const css = readFileSync(new URL(sheet, folder), "utf8");
      expect(css, sheet).not.toMatch(/\b(dashed|dotted)\b/);
    }
  });
});
