import { formatDate, formatMoney } from "../../../utilities/formatters";
import styles from "./orderDetails.module.css";

/**
 * What Stripe kept on this order's card payments (orderData.stripeFees), payment by payment.
 * Admin pays it; a refund does not give it back. Nothing is shown for a cash order.
 */
export default function OrderStripeFees({ stripeFees, adminTotal, projected, symbol }) {
  const rows = Array.isArray(stripeFees?.rows) ? stripeFees.rows : [];
  if (!rows.length) return null;
  const total = Number(stripeFees.total) || 0;
  const refunded = rows.some((row) => row.isRefund);

  return (
    <div className={styles.earningsBlock}>
      <p className={styles.earningsBlockTitle}>Stripe fees (paid by admin)</p>
      {rows.map((row) => (
        <div key={row.id} className={styles.earningsRow}>
          <span>
            {row.label} {formatMoney(Math.abs(Number(row.amount) || 0), symbol)} ·{" "}
            {formatDate(row.at, "DD MMM · HH:mm")}
          </span>
          <strong>
            {Number(row.fee) > 0 ? `−${formatMoney(row.fee, symbol)}` : formatMoney(0, symbol)}
          </strong>
        </div>
      ))}
      <div className={`${styles.earningsRow} ${styles.earningsRowStrong}`}>
        <span>Total Stripe fees</span>
        <strong>−{formatMoney(total, symbol)}</strong>
      </div>
      {projected ? null : (
        <div className={`${styles.earningsRow} ${styles.earningsRowStrong}`}>
          <span>Admin keeps after Stripe fees</span>
          <strong>{formatMoney((Number(adminTotal) || 0) - total, symbol)}</strong>
        </div>
      )}
      <p style={{ margin: "4px 0 0", fontSize: 12, color: "#64748B" }}>
        Read from Stripe. The shop&apos;s share is not reduced by it.
        {refunded ? " Stripe does not give its fee back on a refund." : ""}
      </p>
    </div>
  );
}
