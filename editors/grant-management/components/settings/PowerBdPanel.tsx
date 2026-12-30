import { Panel } from "../../ui/components.js";
import { strings } from "../../ui/strings.js";
import {
  PowerBdLeadsChooser,
  usePowerBdLeadsData,
} from "./PowerBdLeadsChooser.js";

const text = strings.settings;

/**
 * Funding opportunities from Power BD on the same Switchboard. A person
 * chooses the leads to import; each becomes a call in Calls and keeps a link
 * to the Power BD record it came from.
 */
export function PowerBdPanel({
  onOpenCall,
}: {
  /** Opens the call an imported lead became. */
  onOpenCall?: (callId: string) => void;
} = {}) {
  const data = usePowerBdLeadsData(true);
  return (
    <Panel className="gm-stack">
      <div>
        <h2>{text.powerBdHeading}</h2>
        <p className="gm-note">{text.powerBdNote}</p>
      </div>
      <PowerBdLeadsChooser data={data} onOpenCall={onOpenCall} />
    </Panel>
  );
}
