/**
 * The full promotion form ("More options" / Edit), without React: its defaults, loading a saved
 * promotion, the payload it saves and each step's checks. The page and the tests use this same code.
 */
import dayjs from "dayjs";
import { CONDITION_DEFS, conditionError, serializeCondition } from "./promotionConditions.js";
import { conditionHidden, lockedPerCustomerLimit, showsPeriodLimits } from "./promotionTypeRules.js";
import { TIME_24, dateWithTime } from "./promotionTime.js";
import { codeLimitModeOf, codeLimitsProblem } from "./promotionCodes.js";
import { dealsFromPromotion, dealsToConfig, newDeal, validateDeals } from "./promotionDeals.js";
import { sharedZoneCurrency } from "../../utilities/formatMoney.js";

// discountMode is fixed for these types; MODE_CHOICE_TYPES let the admin pick.
export const FORCED_MODE = {
  percentage_discount: "percent",
  first_order_discount: "percent",
  first_x_orders_discount: "percent",
  fixed_amount_discount: "amount",
  delivery_discount: "amount",
  bundle: "amount",
};
export const MODE_CHOICE_TYPES = ["basket_discount", "item_discount", "category_discount", "service_discount", "cashback"];
export const ITEM_SCOPE_TYPES = ["item_discount", "category_discount", "service_discount", "bundle"];
// Types where the admin picks what the targets are (items, add-ons, categories, services or all).
export const TARGET_TYPE_CHOICE = ["item_discount", "bundle"];
export const DELIVERY_TYPES = ["free_delivery", "delivery_discount"];

export function effectiveMode(p) {
  if (FORCED_MODE[p.benefitType]) return FORCED_MODE[p.benefitType];
  if (MODE_CHOICE_TYPES.includes(p.benefitType)) return p.discountMode || "percent";
  return null; // fixed_price (target price) / free_delivery (no value)
}

export const needsValue = (bt) => bt !== "free_delivery";

const configOf = (p) => {
  const c = p?.benefitConfig;
  if (c == null) return {};
  if (typeof c !== "string") return c;
  try { return JSON.parse(c) || {}; } catch { return {}; }
};
/**
 * Item / category / service £ offers: "once" (that amount in total, shared by the pieces) or
 * "each" (off every piece). A form carries it as a field; a saved offer in benefitConfig.
 * Offers saved before this choice existed are "each".
 */
export const amountAppliesOf = (p) => p?.amountApplies || configOf(p).amountApplies || "each";
export const isAmountOnce = (p) =>
  ITEM_SCOPE_TYPES.includes(p.benefitType) && p.benefitType !== "bundle"
  && effectiveMode(p) === "amount" && amountAppliesOf(p) === "once";
/** Item / category / service offers (not for chosen add-ons) can include their garments' add-ons. */
export const asksAddOns = (p) =>
  ["item_discount", "category_discount", "service_discount"].includes(p.benefitType) && p.targetType !== "addon";
/** Add-ons on the garments discounted too? ("All items" offers always included them.) */
export const addOnsOf = (p) => {
  const v = p?.addOns || configOf(p).addOns;
  if (v) return v;
  return p?.benefitType === "item_discount" && p?.targetType === "all" ? "include" : "exclude";
};
// Item-scope "£ off each" also takes a cap: it limits the total, e.g. £30 off each item but £30 at most.
// "£ once" needs none: the amount is the most it takes off.
export const showsCap = (p) =>
  !isAmountOnce(p)
  && (effectiveMode(p) === "percent" || p.benefitType === "cashback" || ITEM_SCOPE_TYPES.includes(p.benefitType));
export const defaultTargetType = (bt) => {
  if (TARGET_TYPE_CHOICE.includes(bt)) return "subCategory";
  if (bt === "category_discount") return "category";
  if (bt === "service_discount") return "service";
  if (DELIVERY_TYPES.includes(bt)) return "delivery";
  return "basket";
};

/** The UK calendar day a promotion starts / ends on (the server's startDay / endDay). */
export const promotionDay = (p, which) => {
  const day = which === "start" ? p?.startDay : p?.endDay;
  const stored = which === "start" ? p?.startDate : p?.endDate;
  return day || (stored ? dayjs(stored).format("YYYY-MM-DD") : "");
};

