import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { anApplication } from "../../../lib/application/tests/fixtures.js";
import { ApplicationSections } from "../ApplicationSections.js";

const render = (
  writeBack: Parameters<typeof ApplicationSections>[0]["writeBack"],
) =>
  renderToStaticMarkup(
    <ApplicationSections
      state={anApplication({ stage: "DECIDED" })}
      writeBack={writeBack}
      showRows
      showChecks={false}
      showPackage={false}
      showAfter
      showLessonsOnly={false}
    />,
  );

describe("the application's side menu", () => {
  it("names Give back to the vault where its panel shows, with where it stands", () => {
    const html = render("TO_APPROVE");
    expect(html).toContain("Give back to the vault");
    expect(html).toContain("To approve");
    expect(render("SENT")).toContain("Sent");
  });

  it("leaves it out where the panel doesn't show", () => {
    expect(render(null)).not.toContain("Give back to the vault");
  });

  it("marks a failed send for attention", () => {
    expect(render("FAILED")).toMatch(
      /Give back to the vault<span class="gm-note" data-alert="true">Failed<\/span>/,
    );
    expect(render("SENT")).not.toContain('data-alert="true"');
  });
});
