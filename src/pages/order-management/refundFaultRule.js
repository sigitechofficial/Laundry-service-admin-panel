/**
 * Whose fault a refund or an admin cancellation is. It decides who pays Stripe's fee, which
 * Stripe never gives back: normally the shop pays only out of what it earned on the order, so
 * after a full refund admin pays. When it was the shop's fault the shop pays all of it.
 * (API: body `faultBy`, services/payments/stripeFeeShopShare.js)
 */

const CANCELLED = 19;

const round = (n) => Math.round((Number(n) || 0) * 100) / 100;

/** Options of the question, with what each means in money. `feeText` is the formatted fee. */
export const faultOptions = (feeText) => [
  {
    value: "shop",
    label: "The shop's fault",
    hint: `For example: damaged item, shop did not do the order. The shop pays the ${feeText}.`,
  },
  {
    value: "platform",
    label: "Not the shop's fault",
    hint: `For example: our mistake or goodwill. The shop pays only from what it still earns on this order; admin pays the rest.`,
  },
];

/** Refund window: asked when the shop could have to pay a Stripe fee. */
export function faultForRefund(preview) {
  const fee = round(preview?.stripeFee);
  return { required: Boolean(preview?.eligible) && fee > 0, fee };
}

/** Status picker: asked when a paid card order is being cancelled. */
export function faultForStatus(orderData, nextStatusId) {
  const fee = round(orderData?.stripeFees?.shopDue);
  const cancelling = Number(nextStatusId) === CANCELLED && Number(orderData?.bookingStatusId) !== CANCELLED;
  return { required: cancelling && fee > 0, fee };
}

const CUSTOMER_FEE_CHARGES = new Set(["no_show_fee", "reschedule_fee", "storage_fee", "cancellation_fee"]);

/** Customer fees (charged to the card on their own) that this refund gives back. */
export function refundedCustomerFees(preview) {
  const rows = Array.isArray(preview?.allocations) ? preview.allocations : [];
  return round(rows.filter((a) => CUSTOMER_FEE_CHARGES.has(a?.chargeType)).reduce((t, a) => t + (Number(a.allocate) || 0), 0));
}
