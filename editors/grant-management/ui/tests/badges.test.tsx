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

  it("draws an icon alone as a solid circle, even for a drafted row", () => {
    const html = renderToStaticMarkup(
      <RowStateBadge value="DRAFTED" iconOnly />,
    );
    expect(html).not.toContain("gm-badge-dashed");
    expect(renderToStaticMarkup(<RowStateBadge value="DRAFTED" />)).toContain(
      "gm-badge-dashed",
    );
  });
});
