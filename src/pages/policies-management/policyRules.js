/**
 * What a cancellation / no-show / reschedule policy really does, in plain words. One place for the
 * list, the view popup and the preview inside the edit form, so they always say the same thing.
 * The rules follow the backend: cancelBookingService, noShowEnforcementService, rescheduleBookingService.
 *
 * `money(amount)` formats an amount in the policy's currency.
 */
const num = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};
const isSet = (value) => value !== null && value !== undefined && value !== "";
const plural = (n, word) => `${n} ${word}${Number(n) === 1 ? "" : "s"}`;
const trimNumber = (n) => String(Math.round(num(n) * 100) / 100);

export const NO_FEE = "No fee";
/** A pickup missed this many times cancels the order (the booking default). */
const MAX_PICKUP_ATTEMPTS = 3;

/** The settings of a policy row: the API sends them under one name, older code used another. */
export function noShowConfigOf(policy) {
  return policy?.noShowConfig || policy?.noShowPolicyConfig || {};
}
export function cancellationConfigOf(policy) {
  return policy?.cancellationConfig || policy?.cancellationPolicyConfig || {};
}
export function rescheduleConfigOf(policy) {
  return policy?.rescheduleConfig || policy?.reschedulePolicyConfig || {};
}

/** A saved value for a form box: 0 stays "0" (it is a real setting), nothing set is "". */
export function inputValue(value) {
  return isSet(value) ? String(value) : "";
}

