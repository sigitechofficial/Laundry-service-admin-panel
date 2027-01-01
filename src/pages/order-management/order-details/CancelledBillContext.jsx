import { formatMoney } from "../../../utilities/formatters";
import styles from "./orderDetails.module.css";

/** A cancelled order's money (paymentSummary.bill.cancelled): paid, given back, and what is left. */
export default function CancelledBillContext({ money, symbol }) {
  const n = (v) => Number(v) || 0;
  const rows = [
    ["Paid at booking", n(money.paidAtBooking), ""],
    ["Paid on its own", n(money.paidOnItsOwn), ""],
    ["Refunded to card", n(money.refundedToCard), "−"],
    ["Back in customer credit", n(money.creditReturned), "−"],
  ].filter(([, amount]) => amount > 0);
  return (
    <>
      {rows.map(([label, amount, sign]) => (
        <div key={label} className={styles.earningsRow}>
          <span>{label}</span>
          <strong>
            {sign}
            {formatMoney(amount, symbol)}
          </strong>
        </div>
      ))}
      <div className={`${styles.earningsRow} ${styles.earningsRowStrong}`}>
        <span>Customer paid in the end (fees)</span>
        <strong>{formatMoney(n(money.fees), symbol)}</strong>
      </div>
    </>
  );
}
