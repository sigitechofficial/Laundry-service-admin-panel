import { Link } from "react-router-dom";
import ActionLink from "../../../components/shared/ActionLink";
import { Badge } from "../../../design-system";
import useToaster from "../../../components/ui/Toaster";
import { useAccess } from "../../../utilities/useAccess";
import {
  useGetOrderRecurringSeriesQuery,
  useSetOrderRecurringTipMutation,
} from "../../../store/services/api";
import { formatBookingWindow, formatDate } from "../../../utilities/formatters";
import RecurringTipEditor from "./RecurringTipEditor";

/**
 * Recurring card extras on an order: the order that started the series
 * (highlighted, with when it was placed and its first pickup), the series tip
 * with Change / Remove, and every order of the series in order.
 */
export default function RecurringSeriesPanel({ orderId, currencySymbol }) {
  const { success, error: showError } = useToaster();
  const { canCreate } = useAccess("orderManagement");
  const { data, isLoading } = useGetOrderRecurringSeriesQuery(orderId, { skip: !orderId });
  const [setTip, { isLoading: savingTip }] = useSetOrderRecurringTipMutation();
  const series = data?.data?.series || null;

  if (isLoading) {
    return <p style={{ margin: 0, color: "var(--muted)", fontSize: 13 }}>Loading series…</p>;
  }
  if (!series) return null;

  const start = series.startedFrom;
  const thisIsStart = start && Number(start.id) === Number(orderId);

  const saveTip = async (amount) => {
    try {
      const res = await setTip({ orderId, amount }).unwrap();
      success(res?.message || "Tip updated");
      // Per order: updated, or skipped (closed / invoiced / paid / lowering after charge).
      return res?.message || true;
    } catch (err) {
      showError(err?.data?.message || err?.error || "Could not change the tip");
      return false;
    }
  };

  return (
    <div style={{ display: "grid", gap: 14 }}>
      {start ? (
        <div
          style={{
            padding: "12px 14px",
            borderRadius: "var(--r-md)",
            background: "var(--accent-tint)",
            borderLeft: "4px solid var(--accent)",
            display: "grid",
            gap: 4,
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: 0.4, color: "var(--accent)" }}>
            {thisIsStart ? "THIS ORDER STARTED THE SERIES" : "STARTED FROM"}
          </div>
          <div style={{ fontSize: 15, fontWeight: 700 }}>
            <ActionLink to={`/orders/recurring/${orderId}`} title="Open the recurring series">
              Order #{start.orderTrackId || start.id}
            </ActionLink>
          </div>
          <div style={{ fontSize: 13, color: "var(--ink-2)" }}>
            Placed {start.placedAt ? formatDate(start.placedAt, "DD MMM YYYY, HH:mm") : "—"}
            {" · "}First pickup{" "}
            {formatBookingWindow(start.collectionDate, start.collectionTimeFrom, start.collectionTimeTo)}
          </div>
        </div>
      ) : null}

      {series.services?.length ? (
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, fontSize: 13 }}>
          <span style={{ color: "var(--muted)" }}>Services each time:</span>
          {series.services.map((sv) => (
            <Badge key={sv.id} tone="brand">{sv.name}</Badge>
          ))}
        </div>
      ) : null}

      <RecurringTipEditor
        amount={series.tipAmount}
        symbol={currencySymbol}
        setBy={series.tipSetBy}
        thisOrder={series.thisOrder || null}
        disabled={!canCreate || series.plan?.status === "cancelled"}
        busy={savingTip}
        onSave={saveTip}
      />

      <div>
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 8, marginBottom: 6 }}>
          <span style={{ fontSize: 13, fontWeight: 700 }}>Orders in this series ({series.orderCount})</span>
          <Link to={`/orders/recurring/${orderId}`} style={{ fontSize: 13 }}>Open series page →</Link>
        </div>
        <ol style={{ margin: 0, padding: 0, listStyle: "none", display: "grid", gap: 4 }}>
          {series.orders.map((o, i) => (
            <li
              key={o.id}
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                gap: 8,
                padding: "6px 8px",
                borderRadius: 8,
                background: o.isCurrent ? "var(--canvas)" : "transparent",
                fontSize: 13,
              }}
            >
              <span style={{ color: "var(--muted)", minWidth: 18 }}>{i + 1}.</span>
              {o.isCurrent ? (
                <strong>#{o.orderTrackId || o.id}</strong>
              ) : (
                <Link to={`/orders/details/${o.id}`}>#{o.orderTrackId || o.id}</Link>
              )}
              <span style={{ color: "var(--ink-2)" }}>
                {formatBookingWindow(o.collectionDate, o.collectionTimeFrom, o.collectionTimeTo)}
              </span>
              {(o.services || []).length ? (
                <span style={{ color: "var(--muted)" }}>{o.services.map((sv) => sv.name).join(", ")}</span>
              ) : null}
              {o.bookingStatusName ? <Badge>{o.bookingStatusName}</Badge> : null}
              {o.isStart ? <Badge tone="brand">Start</Badge> : null}
              {o.isCurrent ? <Badge tone="success">This order</Badge> : null}
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
