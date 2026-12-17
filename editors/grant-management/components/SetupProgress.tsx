import { Check } from "lucide-react";
import { strings } from "../ui/strings.js";

type Step = "decider" | "calls" | "company";

/** Only mark records we have seen. Calls and companies may exist in either order. */
export function SetupProgress({
  current,
  hasCompany,
}: {
  current: Step;
  hasCompany: boolean;
}) {
  const t = strings.firstRun;
  const steps = [
    { id: "decider", label: t.decider, done: current !== "decider" },
    { id: "calls", label: t.calls, done: current === "company" },
    { id: "company", label: t.company, done: hasCompany },
  ];
  return (
    <ol className="gm-setup-steps" aria-label={t.title}>
      {steps.map(({ id, label, done }, index) => (
        <li
          key={id}
          aria-current={current === id ? "step" : undefined}
          data-done={done}
        >
          <span className="gm-step-number">
            {done ? <Check size={16} aria-label={t.done} /> : index + 1}
          </span>
          {label}
        </li>
      ))}
    </ol>
  );
}
