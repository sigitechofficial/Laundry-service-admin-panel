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
 * What shop and admin still have after refunds taken off the bill, and on a cancelled order.
 * takenFrom = refundSummary.takenFrom ({ shop, platform }); null on an older backend.
 */
export function afterRefunds({ shopTotal, adminTotal, takenFrom, fullyRefunded, cancelled }) {
  const shop = round(shopTotal);
  const admin = round(adminTotal);
  if (cancelled) return { shopRefunded: 0, adminRefunded: 0, shopKeeps: 0, adminKeeps: 0 };
  const shopRefunded = fullyRefunded ? shop : Math.min(shop, round(takenFrom?.shop));
  const adminRefunded = fullyRefunded ? admin : Math.min(Math.max(0, admin), round(takenFrom?.platform));
  return {
    shopRefunded,
    adminRefunded,
    shopKeeps: round(shop - shopRefunded),
    adminKeeps: round(admin - adminRefunded),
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
 * @param {number|null} [a.revenueRampStep] 1–3 on new-shop ramp orders: there the share
 *   is worked out on the laundry after discount, so the discount is already in it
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
  const rampOrder = [1, 2, 3].includes(Number(a.revenueRampStep));
  // The customer never paid the discount, so it comes off the platform's side. The shop's
  // part of a promotion (Runtime checks → Promotions) is already moved into
  // platformLaundryShare, so the whole discount comes off here.
  const discountOffPlatform = rampOrder ? 0 : discount;
  return {
    platformMinimumTopUp,
    discountOffPlatform,
    adminTotal: round(
      round(a.platformLaundryShare) + round(a.serviceFee) + platformMinimumTopUp - discountOffPlatform
    ),
    customerGross,
    discount,
    offBillRefunded,
    repricedRefunded,
    customerNet: round(Math.max(0, customerGross - discount - offBillRefunded)),
  };
}
