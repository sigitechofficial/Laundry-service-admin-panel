import { formatDate, formatMoney } from "../../../utilities/formatters";
import styles from "./orderDetails.module.css";

/** A minus before the symbol: "−£1.01". */
const signed = (value, symbol) =>
  value < -0.004 ? `−${formatMoney(-value, symbol)}` : formatMoney(Math.max(0, value), symbol);

const NOTE = { margin: "4px 0 0", fontSize: 12, color: "#64748B" };

/** Who paid the fees, in one sentence under the lines. */
function payerNote({ total, shopPaid, platformPaid, shopDue, shopFault, pending, finished, refunded }) {
  if (total <= 0) return "";
  if (pending) return "The shop's wallet is being updated with this. It takes a few seconds.";
  if (shopFault && shopPaid > 0) return "The shop pays it: admin marked the refund as the shop's fault.";
  if (shopPaid > 0 && platformPaid <= 0) return "Taken from the shop's wallet as its own entry.";
  if (shopPaid > 0) return "The shop pays its part, never more than it earned on the order; admin pays the rest.";
  if (shopDue > 0 && !finished) return "The shop pays it when it earns on this order.";
  if (shopDue > 0) {
    return `The shop earned nothing on this order${refunded ? " (refunded)" : ""}, so admin pays it.`;
  }
  return "Admin pays it: the payment is older than the rule that the shop pays, or the rule was off.";
}

/**
 * What Stripe kept on this order's card payments (orderData.stripeFees), payment by payment,
 * and who paid it. Nothing is shown for a cash order.
 */
export default function OrderStripeFees({ stripeFees, shopTotal, adminTotal, finished, symbol }) {
  const rows = Array.isArray(stripeFees?.rows) ? stripeFees.rows : [];
  if (!rows.length) return null;
  const total = Number(stripeFees.total) || 0;
  // shopPending: decided, but not in the shop's wallet yet. The split shows it as paid by the shop.
  const pending = Number(stripeFees.shopPending) || 0;
  const shopPaid = Math.round(((Number(stripeFees.shopPaid) || 0) + pending) * 100) / 100;
  const platformPaid = Math.max(0, Math.round((total - shopPaid) * 100) / 100);
  // The order changed shop: each one pays the fees of the payments it got money from.
  const shops = Array.isArray(stripeFees.shops) ? stripeFees.shops : [];
  const refunded = rows.some((row) => row.isRefund);

  return (
    <div className={styles.earningsBlock}>
      <p className={styles.earningsBlockTitle}>Card processing fees (Stripe)</p>
      {rows.map((row) => (
        <div key={row.id} className={styles.earningsRow}>
          <span>
            {row.label} {formatMoney(Math.abs(Number(row.amount) || 0), symbol)} ·{" "}
            {formatDate(row.at, "DD MMM · HH:mm")}
          </span>
          <strong>
            {Number(row.fee) > 0
              ? `−${formatMoney(row.fee, symbol)}`
              : row.isRefund
                ? "No Stripe fee"
                : formatMoney(0, symbol)}
          </strong>
        </div>
      ))}
      <div className={`${styles.earningsRow} ${styles.earningsRowStrong}`}>
        <span>Total fees</span>
        <strong>−{formatMoney(total, symbol)}</strong>
      </div>
      {finished ? (
        <>
          {shops.length > 1 ? (
            shops.map((shop, i) => (
              <div key={`${shop.name}-${i}`} className={styles.earningsRow}>
                <span>Paid by {shop.name || "the other shop"}</span>
                <strong>{formatMoney(shop.paid, symbol)}</strong>
              </div>
            ))
          ) : (
            <div className={styles.earningsRow}>
              <span>Paid by the shop</span>
              <strong>{formatMoney(shopPaid, symbol)}</strong>
            </div>
          )}
          <div className={styles.earningsRow}>
            <span>Paid by admin</span>
            <strong>{formatMoney(platformPaid, symbol)}</strong>
          </div>
          <div className={`${styles.earningsRow} ${styles.earningsRowStrong}`}>
            <span>{shops.length > 1 ? "Both shops keep" : "Shop keeps"}</span>
            <strong>{signed((Number(shopTotal) || 0) - shopPaid, symbol)}</strong>
          </div>
          <div className={`${styles.earningsRow} ${styles.earningsRowStrong}`}>
            <span>Admin keeps</span>
            <strong>{signed((Number(adminTotal) || 0) - platformPaid, symbol)}</strong>
          </div>
        </>
      ) : null}
      <p style={NOTE}>
        {payerNote({ total, shopPaid, platformPaid, shopDue: Number(stripeFees.shopDue) || 0, shopFault: Boolean(stripeFees.shopFault), pending: finished && Math.abs(pending) > 0.004, finished, refunded })}
        {refunded ? " Stripe does not give its fee back on a refund." : ""}
      </p>
    </div>
  );
}
