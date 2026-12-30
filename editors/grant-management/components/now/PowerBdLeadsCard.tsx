import { Inbox } from "lucide-react";
import { useState } from "react";
import { fill } from "../../lib/call/text.js";
import { Button, Callout, Dialog } from "../../ui/components.js";
import { strings } from "../../ui/strings.js";
import {
  PowerBdLeadsChooser,
  usePowerBdLeadsData,
} from "../settings/PowerBdLeadsChooser.js";

const text = strings.now;

/**
 * A card on Now when Power BD on this Switchboard has funding leads that are
 * not in this drive yet. Its button opens the same chooser as Settings, right
 * here, so a person can pick the leads to import.
 */
export function PowerBdLeadsCard({
  onOpenCall,
}: {
  /** Opens a call a lead already became. */
  onOpenCall: (callId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [opened, setOpened] = useState(false);
  const data = usePowerBdLeadsData(opened);
  const count = data.unimportedCount;
  return (
    <>
      {count > 0 && (
        <Callout
          tone="blue"
          icon={<Inbox size={18} aria-hidden />}
          title={text.powerBdLeadsTitle}
          action={
            <Button
              kind="primary"
              onClick={() => {
                setOpened(true);
                setOpen(true);
              }}
            >
              {text.powerBdLeadsAction}
            </Button>
          }
        >
          {count === 1
            ? text.powerBdLeadsOne
            : fill(text.powerBdLeadsMany, { count: String(count) })}
        </Callout>
      )}
      {open && (
        <Dialog
          title={strings.settings.powerBdDialogTitle}
          close={() => setOpen(false)}
        >
          <div className="gm-stack">
            <p className="gm-note">{strings.settings.powerBdNote}</p>
            <PowerBdLeadsChooser
              data={data}
              onImported={() => setOpen(false)}
              onOpenCall={onOpenCall}
            />
          </div>
        </Dialog>
      )}
    </>
  );
}
