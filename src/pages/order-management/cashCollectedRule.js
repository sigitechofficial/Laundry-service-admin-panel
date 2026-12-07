import { resolveDisplayCurrency } from "../../utilities/formatters";

/**
 * Admin marks a cash order Delivered / Completed while cash is still due on its bill.
 *
 * The API (PATCH admin/editOrder, services/Admin/adminOrderStatusChange.js) refuses that
 * with a 400 unless the body carries `cashCollected: true`; it then records the cash like
 * the shop's "Record cash". Here the admin has to tick a confirmation first.
 */

/** Delivered (16) and Completed (17), the ids the API checks. */
export const DELIVERED_STATUS_IDS = new Set([16, 17]);

/**
 * @param {object} orderData getOrderForEdit response data (paymentSummary, paymentType, bookingStatusId)
 * @param {string|number} nextStatusId status picked in the form
 * @returns {{ required: boolean, amountDue: number, symbol: string, statusLabel: string }}
 */
export function cashConfirmForStatus(orderData, nextStatusId) {
  const none = { required: false, amountDue: 0, symbol: "", statusLabel: "" };
  const to = Number(nextStatusId);
  const from = Number(orderData?.bookingStatusId);
  if (!DELIVERED_STATUS_IDS.has(to) || DELIVERED_STATUS_IDS.has(from)) return none;
  const summary = orderData?.paymentSummary;
  if (!summary) return none;
  const method = summary.balancePaymentMethod || (orderData?.paymentType === "cash" ? "cash" : null);
  const due = Math.round((Number(summary.amountDueNow) || 0) * 100) / 100;
  if (method !== "cash" || due <= 0.02) return none;
  return {
    required: true,
    amountDue: due,
    symbol: resolveDisplayCurrency(summary ?? orderData).symbol,
    statusLabel: to === 17 ? "Completed" : "Delivered",
  };
}