export const parseJson = (v, fallback) => {
  if (v == null) return fallback;
  if (typeof v !== "string") return v;
  try { return JSON.parse(v); } catch { return fallback; }
};
export const numStr = (v) => (v === "" || v == null ? "" : String(Number(v)));
export const numOrNull = (v) => (v === "" || v == null ? null : Number(v));
export const isPosInt = (v) => Number.isInteger(Number(v)) && Number(v) >= 1;

export const INITIAL_FORM = () => ({
  name: "",
  description: "",
  internalNotes: "",
  campaignId: "",
  benefitType: "basket_discount",
  discountMode: "percent",
  discountValue: "",
  maxDiscountCap: "",
  // Item / category / service £: "once" in total (new offers) or "each" piece.
  amountApplies: "once",
  // Item / category / service: add-ons on those garments "include" | "exclude".
  addOns: "exclude",
  firstOrders: "3",
  bundleQuantity: "10",
  // Bulk price deals (benefitType "bundle"), edited with BulkDealsEditor.
  deals: [newDeal()],
  targetType: "basket",
  targetIds: [],
  zoneScopeMode: "all",
  zoneIds: [],
  zoneOverrides: [],
  // ISO code chosen by the admin; "" = the currency the promotion's zones share
  // (promotionZonesCurrency), which is what the form shows and saves.
  currency: "",
  startDate: "",
  startTime: "",
  endDate: "",
  endTime: "",
  recurringDays: [],
  recurringStartTime: "",
  recurringEndTime: "",
  activationType: "automatic",
  visibility: "public",
  priority: "50",
  stackable: false,
  stackGroup: "",
  globalUsageLimit: "",
  budget: "",
  perCustomerLimit: "1",
  perDayLimit: "",
  perWeekLimit: "",
  minSubtotal: "",
  maxSubtotal: "",
  minQuantity: "",
  repricingPolicy: "recalculate",
  keptConfig: {},
  conditions: [],
  couponCodes: [],
  // "shared": all codes count towards Total uses together; "each": every code has its own limit.
  codeLimitMode: "shared",
});

/** The offer has its own budget (not a shared one). */
export const ownsBudget = (p) => Boolean(p?.campaign && Number(p.campaign.ownerPromotionId) === Number(p.id));

/** GET /promotions/:id detail → form state. */
export function formFromPromotion(p) {
  const config = parseJson(p.benefitConfig, {}) || {};
  return {
    ...INITIAL_FORM(),
    name: p.name || "",
    description: p.description || "",
    internalNotes: p.internalNotes || "",
    // An own budget (a pool owned by this offer) shows as the Budget field, not a shared budget.
    campaignId: p.campaignId && !ownsBudget(p) ? String(p.campaignId) : "",
    budget: ownsBudget(p) && p.campaign.budgetMinor != null ? String(p.campaign.budgetMinor / 100) : "",
    benefitType: p.benefitType || "percentage_discount",
    discountMode: p.discountMode || "percent",
    discountValue: numStr(p.discountValue),
    maxDiscountCap: numStr(p.maxDiscountCap),
    amountApplies: config.amountApplies || "each",
    addOns: addOnsOf(p),
    firstOrders: config.firstOrders != null ? String(config.firstOrders) : "3",
    bundleQuantity: config.bundleQuantity != null ? String(config.bundleQuantity) : "10",
    // Settings this form has no fields for (bulk deals, only-in-service) are kept as they are.
    keptConfig: config.onlyServiceIds ? { onlyServiceIds: config.onlyServiceIds } : {},
    deals: p.benefitType === "bundle" ? dealsFromPromotion(p, config) : [newDeal()],
    targetType: p.targetType || defaultTargetType(p.benefitType),
    targetIds: (parseJson(p.targetIds, []) || []).map(String),
    zoneScopeMode: p.zoneScopeMode || "all",
    zoneIds: (parseJson(p.zoneIds, []) || []).map(String),
    zoneOverrides: (p.zoneOverrides || []).map((zo) => ({
      zoneId: String(zo.zoneId),
      discountValue: numStr(zo.discountValue),
      maxDiscountCap: numStr(zo.maxDiscountCap),
      minSubtotal: numStr(zo.minSubtotal),
    })),
    currency: p.currency || "",
    startDate: promotionDay(p, "start"),
    endDate: promotionDay(p, "end"),
    // UK times; whole days (00:00 / 23:59) show as empty.
    startTime: p.startTime && p.startTime !== "00:00" ? p.startTime : "",
    endTime: p.endTime && p.endTime !== "23:59" ? p.endTime : "",
    recurringDays: parseJson(p.recurringDays, []) || [],
    recurringStartTime: p.recurringStartTime ? String(p.recurringStartTime).slice(0, 5) : "",
    recurringEndTime: p.recurringEndTime ? String(p.recurringEndTime).slice(0, 5) : "",
    activationType: p.activationType || "automatic",
    visibility: p.visibility || "hidden",
    priority: p.priority != null ? String(p.priority) : "50",
    stackable: Boolean(p.stackable),
    stackGroup: p.stackGroup || "",
    globalUsageLimit: numStr(p.globalUsageLimit),
    perCustomerLimit: numStr(p.perCustomerLimit),
    perDayLimit: numStr(p.perDayLimit),
    perWeekLimit: numStr(p.perWeekLimit),
    minSubtotal: numStr(p.minSubtotal),
    maxSubtotal: numStr(p.maxSubtotal),
    minQuantity: numStr(p.minQuantity),
    repricingPolicy: p.repricingPolicy || "recalculate",
    conditions: (p.conditions || []).map((c) => {
      let value = parseJson(c.value, null);
      if (CONDITION_DEFS[c.conditionType]?.kind === "schedule") {
        value = { days: [], startTime: "", endTime: "", ...(value || {}) };
      }
      return { conditionType: c.conditionType, operator: c.operator, value, logicGroup: c.logicGroup || "ALL" };
    }),
    codeLimitMode: codeLimitModeOf(p.couponCodes || []),
    couponCodes: (p.couponCodes || []).map((c) => ({
      code: c.code,
      codeType: c.codeType,
      usageLimit: c.usageLimit,
      usedCount: c.usedCount,
      bookedCount: c.bookedCount,
      isActive: c.isActive,
    })),
  };
}

