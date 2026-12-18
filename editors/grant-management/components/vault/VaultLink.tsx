/**
 * A vault note or source, opened in the vault app in this window. Without a
 * vault, or without the document's id, the words stay plain text.
 */
import { BookOpen } from "lucide-react";
import type { ReactNode } from "react";
import type { VaultNoteName } from "../../lib/vault-notes.js";
import { strings } from "../../ui/strings.js";
import { useVaultDriveId } from "../data/useVaultNotes.js";
import { useVaultLinkProps } from "./links.js";

export function VaultLink({
  documentId,
  children,
  label,
}: {
  documentId: string | null | undefined;
  children: ReactNode;
  /** What the link says to a screen reader, when its words alone are too short. */
  label?: string;
}) {
  const vaultDriveId = useVaultDriveId();
  const link = useVaultLinkProps(vaultDriveId, documentId);
  if (link === undefined) return <span>{children}</span>;
  return (
    <a {...link} className="gm-vault-link" aria-label={label}>
      <BookOpen size={14} aria-hidden />
      <span>
        {children}
        <span className="sr-only"> ({strings.common.opensInVault})</span>
      </span>
    </a>
  );
}

/** A cited vault note, and the source the vault made it from, each opening in the vault. */
export function VaultCitationName({
  documentId,
  note,
}: {
  documentId: string;
  note: VaultNoteName;
}) {
  return (
    <span className="gm-vault-cited">
      <VaultLink documentId={documentId}>{note.title}</VaultLink>
      {note.from !== null && (
        <>
          {" "}
          {strings.common.vaultFrom}{" "}
          <VaultLink documentId={note.fromId}>{note.from}</VaultLink>
        </>
      )}
    </span>
  );
}
