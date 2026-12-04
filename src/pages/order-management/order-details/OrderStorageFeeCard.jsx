import { Badge } from "../../../design-system";
import { DATE_TIME_FORMAT, formatDate } from "../../../utilities/formatters";
import { OdCard, OdMetaRow } from "./OrderDetailsChrome";

const STATE = {
  free_period: { label: "Free period", tone: "neutral" },
  on_bill: { label: "On this bill", tone: "warning" },
  charge_card_when_released: { label: "Card charged on release", tone: "brand" },
  paid: { label: "Paid", tone: "success" },
  unpaid_moved: { label: "Moved to next order", tone: "danger" },
  waived: { label: "Waived", tone: "neutral" },
};

const plural = (n, word) => `${n} ${word}${Number(n) === 1 ? "" : "s"}`;

/**
 * Storage fee after a missed delivery (paymentSummary.storageFee): free days, then a daily
 * fee up to a cap. The fee goes to the shop holding the items.
 */
export default function OrderStorageFeeCard({ storageFee, formatTotal }) {
  if (!storageFee || !storageFee.state) return null;
  const f = storageFee;
  const meta = STATE[f.state] || { label: f.state, tone: "neutral" };
  const money = (n) => formatTotal(n);

  const howPaid = {
    free_period: f.feeStartsAt
      ? `No fee yet. The daily fee starts ${formatDate(f.feeStartsAt, DATE_TIME_FORMAT)} if the items are still not collected.`
      : "No fee yet — the items are still in the free storage period.",
    on_bill: `${money(f.onThisBill)} is on this order's bill as a storage fee.`,
    charge_card_when_released: `${money(f.totalSoFar)} so far. It will be charged to the customer's card when the items are released.`,
    paid: `${money(f.paidWithThisOrder ?? f.totalSoFar)} was paid with this order.`,
    unpaid_moved: `${money(f.movedToNextOrder ?? f.totalSoFar)} was not paid, so it is now an unpaid fee added to the customer's next order.`,
    waived: `${money(f.waived ?? f.totalSoFar)} was waived.`,
  }[f.state];

  return (
    <OdCard>
      <div style={{ padding: 16, display: "grid", gap: 8 }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", justifyContent: "space-between" }}>
          <p style={{ margin: 0, fontWeight: 700, color: "#0F172A" }}>Storage fee</p>
          <span style={{ display: "inline-flex", gap: 6 }}>
            <Badge tone={meta.tone}>{meta.label}</Badge>
            {f.accruing ? <Badge tone="warning">Still adding up</Badge> : null}
            {f.capped ? <Badge tone="neutral">Cap reached</Badge> : null}
          </span>
        </div>
        {howPaid ? <p style={{ margin: 0, fontSize: 14 }}>{howPaid}</p> : null}
        <div style={{ display: "grid", gap: 4 }}>
          <OdMetaRow
            label="Stored since"
            value={f.storedSince ? formatDate(f.storedSince, DATE_TIME_FORMAT) : "—"}
          />
          <OdMetaRow
            label="Days stored"
            value={
              f.daysStored != null
                ? `${plural(f.daysStored, "day")}${f.chargeableDays != null ? ` (${plural(f.chargeableDays, "chargeable day")})` : ""}`
                : "—"
            }
          />
          <OdMetaRow label="Free days" value={f.freeDays != null ? plural(f.freeDays, "day") : "—"} />
          <OdMetaRow label="Daily fee" value={f.dailyFee != null ? money(f.dailyFee) : "—"} />
          <OdMetaRow
            label="Cap"
            value={Number(f.maxFee) > 0 ? money(f.maxFee) : "No cap"}
          />
          <OdMetaRow label="Fee so far" value={money(f.totalSoFar ?? 0)} />
        </div>
        {f.policyText ? (
          <p style={{ margin: 0, fontSize: 12, color: "var(--muted)" }}>{f.policyText}</p>
        ) : null}
        <p style={{ margin: 0, fontSize: 12, color: "var(--muted)" }}>
          The storage fee goes to the shop holding the items.
        </p>
      </div>
    </OdCard>
  );
}
