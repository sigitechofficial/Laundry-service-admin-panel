/**
 * What an admin should notice about a promotion, in plain words: when it runs (and how long
 * is left), what stops it, and settings that are allowed but probably not meant.
 * Pure functions (no React), shared by View, Edit and Review, and tested.
 */
import { budgetBreakdown, campaignStopReason, stopReasonText } from "./campaignState.js";

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;

const instant = (v) => {
  if (!v) return null;
  const t = new Date(v).getTime();
  return Number.isFinite(t) ? t : null;
};

/** "2 days", "5 hours", "less than an hour". */
export function spanText(ms) {
  const abs = Math.abs(ms);
  if (abs >= 2 * DAY) return `${Math.round(abs / DAY)} days`;
  if (abs >= DAY) return "1 day";
  if (abs >= 2 * HOUR) return `${Math.round(abs / HOUR)} hours`;
  if (abs >= HOUR) return "1 hour";
  return "less than an hour";
}

/**
 * When the offer runs, relative to now.
 * @returns {{ state: 'not_started'|'running'|'ended'|'no_dates', text: string, tone: 'info'|'warning'|'danger'|'neutral' }}
 */
export function timeStatus(p, now = new Date()) {
  const t = now.getTime();
  const start = instant(p?.startDate);
  const end = instant(p?.endDate);
  if (end != null && end <= t) return { state: "ended", text: `Ended ${spanText(t - end)} ago`, tone: "danger" };
  if (start != null && start > t) return { state: "not_started", text: `Starts in ${spanText(start - t)}`, tone: "info" };
  if (end != null) {
    const left = end - t;
    return { state: "running", text: `Ends in ${spanText(left)}`, tone: left <= 2 * DAY ? "warning" : "neutral" };
  }
  return { state: start != null ? "running" : "no_dates", text: "No end date — runs until paused", tone: "neutral" };
}

const LIVE = ["active", "scheduled"];

/**
 * Things to notice on a saved promotion (View popup), most serious first.
 * @param {object} p promotion row (list or detail)
 * @param {object|null} campaign its campaign / own budget
 * @returns {Array<{ tone: 'danger'|'warning'|'info', text: string }>}
 */
export function promotionAlerts(p, campaign, { now = new Date(), money = (m) => (m / 100).toFixed(2) } = {}) {
  const out = [];
  const live = LIVE.includes(p?.status);
  const time = timeStatus(p, now);
  if (p?.status === "paused") out.push({ tone: "warning", text: "Paused: new orders don't get it. Orders already booked keep their discount." });
  if (p?.status === "draft") out.push({ tone: "info", text: "Draft: customers can't use it until you publish it." });
  if (live && time.state === "ended") out.push({ tone: "danger", text: `${time.text}: new orders no longer get it.` });
  if (live && time.state === "running" && time.tone === "warning") out.push({ tone: "warning", text: `${time.text}.` });

  const stop = live ? campaignStopReason(campaign, now) : null;
  if (stop) out.push({ tone: "danger", text: `${stopReasonText(stop, campaign)}: new orders don't get it.` });

  const limit = p?.globalUsageLimit != null ? Number(p.globalUsageLimit) : null;
  const taken = Number(p?.globalUsedCount || 0) + Number(p?.globalReservedCount ?? p?.bookedCount ?? 0);
  if (limit) {
    if (taken >= limit) out.push({ tone: "danger", text: `All ${limit} orders are used: new orders don't get it.` });
    else if (taken / limit >= 0.8) out.push({ tone: "warning", text: `${limit - taken} of ${limit} orders left.` });
  }

  const b = budgetBreakdown(campaign);
  if (b && !b.usedUp && b.totalMinor > 0 && (b.paidMinor + b.heldMinor) / b.totalMinor >= 0.8) {
    out.push({ tone: "warning", text: `Budget nearly used: ${money(b.leftMinor)} left.` });
  }

  const codes = (p?.couponCodes || []).filter((c) => c.isActive !== false);
  if (p?.activationType === "coupon_required" && !codes.length) {
    out.push({ tone: "danger", text: "Needs a code but has no active code: nobody can use it." });
  }
  // Codes with their own limit: which are used up (customers get "code used up").
  const codeTaken = (c) => Number(c.usedCount || 0) + Number(c.bookedCount || 0);
  const limited = codes.filter((c) => c.usageLimit != null && Number(c.usageLimit) > 0);
  const usedUp = limited.filter((c) => codeTaken(c) >= Number(c.usageLimit));
  if (p?.activationType === "coupon_required" && limited.length && usedUp.length === codes.length) {
    out.push({ tone: "danger", text: `Every code is used up (${usedUp.map((c) => c.code).join(", ")}): nobody can use it.` });
  } else if (usedUp.length) {
    out.push({ tone: "warning", text: `Used up: ${usedUp.map((c) => `${c.code} (${c.usageLimit} of ${c.usageLimit})`).join(", ")}. The other codes still work.` });
  }
  // Same message once, most serious first.
  const rank = { danger: 0, warning: 1, info: 2 };
  return out
    .filter((a, i) => out.findIndex((x) => x.text === a.text) === i)
    .sort((a, b2) => rank[a.tone] - rank[b2.tone]);
}

