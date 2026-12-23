import { Button } from "../../../design-system";
import {
  useCancelAutomaticRefundMutation,
  useListBookingRefundsQuery,
  useRetryAutomaticRefundMutation,
} from "../../../store/services/api";
import useToaster from "../../../components/ui/Toaster";
import { useAccess } from "../../../utilities/useAccess";
import { formatDate } from "../../../utilities/formatters";
import { OdCard } from "./OrderDetailsChrome";

const STATUS = {
  pending: { label: "Retrying automatically", bg: "#FEF3C7", color: "#92400E" },
  running: { label: "Retrying now", bg: "#FEF3C7", color: "#92400E" },
  failed: { label: "Refund failed", bg: "#FEE2E2", color: "#991B1B" },
  cancelled: { label: "Stopped", bg: "#F3F4F6", color: "#374151" },
};

/**
 * Automatic card refunds (on-hold items returned uncleaned, invoice lowered after
 * payment) that Stripe refused. The backend retries them with backoff; here the admin
 * sees them, can retry now or stop retrying (e.g. refunded by hand).
 */
export default function AutomaticRefundsCard({ bookingId, onChanged }) {
  const { success, error: toastError } = useToaster();
  const { canCreate } = useAccess("orderManagement");
  const { data } = useListBookingRefundsQuery(bookingId, { skip: !bookingId });
  const [retry, { isLoading: retrying }] = useRetryAutomaticRefundMutation();
  const [cancel, { isLoading: stopping }] = useCancelAutomaticRefundMutation();

  const open = (data?.data?.retries || []).filter((r) => r.status !== "succeeded");
  if (!open.length) return null;

  const run = async (fn, row, okText) => {
    try {
      const res = await fn({ bookingId, retryId: row.id }).unwrap();
      const failedAgain = res?.data?.status && res.data.status !== "succeeded" && fn === retry;
      if (failedAgain) toastError(res?.message || "Refund failed again");
      else success(res?.message || okText);
      onChanged?.();
    } catch (e) {
      toastError(e?.data?.message || "Could not update the refund");
    }
  };

  return (
    <OdCard>
      <div style={{ padding: 16, display: "grid", gap: 12 }}>
        <p style={{ margin: 0, fontWeight: 700, color: "#991B1B" }}>Automatic refund not sent yet</p>
        {open.map((row) => {
          const st = STATUS[row.status] || STATUS.pending;
          return (
            <div
              key={row.id}
              style={{ display: "grid", gap: 6, padding: 12, borderRadius: 8, border: "1px solid #F3D9D9" }}
            >
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                <span
                  style={{
                    background: st.bg,
                    color: st.color,
                    borderRadius: 999,
                    padding: "2px 10px",
                    fontSize: 12,
                    fontWeight: 600,
                  }}
                >
                  {st.label}
                </span>
                <span style={{ fontSize: 14, color: "#111827", minWidth: 0 }}>
                  {row.reason || "Card refund"}
                </span>
              </div>
              <div style={{ fontSize: 13, color: "#4B5563" }}>
                Tried {row.attempts} of {row.maxAttempts} times
                {row.status === "pending" && row.nextAttemptAt
                  ? ` · next try ${formatDate(row.nextAttemptAt, "DD MMM · HH:mm")}`
                  : ""}
                {row.lastError ? ` · ${row.lastError}` : ""}
              </div>
              <div style={{ fontSize: 12, color: "#6B7280" }}>
                The amount is worked out again from Stripe on every try, so a refund is never sent twice.
              </div>
              {canCreate && row.status !== "cancelled" && row.status !== "running" ? (
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <Button size="sm" onClick={() => run(retry, row, "Refund sent")} disabled={retrying || stopping}>
                    {retrying ? "Retrying…" : "Retry now"}
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => run(cancel, row, "Automatic refund stopped")}
                    disabled={retrying || stopping}
                    title="Stop retrying, e.g. after refunding the customer by hand"
                  >
                    Stop retrying
                  </Button>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </OdCard>
  );
}