/** Zones an override may target, given the scope mode. */
export function overrideAllowed(form, zoneId) {
  if (form.zoneScopeMode === "selected") return form.zoneIds.includes(zoneId);
  if (form.zoneScopeMode === "excluded") return !form.zoneIds.includes(zoneId);
  return true;
}

/**
 * The currency every zone the promotion applies to shares (ISO code), from the active zones
 * list — the backend's defaultPromotionCurrency rule: selected zones → theirs; all zones →
 * every active zone's; excluded → every other active zone's. '' when there is no single one
 * (different currencies, a zone without one, or a selected zone not in the list): the admin
 * must then choose the currency.
 * @param {{ zoneScopeMode: string, zoneIds: string[] }} form
 * @param {Array} zones active zones (admin/getZones), with currencyUnitZ
 * @param {Array} [currencyUnits] units rows, for zones that only carry currencyUnitId
 */
export function promotionZonesCurrency(form, zones = [], currencyUnits = []) {
  const ids = new Set((form.zoneIds || []).map(String));
  const idOf = (z) => String(z.id ?? z._id);
  let scoped = zones;
  if (form.zoneScopeMode === "selected") {
    scoped = zones.filter((z) => ids.has(idOf(z)));
    if (scoped.length !== ids.size) return "";
  } else if (form.zoneScopeMode === "excluded") {
    scoped = zones.filter((z) => !ids.has(idOf(z)));
  }
  return sharedZoneCurrency(scoped, currencyUnits).code;
}

/** The currency the promotion is saved in: the admin's choice, else its zones' shared one. */
export const promotionCurrency = (form, zonesCurrency = "") => form.currency || zonesCurrency || "";

/**
 * Form state → create/update payload. Optional numbers/dates are null, never "".
 * `zonesCurrency` (promotionZonesCurrency) is saved as the currency when the admin chose none,
 * so the promotion is saved in exactly the currency the form showed.
 */
