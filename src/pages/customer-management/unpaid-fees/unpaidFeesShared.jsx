import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Badge, Field, Modal, Textarea } from "../../../design-system";
import useToaster from "../../../components/ui/Toaster";
import { getApiErrorMessage } from "../../../store/services/apiErrors";
import {
  useGetOutstandingFeeEventsQuery,
  useWaiveOutstandingFeeMutation,
} from "../../../store/services/api";
import { DATE_TIME_FORMAT, formatDate } from "../../../utilities/formatters";
import {
  EVENT_LABELS,
  EVENT_TONES,
  feeStatusMeta,
  feeTypeLabel,
  orderLabel,
  orderPath,
  shopSettlementPath,
  useFeeMoney,
} from "./unpaidFees";

/** Shared UI for customer unpaid fees (helpers and constants live in ./unpaidFees). */

export function FeeStatusBadge({ status }) {
  const meta = feeStatusMeta(status);
  return <Badge tone={meta.tone}>{meta.label}</Badge>;
}

export function SmallLink({ to, children }) {
  if (!to) return <span>{children}</span>;
  return (
    <Link to={to} style={{ color: "#2c3ba0", fontWeight: 600 }} onClick={(e) => e.stopPropagation()}>
      {children}
    </Link>
  );
}

/** "Card" / "Cash by Shop B (order #567)" — where an unpaid fee was finally collected. */
export function CollectedWhere({ fee, withDate = true }) {
  if (fee?.status !== "collected") return <span style={{ color: "var(--ink-2)" }}>—</span>;
  const via = fee.collectedVia === "cash" ? "In cash" : fee.collectedVia === "card" ? "By card" : "Collected";
  const order = orderLabel(fee.collectedOrderTrackId, fee.collectedBookingId);
  return (
    <span>
      {via}
      {fee.collectedVia === "cash" && fee.collectedShopName ? (
        <>
          {" by "}
          <SmallLink to={shopSettlementPath(fee.collectedShopId)}>{fee.collectedShopName}</SmallLink>
        </>
      ) : null}
      {order ? (
        <>
          {" with order "}
          <SmallLink to={orderPath(fee.collectedBookingId)}>{order}</SmallLink>
        </>
      ) : null}
      {withDate && fee.collectedAt ? (
        <span style={{ display: "block", fontSize: 12, color: "var(--ink-2)" }}>
          {formatDate(fee.collectedAt, DATE_TIME_FORMAT)}
        </span>
      ) : null}
    </span>
  );
}

function actorLabel(ev) {
  const type = String(ev?.actorType || "").toLowerCase();
  if (!type || type === "system") return "System";
  const names = { admin: "Admin", customer: "Customer", agent: "Shop", shop: "Shop", driver: "Driver" };
  const base = names[type] || type.charAt(0).toUpperCase() + type.slice(1);
  return ev?.actorId != null ? `${base} #${ev.actorId}` : base;
}

/** Timeline of everything that happened to one unpaid fee. */
export function FeeHistoryModal({ fee, onClose }) {
  const money = useFeeMoney();
  const { data, isFetching, isError } = useGetOutstandingFeeEventsQuery(fee?.id, { skip: !fee?.id });
  const events = Array.isArray(data?.data) ? data.data : [];
  return (
    <Modal
      open={Boolean(fee)}
      onClose={onClose}
      title="Unpaid fee history"
      description={
        fee
          ? `${feeTypeLabel(fee)} of ${money(fee.amount, fee.currency)} from order ${orderLabel(
              fee.sourceOrderTrackId,
              fee.sourceBookingId
            )}`
          : undefined
      }
      size="md"
    >
      {fee?.moneyFlow ? (
        <p style={{ margin: "0 0 12px", fontSize: 13, color: "var(--ink-2)" }}>{fee.moneyFlow}</p>
      ) : null}
      {isError ? (
        <p style={{ margin: 0, color: "#b42318" }}>Could not load the history.</p>
      ) : isFetching && !events.length ? (
        <p style={{ margin: 0 }}>Loading…</p>
      ) : !events.length ? (
        <p style={{ margin: 0, color: "var(--ink-2)" }}>No history recorded yet.</p>
      ) : (
        <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 10 }}>
          {events.map((ev) => (
            <li
              key={ev.id}
              style={{ borderLeft: "3px solid #e6e9f0", paddingLeft: 12, display: "grid", gap: 2 }}
            >
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                <Badge tone={EVENT_TONES[ev.action] || "neutral"}>{EVENT_LABELS[ev.action] || ev.action}</Badge>
                {ev.amount != null ? (
                  <strong style={{ fontSize: 13 }}>{money(ev.amount, fee?.currency)}</strong>
                ) : null}
                {ev.bookingId ? (
                  <span style={{ fontSize: 13 }}>
                    order <SmallLink to={orderPath(ev.bookingId)}>#{ev.bookingId}</SmallLink>
                  </span>
                ) : null}
              </div>
              <span style={{ fontSize: 12, color: "var(--ink-2)" }}>
                {formatDate(ev.createdAt, DATE_TIME_FORMAT)} · {actorLabel(ev)}
              </span>
              {ev.note ? <span style={{ fontSize: 13 }}>{ev.note}</span> : null}
            </li>
          ))}
        </ol>
      )}
    </Modal>
  );
}

