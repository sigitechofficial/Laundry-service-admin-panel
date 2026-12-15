/**
 * Create promotion (the one-page form), without React: its defaults, checks and the payload
 * it saves — also the preset "More options" opens the full form with. Shared with the tests.
 */
import dayjs from "dayjs";
import { TIME_24, dateWithTime } from "./promotionTime.js";
import { dealsToConfig, newDeal, validateDeals } from "./promotionDeals.js";
import { codesProblem, parseCodes } from "./promotionCodes.js";
import { promotionCurrency } from "./promotionForm.js";

export const num = (v) => (v === "" || v == null ? null : Number(v));

// "On what?" → promotion type and what it targets.
export const ON_TYPE = {
  order: { benefitType: "basket_discount", targetType: "basket" },
  service: { benefitType: "service_discount", targetType: "service" },
  item: { benefitType: "item_discount", targetType: "subCategory" },
};

export const INITIAL = () => ({
  name: "",
  on: "order",
  targetIds: [],
  what: "percent",
  value: "",
  // Specific items: the services they are picked from (the item list shows only these).
  itemServiceIds: [],
  // £ off services / items: "once" = that amount in total, shared by their pieces;
  // "each" = off every piece.
  amountApplies: "once",
  // Services / items: are the add-ons on those garments discounted too?
  addOns: "exclude",
  deals: [newDeal()],
  maxOff: "",
  minOrder: "",
  needs: false,
  needServiceIds: [],
  needItemIds: [],
  who: "everyone",
  // One or more codes, separated by commas, spaces or new lines.
  code: "",
  // How the codes are counted: "shared" = all together towards Total orders;
  // "each" = every code its own limit (codeLimit).
  codeLimitMode: "shared",
  codeLimit: "",
  startDate: dayjs().format("YYYY-MM-DD"),
  startTime: "",
  endDate: "",
  endTime: "",
  perCustomer: "1",
  totalUses: "",
  budget: "",
  // ISO code chosen by the admin; "" = the currency every active zone shares (the offer is
  // for all zones). Asked for only when the zones do not share one.
  currency: "",
});

/**
 * First problem with the answers, or null. `zonesCurrency`: the currency every active zone
 * shares ('' when they do not); `currencySymbol`: the offer currency's symbol, for messages.
 */
export function validate(f, priceOf, { zonesCurrency = "", currencySymbol = "" } = {}) {
  if (!f.name.trim()) return "Give the promotion a name";
  if (f.what === "bulk") {
    const err = validateDeals(f.deals, priceOf, currencySymbol);
    if (err) return err;
  } else {
    if (f.on === "item" && !f.itemServiceIds.length) return "Choose the service first, then its items";
    if (f.on !== "order" && !f.targetIds.length) return f.on === "item" ? "Choose at least one item" : "Choose at least one service";
    if (f.on === "order" && f.needs && !f.needServiceIds.length) return "Choose what the order must include, or untick “Only if the order includes…”";
    const v = num(f.value);
    if (!v || v <= 0) return f.what === "percent" ? "Enter the % off" : "Enter the amount off";
    if (f.what === "percent" && v > 100) return "% off can't be more than 100";
    if (capApplies(f) && num(f.maxOff) != null && !(num(f.maxOff) > 0)) return "“Up to” must be more than 0, or left empty";
  }
  if (f.who === "code") {
    const parsed = parseCodes(f.code);
    // A code typed twice is simply saved once; only codes that are not valid stop it.
    if (parsed.invalid.length) return codesProblem({ ...parsed, repeated: [] });
    if (!parsed.codes.length) return "Enter a code: 3–30 letters or numbers";
    if (f.codeLimitMode === "each") {
      const n = num(f.codeLimit);
      if (n == null) return parsed.codes.length > 1 ? "Enter how many times each code can be used" : "Enter how many times the code can be used";
      if (!(Number.isInteger(n) && n >= 1)) return "Uses per code must be a whole number of 1 or more";
    }
  }
  if (f.startTime && !TIME_24.test(f.startTime)) return "Start time: use 24-hour time, e.g. 09:00";
  if (f.endTime && !TIME_24.test(f.endTime)) return "End time: use 24-hour time, e.g. 18:30";
  if (f.endDate && f.startDate && f.endDate < f.startDate) return "The end date is before the start date";
  if (f.endDate && f.endDate === f.startDate && (f.endTime || "23:59") <= (f.startTime || "00:00")) return "The end time must be after the start time";
  if (num(f.budget) != null && num(f.budget) <= 0) return "Budget must be more than 0, or left empty";
  if (!promotionCurrency(f, zonesCurrency)) return "Choose the offer's currency: your zones do not share one";
  if (num(f.totalUses) != null && !(Number.isInteger(num(f.totalUses)) && num(f.totalUses) >= 1)) return "Total orders must be a whole number";
  if (num(f.perCustomer) != null && !(Number.isInteger(num(f.perCustomer)) && num(f.perCustomer) >= 1)) return "Uses per customer must be a whole number";
  if (num(f.perCustomer) != null && num(f.totalUses) != null && num(f.perCustomer) > num(f.totalUses)) {
    return `Uses per customer (${num(f.perCustomer)}) can't be more than Total orders (${num(f.totalUses)})`;
  }
  return null;
}