export function buildPayload(form, { zonesCurrency = "" } = {}) {
  const bt = form.benefitType;
  const mode = effectiveMode(form);
  const itemScope = ITEM_SCOPE_TYPES.includes(bt);
  const cap = showsCap(form);
  const bulk = bt === "bundle";
  // Bulk deals: every deal's items are the offer's items; the first deal fills the single-deal fields.
  const firstDeal = bulk ? form.deals[0] || newDeal() : null;
  const targetType = bulk ? "subCategory" : itemScope ? form.targetType : defaultTargetType(bt);
  const hasTimes = form.recurringStartTime && form.recurringEndTime;
  return {
    name: form.name.trim(),
    description: form.description.trim() || null,
    internalNotes: form.internalNotes.trim() || null,
    campaignId: form.campaignId ? Number(form.campaignId) : null,
    benefitType: bt,
    currency: promotionCurrency(form, zonesCurrency) || null,
    discountMode: mode,
    discountValue: bulk ? numOrNull(firstDeal.price) : needsValue(bt) ? numOrNull(form.discountValue) : null,
    maxDiscountCap: cap ? numOrNull(form.maxDiscountCap) : null,
    benefitConfig: bt === "first_x_orders_discount" ? { firstOrders: Number(form.firstOrders) }
      : bulk ? { ...(form.keptConfig || {}), bundleQuantity: numOrNull(firstDeal.qty), deals: dealsToConfig(form.deals) }
      // Item / category / service: kept settings (only-in-services) plus add-ons and once / each.
      : itemScope ? {
        ...(form.keptConfig || {}),
        ...(asksAddOns(form) ? { addOns: form.addOns === "include" ? "include" : "exclude" } : {}),
        ...(mode === "amount" ? { amountApplies: form.amountApplies === "each" ? "each" : "once" } : {}),
      }
      : null,
    targetType,
    targetIds: bulk ? [...new Set(form.deals.flatMap((d) => d.itemIds.map(Number)))]
      : itemScope && targetType !== "all" ? form.targetIds.map(Number) : null,
    zoneScopeMode: form.zoneScopeMode,
    zoneIds:
      form.zoneScopeMode !== "all"
        ? form.zoneIds.map(Number).filter((n) => Number.isInteger(n) && n > 0)
        : null,
    zoneOverrides: form.zoneOverrides
      .filter((zo) => overrideAllowed(form, zo.zoneId))
      .map((zo) => ({
        zoneId: Number(zo.zoneId),
        discountValue: needsValue(bt) && !bulk ? numOrNull(zo.discountValue) : null,
        maxDiscountCap: cap ? numOrNull(zo.maxDiscountCap) : null,
        minSubtotal: numOrNull(zo.minSubtotal),
      })),
    // Sent as calendar days: the server turns them into the start / end of that day in UK time.
    startDate: dateWithTime(form.startDate, form.startTime),
    endDate: dateWithTime(form.endDate, form.endTime),
    recurringDays: form.recurringDays.length ? [...form.recurringDays].sort((a, b) => a - b) : null,
    recurringStartTime: hasTimes ? form.recurringStartTime : null,
    recurringEndTime: hasTimes ? form.recurringEndTime : null,
    activationType: form.activationType,
    visibility: form.visibility,
    priority: form.priority === "" ? 50 : Number(form.priority),
    stackable: form.stackable,
    stackGroup: form.stackable && form.stackGroup.trim() ? form.stackGroup.trim() : null,
    globalUsageLimit: numOrNull(form.globalUsageLimit),
    // Own budget only when the offer is not in a shared budget.
    budget: form.campaignId ? null : numOrNull(form.budget),
    perCustomerLimit: numOrNull(lockedPerCustomerLimit(form)?.value ?? form.perCustomerLimit),
    perDayLimit: showsPeriodLimits(bt) ? numOrNull(form.perDayLimit) : null,
    perWeekLimit: showsPeriodLimits(bt) ? numOrNull(form.perWeekLimit) : null,
    minSubtotal: numOrNull(form.minSubtotal),
    maxSubtotal: numOrNull(form.maxSubtotal),
    minQuantity: numOrNull(form.minQuantity),
    repricingPolicy: form.repricingPolicy,
    conditions: form.conditions.map(serializeCondition),
    // Full-list semantics on update: codes missing from this list are removed/deactivated.
    couponCodes: form.couponCodes.map((c) => ({
      code: c.code,
      codeType: c.codeType || "shared",
      // Always sent, so clearing a code's limit clears it (an omitted field keeps the stored one).
      usageLimit: c.usageLimit == null || c.usageLimit === "" ? null : Number(c.usageLimit),
    })),
  };
}

/**
 * Returns the first validation error for a wizard step, or null.
 * `zonesCurrency`: promotionZonesCurrency for the form; `currencySymbol`: the promotion
 * currency's symbol, for messages that name an amount.
 */