/** Waive an open unpaid fee — a reason is required and saved in the history. */
export function WaiveFeeModal({ fee, onClose, onDone }) {
  const money = useFeeMoney();
  const { success, error: showError } = useToaster();
  const [reason, setReason] = useState("");
  const [waive, { isLoading }] = useWaiveOutstandingFeeMutation();

  useEffect(() => {
    if (fee) setReason("");
  }, [fee]);

  const submit = async () => {
    if (!fee || !reason.trim()) return;
    try {
      await waive({ feeId: fee.id, reason: reason.trim() }).unwrap();
      success("Fee waived");
      onDone?.();
      onClose();
    } catch (err) {
      showError(getApiErrorMessage(err, "Could not waive the fee"));
    }
  };

  return (
    <Modal
      open={Boolean(fee)}
      onClose={onClose}
      title="Waive unpaid fee"
      size="md"
      primaryLabel={isLoading ? "Waiving…" : "Waive fee"}
      onPrimary={submit}
      primaryDisabled={isLoading || !reason.trim()}
      danger
      closeOnBackdrop={false}
    >
      {fee ? (
        <div style={{ display: "grid", gap: 12, gridTemplateColumns: "minmax(0, 1fr)" }}>
          <p style={{ margin: 0, fontSize: 14, color: "var(--ink-2)" }}>
            The customer will no longer be asked to pay this {feeTypeLabel(fee).toLowerCase()} of{" "}
            <strong>{money(fee.amount, fee.currency)}</strong> from order{" "}
            <strong>{orderLabel(fee.sourceOrderTrackId, fee.sourceBookingId)}</strong>
            {fee.sourceShopName ? ` (${fee.sourceShopName})` : ""}. This cannot be undone.
          </p>
          <Field label="Reason (required, saved in the history)" htmlFor="waive-fee-reason">
            <Textarea
              id="waive-fee-reason"
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Customer complaint accepted, goodwill"
            />
          </Field>
        </div>
      ) : null}
    </Modal>
  );
}

/** Status badge plus "Card at the time" when the fee was charged to the card when it happened. */
export function FeeStatusBadges({ fee }) {
  return (
    <span style={{ display: "inline-flex", flexWrap: "wrap", gap: 4 }}>
      <FeeStatusBadge status={fee?.status} />
      {fee?.chargedAtTheTime ? <Badge tone="brand">Card at the time</Badge> : null}
    </span>
  );
}

/** "Shop £6.00 · Platform £2.00" — only when the platform takes a share. */
export function FeeShares({ fee }) {
  const money = useFeeMoney();
  if (!(Number(fee?.platformShareAmount) > 0)) return null;
  return (
    <span style={{ display: "block", fontSize: 12, color: "var(--ink-2)", fontWeight: 400 }}>
      Shop {money(fee.shopShareAmount, fee.currency)} · Platform {money(fee.platformShareAmount, fee.currency)}
    </span>
  );
}
