/**
 * The admin page a push alert is about.
 *
 * Also copied (Function.toString) into the push service worker by
 * scripts/sync-fcm-service-worker.mjs, so both open the same page: keep it
 * self-contained, with no imports and nothing from outside the function.
 */
export function adminAlertPath(data) {
  var d = data || {};
  var type = String(d.alertType || d.type || "");
  function idOf(value) {
    var id = Number(value);
    return Number.isInteger(id) && id > 0 ? id : null;
  }
  var ticketId = idOf(d.ticketId);
  var bookingId = idOf(d.bookingId) || idOf(d.orderId);

  if (type === "support_ticket") {
    return ticketId ? "/support-tickets/" + ticketId : "/support-tickets";
  }
  if (type === "agent_approval_pending") return "/shop-management/pending-agents";
  if (type === "payment_failed") return "/orders/payment-failures";
  if (bookingId) return "/orders/details/" + bookingId;
  if (type === "order_on_hold") return "/orders/on-hold-orders";
  if (type === "stripe_payment_issue") return "/orders/payment-failures";
  return "/";
}