/** Today and the time now in the UK ('YYYY-MM-DD', 'HH:MM'): promotion days and times are UK. */
export function ukNow(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(now);
  const get = (t) => parts.find((x) => x.type === t)?.value;
  return { day: `${get("year")}-${get("month")}-${get("day")}`, time: `${get("hour")}:${get("minute")}` };
}

/**
 * The first problem on a step, or null.
 * ctx.serviceOf(itemId): the item's service (items must be in the chosen services);
 * ctx.nameOf(itemId): its name for the message; ctx.now: for "end date has passed".
 * form.taken: { orders, budgetMinor } already used by this promotion (edit), so limits
 * and budget can't go below them.
 */
export function validateStep(step, form, priceOf, { zonesCurrency = "", currencySymbol = "", serviceOf = null, nameOf = null, now = new Date() } = {}) {
  const mode = effectiveMode(form);
  const bt = form.benefitType;
  switch (step) {
    case 0: {
      if (!form.name.trim()) return "Promotion name is required";
      if (bt === "bundle") {
        const err = validateDeals(form.deals, priceOf, currencySymbol);
        if (err) return err;
      } else if (needsValue(bt)) {
        const v = Number(form.discountValue);
        if (form.discountValue === "" || !Number.isFinite(v) || v <= 0) {
          return bt === "fixed_price" ? "Basket price must be greater than 0" : "Discount value must be greater than 0";
        }
        if (mode === "percent" && v > 100) return "Percentage cannot exceed 100%";
      }
      // Without a ceiling a £300 basket sold for £15 gives £285 off.
      if (bt === "fixed_price") {
        const max = Number(form.maxSubtotal);
        if (form.maxSubtotal === "" || !Number.isFinite(max) || max <= 0) {
          return "Fixed price needs “Only for baskets up to”, so a large basket cannot be sold at this price";
        }
        if (max <= Number(form.discountValue)) return "“Only for baskets up to” must be more than the fixed price";
      }
      if (bt === "first_x_orders_discount" && !isPosInt(form.firstOrders)) return "First N orders must be a whole number of 1 or more";
      if (showsCap(form) && form.maxDiscountCap !== "" && !(Number(form.maxDiscountCap) > 0)) return "Max discount cap must be greater than 0";
      if (ITEM_SCOPE_TYPES.includes(bt) && bt !== "bundle" && form.targetType !== "all" && !form.targetIds.length) return "Select at least one target";
      // Items limited to services: each chosen item must be cleaned in one of them.
      const onlyServices = (form.keptConfig?.onlyServiceIds || []).map(String);
      if (bt === "item_discount" && form.targetType === "subCategory" && onlyServices.length && serviceOf) {
        const outside = form.targetIds.filter((id) => {
          const svc = serviceOf(id);
          return svc != null && !onlyServices.includes(String(svc));
        });
        if (outside.length) {
          const names = outside.map((id) => (nameOf && nameOf(id)) || `#${id}`).join(", ");
          return `${names} ${outside.length === 1 ? "is" : "are"} not in the chosen service(s): remove ${outside.length === 1 ? "it" : "them"} or add ${outside.length === 1 ? "its" : "their"} service`;
        }
      }
      return null;
    }
    case 1: {
      if (form.zoneScopeMode !== "all" && !form.zoneIds.length) return "Select at least one zone";
      if (!promotionCurrency(form, zonesCurrency)) {
        return "Choose the promotion's currency: the zones it applies to do not share one";
      }
      if (!/^[A-Z]{3}$/.test(promotionCurrency(form, zonesCurrency))) return "Currency must be a 3-letter ISO code (e.g. GBP)";
      for (const zo of form.zoneOverrides.filter((o) => overrideAllowed(form, o.zoneId))) {
        if (zo.discountValue !== "" && bt !== "bundle") {
          const v = Number(zo.discountValue);
          if (!(v > 0)) return "Zone override value must be greater than 0";
          if (mode === "percent" && v > 100) return "Zone override percentage cannot exceed 100%";
        }
        if (zo.maxDiscountCap !== "" && !(Number(zo.maxDiscountCap) > 0)) return "Zone override cap must be greater than 0";
        if (zo.minSubtotal !== "" && !(Number(zo.minSubtotal) >= 0)) return "Zone override minimum subtotal cannot be negative";
      }
      return null;
    }
    case 2: {
      // Who: a promotion that needs a code must have one.
      if (form.activationType === "coupon_required" && !form.couponCodes.length) return "Add at least one code, or choose Automatic";
      if (form.activationType === "coupon_required") {
        const codesErr = codeLimitsProblem(form.couponCodes, form.codeLimitMode || codeLimitModeOf(form.couponCodes));
        if (codesErr) return codesErr;
      }
      for (const c of form.conditions) {
        const err = conditionError(c);
        if (err) return err;
        const covered = conditionHidden(c.conditionType, bt);
        if (covered?.mustRemove) return `Remove the "${CONDITION_DEFS[c.conditionType]?.label || c.conditionType}" condition: ${covered.reason}`;
      }
      return null;
    }
    case 3: {
      const ints = [
        ["globalUsageLimit", "Total Uses"], ["minQuantity", "Minimum quantity"],
        ...(lockedPerCustomerLimit(form) ? [] : [["perCustomerLimit", "Uses per customer"]]),
        ...(showsPeriodLimits(bt) ? [["perDayLimit", "Per-customer daily limit"], ["perWeekLimit", "Per-customer weekly limit"]] : []),
      ];
      for (const [k, label] of ints) {
        if (form[k] !== "" && !isPosInt(form[k])) return `${label} must be a whole number of 1 or more (blank = unlimited)`;
      }
      if (!form.campaignId && form.budget !== "" && !(Number(form.budget) > 0)) return "Budget must be more than 0 (blank = no limit)";
      const perCustomer = lockedPerCustomerLimit(form)?.value ?? form.perCustomerLimit;
      if (perCustomer !== "" && perCustomer != null && form.globalUsageLimit !== "" && Number(perCustomer) > Number(form.globalUsageLimit)) {
        return `Uses per customer (${perCustomer}) can't be more than Total Uses (${form.globalUsageLimit})`;
      }
      const takenOrders = Number(form.taken?.orders || 0);
      if (form.globalUsageLimit !== "" && takenOrders && Number(form.globalUsageLimit) < takenOrders) {
        return `${takenOrders} orders already have this promotion, so Total Uses can't be lower than ${takenOrders}`;
      }
      const takenMinor = Number(form.taken?.budgetMinor || 0);
      if (!form.campaignId && form.budget !== "" && takenMinor && Math.round(Number(form.budget) * 100) < takenMinor) {
        return `${currencySymbol}${(takenMinor / 100).toFixed(2)} of the budget is already given away or held by booked orders, so the budget can't be lower than that`;
      }
      if (form.minSubtotal !== "" && !(Number(form.minSubtotal) >= 0)) return "Minimum subtotal cannot be negative";
      if (form.maxSubtotal !== "" && !(Number(form.maxSubtotal) > 0)) return "Maximum subtotal must be greater than 0";
      if (form.minSubtotal !== "" && form.maxSubtotal !== "" && Number(form.maxSubtotal) < Number(form.minSubtotal)) {
        return "Maximum subtotal must be at least the minimum subtotal";
      }
      if (form.priority !== "" && !Number.isInteger(Number(form.priority))) return "Priority must be a whole number";
      return null;
    }
    case 4: {
      if (form.startTime && !TIME_24.test(form.startTime)) return "Start time: use 24-hour time, e.g. 09:00";
      if (form.endTime && !TIME_24.test(form.endTime)) return "End time: use 24-hour time, e.g. 18:30";
      if (form.startDate && form.endDate && form.endDate < form.startDate) return "End date must be after the start date";
      if (form.startDate && form.endDate === form.startDate && (form.endTime || "23:59") <= (form.startTime || "00:00")) return "The end time must be after the start time";
      if (Boolean(form.recurringStartTime) !== Boolean(form.recurringEndTime)) return "Repeat window: choose both From and To, or leave both empty";
      if (form.recurringStartTime && form.recurringStartTime === form.recurringEndTime) return "Repeat window: From and To can't be the same time";
      if (form.endDate) {
        const uk = ukNow(now);
        if (form.endDate < uk.day || (form.endDate === uk.day && (form.endTime || "23:59") <= uk.time)) {
          return "The end date has passed: choose a later end date, or leave it empty";
        }
      }
      return null;
    }
    default:
      return null;
  }
}

export const STEPS = ["Benefit", "Geography", "Audience", "Limits", "Schedule", "Review"];
