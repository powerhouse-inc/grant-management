import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import type { CallState } from "../../../lib/call/types.js";
import { PointsPanel } from "../PointsPanel.js";

type Point = NonNullable<CallState["points"]>[number];
const point = (kind: Point["kind"], text: string): Point => ({
  kind,
  text,
  source: { fileId: "f1", page: 1, words: `Words of ${text}` },
});
const show = (points: Point[] | null) =>
  renderToStaticMarkup(
    <PointsPanel
      call={{ points, files: [] }}
      callId="call"
      onOpenPage={() => {}}
    />,
  );

it("groups what the funder wants by kind, the aims first, with its words", () => {
  const html = show([
    point("PAST_WINNER", "It funded a bakery."),
    point("AIM", "It wants shared tools."),
    point("NOT_FUNDED", "It pays for no machines."),
  ]);
  const at = (words: string) => html.indexOf(words);
  expect(at("It wants shared tools.")).toBeGreaterThan(-1);
  expect(at("It wants shared tools.")).toBeLessThan(
    at("It pays for no machines."),
  );
  expect(at("It pays for no machines.")).toBeLessThan(
    at("It funded a bakery."),
  );
  expect(html).toContain("Words of It funded a bakery.");
});

it("shows nothing for a call without points, or one read before they were kept", () => {
  expect(show([])).toBe("");
  expect(show(null)).toBe("");
});
