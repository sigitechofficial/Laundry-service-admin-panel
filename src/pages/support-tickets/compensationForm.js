/**
 * "Give compensation" dialog on a support ticket: form state, client checks and the request
 * body. No React here, so the rules are unit tested (tests/supportCompensationForm.test.mjs).
 * The server checks everything again (services/support/supportCompensationRules.js).
 */

export const KIND_LABEL = {
  refund_card: "Refund to card",
  refund_cash: "Cash refund",
  credit: "Account credit",
  coupon: "Coupon",
  shop_credit: "Shop credit",
};

export const PAYER_OPTIONS = [
  { value: "shop", label: "Shop" },
  { value: "platform", label: "Admin/platform" },
  { value: "both", label: "Both" },
];

export const RECIPIENT_LABEL = { customer: "Customer", shop: "Shop" };

const toMinor = (v) => Math.round(Number(v) * 100);
const isBlank = (v) => v == null || String(v).trim() === "";
const num = (v) => (isBlank(v) ? NaN : Number(v));

export function newRequestId() {
  const rand = Math.random().toString(36).slice(2, 10);
  return `comp-${Date.now().toString(36)}-${rand}`;
}

/** Empty form. The customer is the default recipient when the ticket has one. */
export function initialCompensationForm(options = {}) {
  const recipient = options.customer ? "customer" : options.shop ? "shop" : "customer";
  return {
    recipient,
    kind: recipient === "shop" ? "shop_credit" : "credit",
    amount: "",
    payer: "platform",
    shopShare: "",
    platformShare: "",
    shopSharePercent: "50",
    note: "",
    coupon: {
      code: options.suggestedCouponCode || "",
      discountType: "percent",
      value: "",
      maxDiscount: "",
      maxUses: "1",
      maxOrders: "1",
      minOrder: "",
      expiresOn: "",
    },
  };
}

/** What can be given to this recipient on this ticket (with why not, when not). */
export function kindOptions(recipient, options = {}) {
  if (recipient === "shop") {
    return [{ value: "shop_credit", label: KIND_LABEL.shop_credit, disabled: !options.shop }];
  }
  const order = options.order;
  const card = Number(order?.refundable?.card) || 0;
  const cash = Number(order?.refundable?.cash) || 0;
  const sym = order?.currencySymbol || "£";
  return [
    { value: "credit", label: KIND_LABEL.credit },
    {
      value: "refund_card",
      label: order ? `${KIND_LABEL.refund_card} (up to ${sym}${card.toFixed(2)})` : `${KIND_LABEL.refund_card} (no order)`,
      disabled: !order || card <= 0,
    },
    {
      value: "refund_cash",
      label: order ? `${KIND_LABEL.refund_cash} (up to ${sym}${cash.toFixed(2)})` : `${KIND_LABEL.refund_cash} (no order)`,
      disabled: !order || cash <= 0,
    },
    { value: "coupon", label: KIND_LABEL.coupon },
  ];
}

/** Money the recipient gets for a money kind; for a coupon the face value of a £ coupon. */
export function amountOf(form) {
  if (form.kind === "coupon") return form.coupon.discountType === "amount" ? num(form.coupon.value) : NaN;
  return num(form.amount);
}

/** First problem with the form, or null. Mirrors the server's checks. */
export function validateCompensationForm(form, options = {}) {
  if (form.recipient === "customer" && !options.customer) return "This ticket has no customer.";
  if (form.recipient === "shop" && !options.shop) return "This ticket has no shop.";
  const kind = kindOptions(form.recipient, options).find((k) => k.value === form.kind);
  if (!kind) return "Choose what to give.";
  if (kind.disabled) return "That cannot be given on this ticket.";
  if (form.kind === "coupon") {
    const c = form.coupon;
    if (!/^[A-Z0-9_-]{3,30}$/.test(String(c.code || "").trim().toUpperCase())) return "The coupon code must be 3–30 letters, numbers, - or _.";
    const value = num(c.value);
    if (!(value > 0)) return "Enter how much the coupon takes off.";
    if (c.discountType === "percent" && value > 100) return "A percentage cannot be more than 100.";
    if (c.discountType === "percent" && !isBlank(c.maxDiscount) && !(num(c.maxDiscount) > 0)) return "The maximum discount per order must be more than 0.";
    const uses = num(c.maxUses);
    const orders = num(c.maxOrders);
    if (!Number.isInteger(uses) || uses < 1) return "How many times it can be used: a whole number, 1 or more.";
    if (!Number.isInteger(orders) || orders < 1) return "How many orders: a whole number, 1 or more.";
    if (orders > uses) return "It cannot apply to more orders than the number of times it can be used.";
    if (!isBlank(c.minOrder) && !(num(c.minOrder) >= 0)) return "The minimum order must be 0 or more.";
    if (form.recipient === "customer" && form.payer !== "platform" && !options.shop) return "This ticket has no shop, so only the platform can pay.";
    if (form.payer === "both") {
      const p = num(form.shopSharePercent);
      if (!(p > 0 && p < 100)) return "With Both, enter the shop's part of each discount (1–99 %).";
    }
  } else {
    const amount = num(form.amount);
    if (!(amount > 0)) return "Enter the amount.";
    if (Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-6) return "The amount can have at most 2 decimals.";
    if (form.kind === "refund_card" && amount > (Number(options.order?.refundable?.card) || 0) + 1e-9) return "That is more than can go back to the card.";
    if (form.kind === "refund_cash" && amount > (Number(options.order?.refundable?.cash) || 0) + 1e-9) return "That is more than the cash collected.";
    if (
      (form.kind === "refund_card" || form.kind === "refund_cash") &&
      options.order?.partialBlockedReason &&
      amount < (Number(options.order.refundable?.total) || 0) - 0.009
    ) {
      return options.order.partialBlockedReason;
    }
    if (form.recipient === "customer") {
      if (form.payer !== "platform" && !options.shop) return "This ticket has no shop, so only the platform can pay.";
      if (form.payer === "both") {
        const s = num(form.shopShare);
        const p = num(form.platformShare);
        if (!(s > 0) || !(p > 0)) return "With Both, enter what the shop pays and what the platform pays (each more than 0).";
        if (toMinor(s) + toMinor(p) !== toMinor(amount)) {
          return `The shop's and the platform's parts must add up to ${amount.toFixed(2)} (now ${((toMinor(s) + toMinor(p)) / 100).toFixed(2)}).`;
        }
      }
    }
  }
  if (String(form.note || "").trim().length < 3) return "Write a short note: why this is given (staff only).";
  return null;
}

