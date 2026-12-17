import { ArrowDown, ChevronDown, List } from "lucide-react";
import { useRef } from "react";
import { Button } from "../../ui/components.js";
import { strings } from "../../ui/strings.js";

const text = strings.call;
const sections = [
  ["gm-call-overview", text.overview],
  ["gm-call-reading", text.readingLabel],
  ["gm-call-history", text.historyLabel],
  ["gm-call-dates", text.datesAndFiles],
  ["gm-call-applicant", text.applicantHeading],
  ["gm-call-conditions", text.conditionsHeading],
  ["gm-call-requirements", text.requirementsLabel],
  ["gm-call-criteria", text.criteriaLabel],
  ["gm-call-changes", text.changesLabel],
];

export function CallNavigation({
  onDecision,
}: {
  onDecision: (() => void) | null;
}) {
  const menu = useRef<HTMLDetailsElement>(null);

  function jump(id: string) {
    if (menu.current) menu.current.open = false;
    const target = document.getElementById(id);
    if (!target) return;
    if (target instanceof HTMLDetailsElement) target.open = true;
    target.scrollIntoView({ block: "start" });
    target.focus({ preventScroll: true });
  }

  const links = sections.map(([id, label]) => (
    <a
      key={id}
      href={`#${id}`}
      onClick={(event) => {
        event.preventDefault();
        jump(id);
      }}
    >
      {label}
    </a>
  ));

  return (
    <nav className="gm-call-nav" aria-label={text.sections}>
      <details
        ref={menu}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget))
            event.currentTarget.open = false;
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.currentTarget.open = false;
            event.currentTarget.querySelector("summary")?.focus();
          }
        }}
      >
        <summary className="gm-row">
          <List aria-hidden />
          {text.sections}
          <ChevronDown aria-hidden />
        </summary>
        <div>{links}</div>
      </details>
      <div className="gm-call-links">{links}</div>
      <Button
        kind="primary"
        onClick={onDecision ?? (() => jump("gm-call-applicant"))}
      >
        {onDecision ? text.goToDecision : text.chooseApplicant}
        <ArrowDown aria-hidden />
      </Button>
    </nav>
  );
}
