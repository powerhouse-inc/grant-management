import { useState } from "react";
import type { FormEvent } from "react";
import {
  useDispatch,
  usePHToast,
  useRenownAuth,
} from "@powerhousedao/reactor-browser";
import { GrantEvidence } from "document-models/grant-evidence";
import { ShieldAlert } from "lucide-react";
import type { EvidenceDocument } from "../lib/companies.js";
import { dayPart, isDayString, toMidnightUtc } from "../lib/dates.js";
import { formatDispatchErrors } from "../lib/errors.js";
import { Button, Callout, Dialog } from "../ui/components.js";
import { strings } from "../ui/strings.js";

type EditEvidenceDialogProps = {
  evidenceDoc: EvidenceDocument;
  onClose: () => void;
};

/** Edits title, issuer, signed-by, issue date and expiry date on one evidence document. */
export function EditEvidenceDialog({
  evidenceDoc,
  onClose,
}: EditEvidenceDialogProps) {
  const [liveDoc, dispatch] = useDispatch(evidenceDoc);
  const auth = useRenownAuth();
  const toast = usePHToast();
  const signedIn = Boolean(auth.address);

  const state = (liveDoc ?? evidenceDoc).state.global;
  const [title, setTitle] = useState(state.title ?? "");
  const [issuer, setIssuer] = useState(state.issuer ?? "");
  const [signedBy, setSignedBy] = useState(state.signedBy ?? "");
  const [issuedDay, setIssuedDay] = useState(dayPart(state.issuedOn));
  const [expiryDay, setExpiryDay] = useState(dayPart(state.validUntil));
  const [error, setError] = useState<string>();

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(undefined);

    if (issuedDay && !isDayString(issuedDay)) {
      setError(strings.company.dateOrderError);
      return;
    }
    if (expiryDay && !isDayString(expiryDay)) {
      setError(strings.company.dateOrderError);
      return;
    }
    if (issuedDay && expiryDay && expiryDay < issuedDay) {
      setError(strings.company.dateOrderError);
      return;
    }

    dispatch(
      GrantEvidence.actions.setDetails({
        title: title.trim() || null,
        issuer: issuer.trim() || null,
        signedBy: signedBy.trim() || null,
        issuedOn: issuedDay ? toMidnightUtc(issuedDay) : null,
        validUntil: expiryDay ? toMidnightUtc(expiryDay) : null,
      }),
      (errors) => {
        const message = formatDispatchErrors(errors, { signedIn });
        setError(message);
        toast?.(message, { type: "error" });
      },
      (_nextDoc, { rejected }) => {
        if (rejected.length === 0) {
          toast?.(strings.settings.savedToast, { type: "success" });
          onClose();
        }
      },
    );
  }

  return (
    <Dialog title={strings.company.editEvidenceTitle} close={onClose}>
      <form className="gm-stack" onSubmit={handleSubmit}>
        {error && (
          <Callout
            tone="red"
            role="alert"
            icon={<ShieldAlert size={18} aria-hidden />}
          >
            {error}
          </Callout>
        )}

        <label>
          {strings.company.fileTitleLabel}
          <input
            type="text"
            value={title}
            placeholder={strings.company.fileTitlePlaceholder}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>

        <div className="gm-grid-two">
          <label>
            {strings.company.issuerLabel}
            <input
              type="text"
              value={issuer}
              placeholder={strings.company.issuerPlaceholder}
              onChange={(e) => setIssuer(e.target.value)}
            />
          </label>

          <label>
            {strings.company.signedByLabel}
            <input
              type="text"
              value={signedBy}
              placeholder={strings.company.signedByPlaceholder}
              onChange={(e) => setSignedBy(e.target.value)}
            />
          </label>
        </div>

        <div className="gm-grid-two">
          <label>
            {strings.company.issueDateLabel}
            <input
              type="date"
              value={issuedDay}
              onChange={(e) => setIssuedDay(e.target.value)}
            />
          </label>

          <label>
            {strings.company.expiryDateLabel}
            <input
              type="date"
              value={expiryDay}
              onChange={(e) => setExpiryDay(e.target.value)}
            />
          </label>
        </div>

        <div className="gm-actions">
          <Button onClick={onClose}>{strings.common.cancel}</Button>
          <Button type="submit" kind="primary">
            {strings.common.save}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