/** Request body for preview and give. */
export function toCompensationBody(form) {
  const body = { recipient: form.recipient, kind: form.kind, note: String(form.note || "").trim() };
  if (form.recipient === "customer") body.payer = form.payer;
  if (form.kind === "coupon") {
    const c = form.coupon;
    body.coupon = {
      code: String(c.code || "").trim().toUpperCase(),
      discountType: c.discountType,
      value: num(c.value),
      maxDiscount: c.discountType === "percent" && !isBlank(c.maxDiscount) ? num(c.maxDiscount) : null,
      maxUses: num(c.maxUses),
      maxOrders: num(c.maxOrders),
      minOrder: isBlank(c.minOrder) ? null : num(c.minOrder),
      expiresOn: isBlank(c.expiresOn) ? null : c.expiresOn,
    };
    if (form.payer === "both") body.shopSharePercent = num(form.shopSharePercent);
    return body;
  }
  body.amount = num(form.amount);
  if (form.recipient === "customer" && form.payer === "both") {
    body.shopShare = num(form.shopShare);
    body.platformShare = num(form.platformShare);
  }
  return body;
}

/** "Shop £6.00 · platform £4.00", "Platform", "Shop 50% of each discount". */
export function payerText(item, money) {
  if (item.kind === "coupon") {
    const pct = Number(item.shopSharePercent) || 0;
    if (pct >= 100) return "Shop pays each discount";
    if (pct > 0) return `Shop ${pct}% of each discount · platform the rest`;
    return "Platform";
  }
  const shop = Number(item.shopShare) || 0;
  const platform = Number(item.platformShare) || 0;
  if (shop > 0 && platform > 0) return `Shop ${money(shop, item.currency)} · platform ${money(platform, item.currency)}`;
  if (shop > 0) return `Shop ${money(shop, item.currency)}`;
  return `Platform ${money(platform, item.currency)}`;
}

/** What a compensation row gave, in a few words. */
export function givenText(item, money) {
  if (item.kind === "coupon") {
    const c = item.coupon || {};
    const off = c.discountType === "percent" ? `${c.value}% off` : `${money(c.value, item.currency)} off`;
    const cap = c.discountType === "percent" && c.maxDiscount ? ` (max ${money(c.maxDiscount, item.currency)})` : "";
    return `${item.couponCode || "Coupon"} · ${off}${cap}`;
  }
  return money(item.amount, item.currency);
}

/** Coupon limits and use so far. */
export function couponDetails(item, money) {
  const c = item.coupon || {};
  const bits = [`${c.maxOrders || 1} order${Number(c.maxOrders) === 1 ? "" : "s"}`, `${c.maxUses || 1} use${Number(c.maxUses) === 1 ? "" : "s"}`];
  if (c.minOrder) bits.push(`min ${money(c.minOrder, item.currency)}`);
  bits.push(c.expiresOn ? `until ${c.expiresOn}` : "no expiry");
  bits.push(`used ${item.couponUses || 0}×${item.couponDiscountSoFar ? `, ${money(item.couponDiscountSoFar, item.currency)} off so far` : ""}`);
  return bits.join(" · ");
}

/** Resolve dialog line: "Customer got £24.00 · shop got £5.00 · shop cost £17.00 · platform cost £12.00". */
export function totalsText(totals, money) {
  if (!totals || !totals.count) return "No compensation given on this ticket.";
  const cur = totals.currency;
  const parts = [`Customer got ${money(totals.customerGets, cur)}`];
  if (Number(totals.shopGets) > 0) parts.push(`shop got ${money(totals.shopGets, cur)}`);
  parts.push(`shop cost ${money(totals.shopCost, cur)}`, `platform cost ${money(totals.platformCost, cur)}`);
  let line = parts.join(" · ");
  if (totals.coupons) line += ` (coupons count what they have taken off so far)`;
  return line;
}