/** "Up to" (most off one order): for % off, and for an amount taken off every piece. */
export const capApplies = (f) => f.what === "percent" || (f.on !== "order" && f.what === "amount" && f.amountApplies === "each");

/** Services / items (not bulk): what benefitConfig carries for them, else null. */
export function itemOfferConfig(f) {
  if (f.on === "order" || f.what === "bulk") return null;
  return {
    addOns: f.addOns === "include" ? "include" : "exclude",
    ...(f.what === "amount" ? { amountApplies: f.amountApplies === "each" ? "each" : "once" } : {}),
    ...(f.on === "item" && f.itemServiceIds.length ? { onlyServiceIds: f.itemServiceIds.map(Number) } : {}),
  };
}

/** Quick answers → the full promotion payload (and the full form's preset for "More options"). */
export function quickOfferToPreset(f) {
  const bulk = f.what === "bulk";
  const first = f.deals[0] || newDeal();
  return {
    name: f.name.trim(),
    currency: f.currency,
    ...ON_TYPE[f.on],
    // Bulk: the offer's items are every deal's items; the first deal fills the single-deal fields.
    ...(bulk ? { benefitType: "bundle", bundleQuantity: first.qty, deals: f.deals } : {}),
    targetIds: f.on === "order" ? [] : bulk ? [...new Set(f.deals.flatMap((d) => d.itemIds))] : f.targetIds,
    discountMode: bulk ? "amount" : f.what,
    discountValue: bulk ? first.price : f.value,
    maxDiscountCap: capApplies(f) ? f.maxOff : "",
    // The full form edits these as its own fields; onlyServiceIds is kept as it is.
    amountApplies: f.amountApplies,
    addOns: f.addOns,
    keptConfig: f.on === "item" && f.what !== "bulk" && f.itemServiceIds.length ? { onlyServiceIds: f.itemServiceIds.map(Number) } : {},
    minSubtotal: bulk ? "" : f.minOrder,
    activationType: f.who === "code" ? "coupon_required" : "automatic",
    visibility: f.who === "code" ? "private_code" : "public",
    couponCodes: f.who === "code"
      ? parseCodes(f.code).codes.map((code) => ({
        code,
        codeType: "shared",
        ...(f.codeLimitMode === "each" && num(f.codeLimit) ? { usageLimit: num(f.codeLimit) } : {}),
      }))
      : [],
    codeLimitMode: f.who === "code" ? f.codeLimitMode : "shared",
    conditions: [
      ...(f.who === "first" ? [{ conditionType: "FIRST_ORDER", operator: "equals", value: true, logicGroup: "ALL" }] : []),
      // "Only if the order includes…": the chosen items, or else anything from the chosen services.
      ...(f.on === "order" && f.needs && f.needItemIds.length
        ? [{ conditionType: "PRODUCT", operator: "in", value: f.needItemIds.map(Number), logicGroup: "ALL" }]
        : f.on === "order" && f.needs && f.needServiceIds.length
          ? [{ conditionType: "SERVICE", operator: "in", value: f.needServiceIds.map(Number), logicGroup: "ALL" }]
          : []),
    ],
    startDate: f.startDate,
    startTime: f.startTime,
    endDate: f.endDate,
    endTime: f.endTime,
    perCustomerLimit: f.perCustomer,
    globalUsageLimit: f.totalUses,
    budget: f.budget,
  };
}

/** Answers → the create payload; `zonesCurrency` as in validate (saved when none was chosen). */
export function toPayload(f, { zonesCurrency = "" } = {}) {
  const p = quickOfferToPreset(f);
  // Full-form-only fields: benefitConfig (itemOfferConfig) carries them here.
  const { bundleQuantity, deals, amountApplies: _applies, addOns: _addOns, keptConfig: _kept, codeLimitMode: _codeMode, ...rest } = p;
  return {
    ...rest,
    currency: promotionCurrency(f, zonesCurrency) || null,
    benefitConfig: f.what === "bulk"
      ? {
        bundleQuantity: num(bundleQuantity),
        deals: dealsToConfig(deals),
      }
      : itemOfferConfig(f),
    discountValue: num(p.discountValue),
    maxDiscountCap: num(p.maxDiscountCap),
    minSubtotal: num(p.minSubtotal),
    targetIds: p.targetIds.length ? p.targetIds.map(Number) : null,
    zoneScopeMode: "all",
    stackable: false,
    priority: 50,
    repricingPolicy: "recalculate",
    perCustomerLimit: num(p.perCustomerLimit),
    globalUsageLimit: num(p.globalUsageLimit),
    // UK time: date only = whole day; with a time = that minute.
    startDate: dateWithTime(p.startDate, p.startTime),
    endDate: dateWithTime(p.endDate, p.endTime),
    startTime: undefined,
    endTime: undefined,
    budget: num(p.budget),
  };
}
