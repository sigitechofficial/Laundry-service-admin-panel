import { useEffect, useMemo, useState } from "react";
import { Field, Input, Modal } from "../../design-system";
import useToaster from "../../components/ui/Toaster";
import { useUpdatePromotionMutation } from "../../store/services/api";
import TimeInput24, { dateWithTime } from "./TimeInput24";
import { labelWithCurrency } from "../../utilities/formatters";
import { liveEditChanges, liveEditErrors } from "./liveOfferRules.js";
import "./quickOffer.css";

/**
 * Change a live offer without pausing it: name, end date, limits and budget.
 * These never change what an order already booked gets (the API refuses anything else).
 *
 * offer: { id, name, endDate, endTime, globalUsageLimit, perCustomerLimit, budget, currencySymbol,
 *   sharedBudgetName, taken, takenBudgetMinor, startDay, summary, codes, startText }
 */
const blankToNull = (v) => (v === "" || v == null ? null : Number(v));

export default function LiveOfferEditModal({ offer, onClose }) {
  const toast = useToaster();
  const [f, setF] = useState(null);
  const [serverError, setServerError] = useState(null);
  const [updatePromotion, { isLoading }] = useUpdatePromotionMutation();

  useEffect(() => {
    if (offer) {
      setF({
        name: offer.name || "",
        endDate: offer.endDate || "",
        endTime: offer.endTime || "",
        globalUsageLimit: offer.globalUsageLimit ?? "",
        perCustomerLimit: offer.perCustomerLimit ?? "",
        budget: offer.budget ?? "",
      });
      setServerError(null);
    }
  }, [offer]);

  const errors = useMemo(() => (offer && f ? liveEditErrors(f, offer) : {}), [f, offer]);
  const changes = useMemo(() => (offer && f ? liveEditChanges(f, offer) : []), [f, offer]);
  if (!offer || !f) return null;
  const set = (k) => (e) => { setServerError(null); setF((p) => ({ ...p, [k]: e.target.value })); };
  const shared = Boolean(offer.sharedBudgetName);
  const hasErrors = Object.keys(errors).length > 0;

  const save = async () => {
    if (hasErrors || !changes.length) return;
    const payload = {
      id: offer.id,
      name: f.name.trim(),
      endDate: dateWithTime(f.endDate, f.endTime),
      globalUsageLimit: blankToNull(f.globalUsageLimit),
      perCustomerLimit: blankToNull(f.perCustomerLimit),
      ...(shared ? {} : { budget: blankToNull(f.budget) }),
    };
    try {
      await updatePromotion(payload).unwrap();
      toast.success(`"${payload.name}" updated. It stayed live.`);
      onClose();
    } catch (e) {
      setServerError(e?.data?.message || "Could not save");
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Edit live promotion"
      description="It stays live while you change these."
      primaryLabel={isLoading ? "Saving…" : changes.length ? `Save ${changes.length} change${changes.length === 1 ? "" : "s"}` : "No changes yet"}
      onPrimary={save}
      primaryDisabled={isLoading || hasErrors || !changes.length}
      secondaryLabel="Cancel"
      size="md"
      closeOnBackdrop={false}
    >
      <div className="qo">
        {offer.summary ? (
          <div className="qo-locked">
            <div className="qo-locked__t">Stays the same while live</div>
            <p className="qo-locked__s">{offer.summary}</p>
            <div className="qo-codes">
              {(offer.codes || []).map((c) => <span key={c} className="qo-code">{c}</span>)}
              {offer.startText ? <span className="qo-code is-note">Started {offer.startText}</span> : null}
            </div>
            <p className="qo-hint">To change the discount, who gets it or what it's on, pause it first.</p>
          </div>
        ) : null}

        <Field label="Promotion name" error={errors.name}>
          <Input value={f.name} onChange={set("name")} maxLength={200} />
        </Field>
        <div className="qo-row">
          <Field label="Ends (UK)" hint="Leave empty to run until you pause it" error={errors.endDate}>
            <Input type="date" value={f.endDate} min={offer.startDay || undefined} onChange={set("endDate")} />
          </Field>
          <Field label="End time" hint="24-hour. Empty = 23:59" error={errors.endTime}>
            <TimeInput24 value={f.endTime} onChange={(v) => { setServerError(null); setF((p) => ({ ...p, endTime: v })); }} aria-label="End time" disabled={!f.endDate} />
          </Field>
        </div>
        <div className="qo-row">
          <Field
            label="Total orders"
            hint={offer.taken ? `${offer.taken} already have it, so not lower than that` : "Stops after this many orders"}
            error={errors.globalUsageLimit}
          >
            <Input type="number" min={Math.max(1, offer.taken || 0)} step="1" value={f.globalUsageLimit} onChange={set("globalUsageLimit")} placeholder="No limit" />
          </Field>
          <Field label="Uses per customer" hint="Empty = no limit" error={errors.perCustomerLimit}>
            <Input type="number" min="1" step="1" value={f.perCustomerLimit} onChange={set("perCustomerLimit")} placeholder="No limit" />
          </Field>
          <Field
            label={labelWithCurrency("Budget", offer.currencySymbol)}
            hint={shared ? `Uses the campaign budget “${offer.sharedBudgetName}”`
              : offer.takenBudgetMinor ? `${offer.currencySymbol || ""}${(offer.takenBudgetMinor / 100).toFixed(2)} already given away or held`
              : "Stops new orders when this much has been given away"}
            error={errors.budget}
          >
            <Input type="number" min="1" step="1" value={shared ? "" : f.budget} onChange={set("budget")} placeholder={shared ? "Campaign" : "No limit"} disabled={shared} />
          </Field>
        </div>

        {changes.length ? (
          <div className="qo-changes" aria-live="polite">
            <div className="qo-changes__t">What will change</div>
            <ul>{changes.map((c) => <li key={c}>{c}</li>)}</ul>
          </div>
        ) : null}
        <p className="qo-note">Orders already booked keep the discount they were shown.</p>
        {serverError ? <p className="qo-error" role="alert">{serverError}</p> : null}
      </div>
    </Modal>
  );
}