/**
 * Allowed, but probably not what the admin meant: shown before saving (Edit → Review).
 * @param {object} form full-form state
 * @param {{ priceOf?: (id) => number, now?: Date, isNew?: boolean, money?: (n) => string }} ctx
 * @returns {string[]}
 */
export function formWarnings(form, { priceOf = () => NaN, now = new Date(), isNew = false, money = (n) => Number(n).toFixed(2) } = {}) {
  const out = [];
  const bt = form.benefitType;
  const v = Number(form.discountValue);
  const mode = form.discountMode;
  const itemScope = ["item_discount", "category_discount", "service_discount"].includes(bt);

  if (mode === "percent" && v === 100 && bt !== "fixed_price") out.push("100% off: the items in this offer will be free.");

  // £ off every piece, bigger than a chosen item's price: those pieces become free.
  if (itemScope && mode === "amount" && form.amountApplies === "each" && v > 0 && form.targetType === "subCategory") {
    const prices = (form.targetIds || []).map((id) => Number(priceOf(id))).filter((x) => x > 0);
    const cheapest = prices.length ? Math.min(...prices) : null;
    if (cheapest != null && v >= cheapest) {
      out.push(`${money(v)} off every piece is at least the price of a chosen item (${money(cheapest)}): those pieces will be free. For ${money(v)} in total, choose “Once on the order”.`);
    }
  }
  if (itemScope && mode === "amount" && form.amountApplies === "each" && v >= 10 && form.targetType !== "subCategory" && !(Number(form.maxDiscountCap) > 0)) {
    out.push(`${money(v)} off every piece with no “Max discount cap”: many pieces could be free. For ${money(v)} in total, choose “Once on the order”.`);
  }

  // Whole order £ off at least the minimum: an order at the minimum costs nothing (fee apart).
  if (bt === "basket_discount" && mode === "amount" && v > 0 && form.minSubtotal !== "" && v >= Number(form.minSubtotal)) {
    out.push(`${money(v)} off with a ${money(form.minSubtotal)} minimum: an order at the minimum would be free (the service fee is still paid).`);
  }
  // Whole order £ off with no minimum, or a minimum below it: smaller orders get less, the rest is lost.
  if (bt === "basket_discount" && mode === "amount" && v > 0 && (form.minSubtotal === "" || form.minSubtotal == null || Number(form.minSubtotal) < v)) {
    out.push(`Orders under ${money(v)} get less than the full ${money(v)} off. The unused part of the offer is not kept as credit or refunded. To avoid this, set “Laundry total over” to more than ${money(v)}.`);
  }

  const noEnd = !form.endDate;
  const noLimit = form.globalUsageLimit === "" || form.globalUsageLimit == null;
  const noBudget = !form.campaignId && (form.budget === "" || form.budget == null);
  if (noEnd && noLimit && noBudget) out.push("No end date, order limit or budget: it runs until you pause it.");

  if (isNew && form.startDate) {
    const today = now.toISOString().slice(0, 10);
    if (form.startDate < today) out.push("The start date has passed: it starts as soon as it goes live.");
  }
  // Each code its own limit, but Total uses lower than the codes added up: it stops first.
  if (form.activationType === "coupon_required" && form.codeLimitMode === "each" && Number(form.globalUsageLimit) > 0) {
    const sum = (form.couponCodes || []).filter((c) => c.isActive !== false).reduce((n2, c) => n2 + (Number(c.usageLimit) || 0), 0);
    if (sum > Number(form.globalUsageLimit)) {
      out.push(`Total Uses is ${form.globalUsageLimit}: the offer stops after ${form.globalUsageLimit} orders in all, before the codes reach their own limits (${sum} together).`);
    }
  }
  if (form.activationType === "automatic" && form.visibility === "private_code") {
    out.push("Applies automatically but is marked “code only”: customers get it without a code. Choose “Coupon code required” if a code is needed.");
  }
  return out;
}
