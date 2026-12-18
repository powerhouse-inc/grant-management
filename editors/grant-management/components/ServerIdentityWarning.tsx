import { TriangleAlert } from "lucide-react";
import { fill } from "../lib/call/text.js";
import { switchboardPerson, type SettingsPerson } from "../lib/settings.js";
import { Button, Callout } from "../ui/components.js";
import { strings } from "../ui/strings.js";

/**
 * A calm warning when the Switchboard's own address is also listed as a
 * person or decider. Shows nothing when the address is not known or matches
 * nobody.
 */
export function ServerIdentityWarning({
  people,
  switchboardAddress,
  onOpenSettings,
}: {
  people: readonly SettingsPerson[];
  switchboardAddress?: string | null;
  onOpenSettings?: () => void;
}) {
  const person = switchboardPerson(switchboardAddress, people);
  if (!person) return null;
  const text = strings.settings;
  return (
    <Callout
      tone="amber"
      role="status"
      icon={<TriangleAlert size={18} aria-hidden />}
      title={fill(text.serverIdentityTitle, { name: person.name })}
      action={
        onOpenSettings ? (
          <Button onClick={onOpenSettings}>
            {strings.now.openSettingsAction}
          </Button>
        ) : undefined
      }
    >
      {fill(text.serverIdentityNote, { name: person.name })}
    </Callout>
  );
}
