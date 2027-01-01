import { useState } from "react";
import { Button } from "../../../design-system";
import { useAccess } from "../../../utilities/useAccess";
import { DATE_TIME_FORMAT, formatDate } from "../../../utilities/formatters";
import {
  CollectedWhere,
  FeeHistoryModal,
  FeeShares,
  FeeStatusBadges,
  SmallLink,
  WaiveFeeModal,
} from "../../customer-management/unpaid-fees/unpaidFeesShared";
import {
  UNPAID_FEES_PATH,
  feeTypeLabel,
  orderLabel,
  orderPath,
  shopSettlementPath,
  useFeeMoney,
} from "../../customer-management/unpaid-fees/unpaidFees";
import { OdCard } from "./OrderDetailsChrome";

const MUTED = { color: "var(--muted)", fontSize: 13 };

function FeeRow({ fee, children, onHistory, onWaive }) {
  const money = useFeeMoney();
  // Waive is a POST under customerManagement, not orderManagement.
  const { canCreate: canWaive } = useAccess("customerManagement", { allZones: true });
  return (
    <li style={{ borderTop: "1px solid #eef0f4", padding: "10px 0", display: "grid", gap: 4 }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
          <strong style={{ fontSize: 14 }}>
            {feeTypeLabel(fee)} {money(fee.amount, fee.currency)}
          </strong>
          <FeeStatusBadges fee={fee} />
        </div>
        <div style={{ display: "inline-flex", gap: 6 }}>
          <Button size="sm" variant="secondary" onClick={() => onHistory(fee)}>History</Button>
          {canWaive && fee.status === "open" ? (
            <Button size="sm" variant="ghost" onClick={() => onWaive(fee)}>Waive</Button>
          ) : null}
        </div>
      </div>
      {children}
      <FeeShares fee={fee} />
      {fee.status === "collected" && !fee.chargedAtTheTime ? (
        <span style={MUTED}>
          <CollectedWhere fee={fee} withDate={false} />
          {fee.collectedAt ? ` · ${formatDate(fee.collectedAt, DATE_TIME_FORMAT)}` : ""}
        </span>
      ) : null}
      {fee.status === "waived" ? (
        <span style={MUTED}>
          Waived{fee.waivedAt ? ` ${formatDate(fee.waivedAt, DATE_TIME_FORMAT)}` : ""}
          {fee.waiveReason ? ` — ${fee.waiveReason}` : ""}
        </span>
      ) : null}
      {fee.moneyFlow ? <span style={{ fontSize: 13 }}>{fee.moneyFlow}</span> : null}
    </li>
  );
}

function shopLink(fee) {
  if (!fee.sourceShopName) return "no shop (the platform keeps it)";
  return <SmallLink to={shopSettlementPath(fee.sourceShopId)}>{fee.sourceShopName}</SmallLink>;
}

/** "This bill includes £8.00 of fees that belong to Shop A; Shop B collected it in cash and owes it to admin." */
function BillFeeSentence({ fee, thisShopName }) {
  const money = useFeeMoney();
  const from = orderLabel(fee.sourceOrderTrackId, fee.sourceBookingId);
  let tail = "";
  if (fee.status === "collected" && fee.collectedVia === "cash") {
    const who = fee.collectedShopName || thisShopName || "The shop on this order";
    tail = `${who} collected it in cash and owes it to admin; admin pays it on to the shop it belongs to.`;
  } else if (fee.status === "collected") {
    tail = "It was paid by card, so admin received it and pays it on to the shop it belongs to.";
  } else if (fee.status === "open") {
    tail = "Not collected yet.";
  }
  return (
    <span style={{ fontSize: 13 }}>
      This bill includes {money(fee.amount, fee.currency)} from order{" "}
      <SmallLink to={orderPath(fee.sourceBookingId)}>{from || "—"}</SmallLink> that belongs to {shopLink(fee)}.
      {tail ? ` ${tail}` : ""}
    </span>
  );
}

/**
 * Order detail: (a) fees from this order (charged to the card at the time, or not paid), and
 * (b) earlier unpaid fees that were added to / collected with this order's bill.
 */
export default function OrderUnpaidFeesCard({ outstandingFees, formatTotal, thisShopName, onChanged }) {
  const [historyFee, setHistoryFee] = useState(null);
  const [waiveFee, setWaiveFee] = useState(null);
  const fromThisOrder = Array.isArray(outstandingFees?.fromThisOrder) ? outstandingFees.fromThisOrder : [];
  // A fee charged to the card when it happened is this order's own, not an earlier one on its bill.
  const onThisBill = (Array.isArray(outstandingFees?.onThisBill) ? outstandingFees.onThisBill : []).filter(
    (fee) => !fee?.chargedAtTheTime
  );
  const onThisBillTotal = onThisBill.reduce((t, fee) => t + (Number(fee?.amount) || 0), 0);
  if (!fromThisOrder.length && !onThisBill.length) return null;
  const totals = outstandingFees?.totals || {};

  return (
    <OdCard>
      <div style={{ padding: 16, display: "grid", gap: 12 }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "space-between", alignItems: "baseline" }}>
          <p style={{ margin: 0, fontWeight: 700, color: "#0F172A" }}>Customer fees</p>
          <SmallLink to={UNPAID_FEES_PATH}>Open Customer Fees</SmallLink>
        </div>

        {fromThisOrder.length ? (
          <section>
            <p style={{ margin: 0, fontWeight: 600, fontSize: 14 }}>Fees from this order</p>
            <p style={{ margin: "2px 0 0", ...MUTED }}>
              {fromThisOrder.some((f) => !f.chargedAtTheTime)
                ? "Fees not paid when they happened are added to the customer's next bill. "
                : ""}
              {fromThisOrder.some((f) => f.chargedAtTheTime)
                ? "Fees charged to the card at the time are credited to this order's shop."
                : ""}
              {Number(totals.fromThisOrderOpen) > 0 ? ` Still unpaid: ${formatTotal(totals.fromThisOrderOpen)}.` : ""}
              {Number(totals.fromThisOrderCollected) > 0 ? ` Collected: ${formatTotal(totals.fromThisOrderCollected)}.` : ""}
              {Number(totals.shopShareGivenBack) > 0
                ? ` Given back to the customer and taken from the shop: ${formatTotal(totals.shopShareGivenBack)}.`
                : ""}
            </p>
            <ul style={{ listStyle: "none", margin: "6px 0 0", padding: 0 }}>
              {fromThisOrder.map((fee) => (
                <FeeRow key={fee.id} fee={fee} onHistory={setHistoryFee} onWaive={setWaiveFee}>
                  {fee.reason ? <span style={MUTED}>{fee.reason}</span> : null}
                </FeeRow>
              ))}
            </ul>
          </section>
        ) : null}

        {onThisBill.length ? (
          <section>
            <p style={{ margin: 0, fontWeight: 600, fontSize: 14 }}>Earlier fees on this bill</p>
            <p style={{ margin: "2px 0 0", ...MUTED }}>
              {formatTotal(onThisBillTotal)} of this bill is the customer&apos;s unpaid fees from earlier
              orders (the line &quot;Unpaid fees from earlier orders&quot;). That money belongs to the shops of
              those orders, not to this order&apos;s shop.
              {Number(totals.cashCollectedForAdmin) > 0
                ? ` ${formatTotal(totals.cashCollectedForAdmin)} was collected in cash with this order and is owed to admin.`
                : ""}
            </p>
            <ul style={{ listStyle: "none", margin: "6px 0 0", padding: 0 }}>
              {onThisBill.map((fee) => (
                <FeeRow key={fee.id} fee={fee} onHistory={setHistoryFee} onWaive={setWaiveFee}>
                  <BillFeeSentence fee={fee} thisShopName={thisShopName} />
                </FeeRow>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
      <FeeHistoryModal fee={historyFee} onClose={() => setHistoryFee(null)} />
      <WaiveFeeModal fee={waiveFee} onClose={() => setWaiveFee(null)} onDone={onChanged} />
    </OdCard>
  );
}