/** A form box as a number to save; `fallback` when it is empty. 0 stays 0. */
export function numberOr(value, fallback) {
  if (!isSet(value) || String(value).trim() === "") return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/** "2 hours", "45 minutes", "1 hour 30 minutes". */
export function minutesText(minutes) {
  const total = Math.round(num(minutes));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (!h) return plural(m, "minute");
  return m ? `${plural(h, "hour")} ${plural(m, "minute")}` : plural(h, "hour");
}

/** Is the policy in use today? The switch alone does not say so: its dates count too. */
export function policyState(policy, now = new Date()) {
  const active = policy?.isActive;
  if (active === false || active === 0 || active === "0" || active === "false") {
    return { key: "off", label: "Off", tone: "neutral" };
  }
  const at = now.getTime();
  const from = policy?.effectiveFrom ? new Date(policy.effectiveFrom).getTime() : null;
  const to = policy?.effectiveTo ? new Date(policy.effectiveTo).getTime() : null;
  if (to !== null && to < at) return { key: "expired", label: "Expired", tone: "warning" };
  if (from !== null && from > at) return { key: "scheduled", label: "Scheduled", tone: "info" };
  return { key: "active", label: "In use", tone: "success" };
}

/** "£5.00", "10% of the order", "£5.00 or 10% of the order, whichever is higher", "No fee". */
function higherOf(amount, percent, money, base) {
  const a = num(amount);
  const p = num(percent);
  if (a > 0 && p > 0) return `${money(a)} or ${trimNumber(p)}% of ${base}, whichever is higher`;
  if (a > 0) return money(a);
  if (p > 0) return `${trimNumber(p)}% of ${base}`;
  return NO_FEE;
}

const item = (label, value, note) => (note ? { label, value, note } : { label, value });

// ─── Cancellation ────────────────────────────────────────────────────────────

const PREPAID = "what was paid at booking";

function cancellationFees(c, money) {
  const afterPercent = num(c.unprocessedOrderValuePercentage) > 0
    ? c.unprocessedOrderValuePercentage
    : c.unprocessedPercentage;
  return {
    before: higherOf(c.prePickupAbsoluteAmount, c.prePickupPercentage, money, PREPAID),
    after: c.allowCancelUnprocessed
      ? higherOf(c.unprocessedAbsoluteAmount, afterPercent, money, PREPAID)
      : "Can't cancel",
  };
}

export function cancellationRules(config, money) {
  const c = config || {};
  const fees = cancellationFees(c, money);
  const free = num(c.prePickupFreeChargeWindowMinutes);
  const groups = [
    {
      title: "Before the driver sets off",
      items: [
        item(
          "Free cancellation",
          free > 0 ? `Until ${minutesText(free)} before the collection time` : "None, the fee always applies"
        ),
        item("Fee after that", fees.before),
        item(
          "Customer's first ever cancellation",
          c.prePickupFirstCancellationLeniency ? "Free" : "Charged like any other"
        ),
      ],
    },
    {
      title: "After the driver sets off, until the bill is ready",
      items: [
        item("Can the customer cancel?", c.allowCancelUnprocessed ? "Yes" : "No"),
        ...(c.allowCancelUnprocessed ? [item("Fee", fees.after)] : []),
      ],
    },
  ];
  const count = num(c.courtesyCount);
  if (c.customerLeniencyEnabled && count > 0) {
    const days = num(c.courtesyWindowDays);
    const cap = num(c.courtesyCapAmount);
    groups.push({
      title: "Goodwill, before the driver sets off",
      items: [
        item(
          days > 0 ? `First ${plural(count, "cancellation")} in ${plural(days, "day")}` : "Every cancellation",
          cap > 0 ? `Costs ${money(cap)} at most` : "Free"
        ),
      ],
    });
  } else {
    groups.push({ title: "Goodwill", items: [item("Lower fee for occasional cancellations", "Off")] });
  }
  return groups;
}

export function cancellationSummary(config, money) {
  const c = config || {};
  const fees = cancellationFees(c, money);
  const free = num(c.prePickupFreeChargeWindowMinutes);
  return [
    item("Before driver sets off", fees.before, free > 0 ? `free until ${minutesText(free)} before` : ""),
    item("After driver sets off", fees.after),
  ];
}

// ─── No-show ─────────────────────────────────────────────────────────────────

function noShowFee(c, leg, money) {
  if (!(leg === "pickup" ? c.enableForPickup : c.enableForDelivery)) return NO_FEE;
  const type = c.feeType || "absolute";
  const amount = type === "percentage"
    ? 0
    : num(leg === "pickup" || c.useUnifiedFee ? c.pickupNoShowFee : c.deliveryNoShowFee);
  const percent = type === "absolute" ? 0 : num(c.percentageFee);
  const parts = [];
  if (amount > 0) parts.push(money(amount));
  if (percent > 0) parts.push(`${trimNumber(percent)}% of the order`);
  return parts.join(" + ") || NO_FEE;
}

export function noShowRules(config, money) {
  const c = config || {};
  const pickup = noShowFee(c, "pickup", money);
  const delivery = noShowFee(c, "delivery", money);
  const late = num(c.driverLateSLA);
  // Not set = the backend's own 15 minutes; 0 = no waiting.
  const grace = isSet(c.graceMinutesOnSite) ? num(c.graceMinutesOnSite) : 15;
  const forgiveCount = num(c.autoForgiveCount) || 1;
  const forgiveDays = num(c.autoForgivePeriod) || 30;
  const cap = num(c.perCustomerCap);
  const capDays = num(c.capWindowDays) || 90;
  return [
    {
      title: "Fee for each missed visit",
      items: [item("Missed collection", pickup), item("Missed delivery", delivery)],
    },
    {
      title: "When it counts as a no-show",
      items: [
        item(
          "Driver waits at the door",
          grace > 0 ? `${plural(grace, "minute")} once the booked time has started` : "No waiting time set"
        ),
        item(
          "If our driver was late",
          c.waiveFeeIfDriverLate === false
            ? "The fee still applies"
            : late > 0
              ? `No fee when more than ${plural(late, "minute")} late`
              : "No fee"
        ),
      ],
    },
    {
      title: "Free chances",
      items: [
        item(
          "Forgiven no-shows",
          c.autoForgiveFirstNoShow
            ? `First ${forgiveCount === 1 ? "" : `${forgiveCount} `}in ${plural(forgiveDays, "day")}, counted separately for collections and deliveries`
            : "None, every no-show is charged"
        ),
        item(
          "Repeat no-shows",
          cap > 0
            ? `After ${cap} in ${plural(capDays, "day")}: ${c.requirePaymentAfterCap === false ? "no more fees" : "always charged, no free chance"}`
            : "No limit set"
        ),
      ],
    },
    {
      title: `After ${MAX_PICKUP_ATTEMPTS} missed collections`,
      items: [
        item("Order", "Cancelled automatically"),
        item(
          "Money paid at booking",
          pickup === NO_FEE ? "Refunded in full" : "Refunded, minus the last visit's fee when one is due"
        ),
      ],
    },
  ];
}

export function noShowSummary(config, money) {
  const c = config || {};
  const forgive = c.autoForgiveFirstNoShow
    ? `first ${num(c.autoForgiveCount) > 1 ? `${num(c.autoForgiveCount)} ` : ""}in ${plural(num(c.autoForgivePeriod) || 30, "day")} free`
    : "";
  const pickup = noShowFee(c, "pickup", money);
  const delivery = noShowFee(c, "delivery", money);
  return [
    item("Missed collection", pickup, pickup === NO_FEE ? "" : forgive),
    item("Missed delivery", delivery, delivery === NO_FEE ? "" : forgive),
  ];
}

// ─── Reschedule ──────────────────────────────────────────────────────────────

const ORDER = "the order";

function rescheduleLeg(c, leg, money) {
  const at = leg === "pickup" ? "atPickup" : "atDelivery";
  return {
    fee: higherOf(c[`${at}AbsoluteAmount`], c[`${at}Percentage`], money, ORDER),
    free: c[`${at}CourtesyCountEnabled`] ? num(c[`${at}CourtesyCount`]) || 1 : 0,
  };
}

export function rescheduleRules(config, money) {
  const c = config || {};
  const days = num(c.courtesyWindowDays) || 30;
  const group = (title, leg) => {
    const { fee, free } = rescheduleLeg(c, leg, money);
    return {
      title,
      items: [
        item("Free changes", free > 0 ? `${free} in ${plural(days, "day")}` : "None"),
        item(free > 0 ? "Fee after that" : "Fee", fee),
      ],
    };
  };
  const cap = num(c.courtesyCapAmount);
  return [
    group("Before collection", "pickup"),
    group("After collection (delivery time only)", "delivery"),
    {
      title: "Goodwill",
      items: [
        c.customerLeniencyEnabled && cap > 0
          ? item(`First ${plural(num(c.courtesyCount) || 1, "change")} in ${plural(days, "day")}`, `Costs ${money(cap)} at most`)
          : item("Lower fee for occasional changes", "Off"),
      ],
    },
  ];
}

export function rescheduleSummary(config, money) {
  const c = config || {};
  const days = num(c.courtesyWindowDays) || 30;
  const line = (label, leg) => {
    const { fee, free } = rescheduleLeg(c, leg, money);
    return item(label, fee, free > 0 && fee !== NO_FEE ? `after ${free} free in ${plural(days, "day")}` : "");
  };
  return [line("Before collection", "pickup"), line("After collection", "delivery")];
}

/** True when nothing in the summary costs the customer anything: worth pointing out to the admin. */
export function chargesNothing(summary) {
  return (summary || []).every((line) => line.value === NO_FEE);
}
