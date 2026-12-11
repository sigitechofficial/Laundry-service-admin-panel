/**
 * Order money for the admin order page, from the backend's customer bill
 * (paymentSummary.bill, the same bill the customer and shop apps show).
 *
 * The bill includes the "Minimum order top-up": when the laundry comes to less than
 * the zone minimum, the customer still pays the minimum. On card orders that top-up
 * is not part of the shop's laundry share (the share is worked out on the laundry
 * only), so it stays with the platform. On cash orders the minimum is already inside
 * the laundry the share is worked out on.
 */

const round = (n) => Math.round((Number(n) || 0) * 100) / 100;

/** { afterDiscount, beforeDiscount, minimumTopUp, keptMinimum } or null (older backend). */
export function billTotals(paymentSummary) {
  const totals = paymentSummary?.bill?.totals;
  if (!totals || totals.afterDiscount == null) return null;
  return {
    afterDiscount: round(totals.afterDiscount),
    beforeDiscount: round(totals.beforeDiscount),
    minimumTopUp: round(totals.minimumTopUp),
    keptMinimum: round(totals.keptMinimum),
  };
}

/**
 * Who earns what + customer bill context.
 * @param {object} a
 * @param {object|null} a.totals billTotals(...)
 * @param {string} a.paymentType "card" | "cash"
 * @param {number} a.fallbackGross bill before discount when there is no bill
 * @param {number} a.discount
 * @param {number} a.totalRefunded every refund
 * @param {number|null} a.otherRefunded refunds taken off the bill (null = older backend)
 * @param {number} a.platformLaundryShare
 * @param {number} a.serviceFee
 */
export function orderMoneySplit(a) {
  const totals = a.totals || null;
  const isCash = String(a.paymentType || "card").toLowerCase() === "cash";
  const platformMinimumTopUp = totals && !isCash ? totals.minimumTopUp : 0;
  const customerGross = round(totals ? totals.beforeDiscount : a.fallbackGross);
  const discount = round(a.discount);
  const totalRefunded = round(a.totalRefunded);
  // Overpayment given back after items came off the bill: already not in the bill.
  const offBillRefunded =
    a.otherRefunded == null ? totalRefunded : round(a.otherRefunded);
  const repricedRefunded = round(Math.max(0, totalRefunded - offBillRefunded));
  return {
    platformMinimumTopUp,
    adminTotal: round(round(a.platformLaundryShare) + round(a.serviceFee) + platformMinimumTopUp),
    customerGross,
    discount,
    offBillRefunded,
    repricedRefunded,
    customerNet: round(Math.max(0, customerGross - discount - offBillRefunded)),
  };
}
