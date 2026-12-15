/**
 * Live offer edit (name, end date, limits, budget): a message per field, and what will
 * change, in words. Same rules as the API (updateLiveOffer), checked as the admin types.
 */
import { TIME_24 } from "./promotionTime.js";
import { ukNow } from "./promotionForm.js";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** '2026-12-31' → '31 Dec 2026'. */
const dayText = (d) => {
  const [y, m, day] = String(d).split("-").map(Number);
  return y && m && day ? `${day} ${MONTHS[m - 1]} ${y}` : String(d);
};
const isWhole = (v) => Number.isInteger(Number(v)) && Number(v) >= 1;
const blank = (v) => v === "" || v == null;

/**
 * @param {object} f fields: name, endDate, endTime, globalUsageLimit, perCustomerLimit, budget
 * @param {object} offer what it has now: startDay, taken (orders), takenBudgetMinor, sharedBudgetName, currencySymbol
 * @returns {Record<string, string>} field → message (empty when all is fine)
 */
export function liveEditErrors(f, offer, now = new Date()) {
  const e = {};
  const sym = offer.currencySymbol || "";
  if (!String(f.name || "").trim()) e.name = "Give the promotion a name";
  else if (String(f.name).trim().length > 200) e.name = "At most 200 characters";

  if (f.endTime && !TIME_24.test(f.endTime)) e.endTime = "Use 24-hour time, e.g. 18:30";
  if (f.endDate) {
    const uk = ukNow(now);
    if (offer.startDay && f.endDate < offer.startDay) e.endDate = "Before the start date";
    else if (f.endDate < uk.day || (f.endDate === uk.day && (f.endTime || "23:59") <= uk.time)) {
      e.endDate = "Already passed. To stop the offer now, pause it";
    }
  }

  const taken = Number(offer.taken || 0);
  if (!blank(f.globalUsageLimit)) {
    if (!isWhole(f.globalUsageLimit)) e.globalUsageLimit = "A whole number of 1 or more, or empty";
    else if (Number(f.globalUsageLimit) < taken) e.globalUsageLimit = `${taken} orders already have it, so not lower than ${taken}`;
  }
  if (!blank(f.perCustomerLimit)) {
    if (!isWhole(f.perCustomerLimit)) e.perCustomerLimit = "A whole number of 1 or more, or empty";
    else if (!blank(f.globalUsageLimit) && isWhole(f.globalUsageLimit) && Number(f.perCustomerLimit) > Number(f.globalUsageLimit)) {
      e.perCustomerLimit = `Can't be more than Total orders (${f.globalUsageLimit})`;
    }
  }
  if (!offer.sharedBudgetName && !blank(f.budget)) {
    const minor = Math.round(Number(f.budget) * 100);
    const takenMinor = Number(offer.takenBudgetMinor || 0);
    if (!(Number(f.budget) > 0)) e.budget = "More than 0, or empty for no limit";
    else if (minor < takenMinor) e.budget = `${sym}${(takenMinor / 100).toFixed(2)} is already given away or held, so not lower than that`;
  }
  return e;
}

/** "Total orders: 6 → 10" for each field the admin changed. */
export function liveEditChanges(f, offer) {
  const sym = offer.currencySymbol || "";
  const show = {
    name: (v) => (v ? `“${String(v).trim()}”` : "—"),
    end: (d, t) => (d ? `${dayText(d)}, ${t || "23:59"}` : "no end date"),
    count: (v) => (blank(v) ? "no limit" : String(Number(v))),
    money: (v) => (blank(v) ? "no limit" : `${sym}${Number(v).toFixed(2)}`),
  };
  const out = [];
  if (String(f.name || "").trim() !== String(offer.name || "").trim()) out.push(`Name: ${show.name(offer.name)} → ${show.name(f.name)}`);
  const endBefore = show.end(offer.endDate, offer.endTime);
  const endAfter = show.end(f.endDate, f.endTime);
  if (endBefore !== endAfter) out.push(`Ends: ${endBefore} → ${endAfter}`);
  if (show.count(offer.globalUsageLimit) !== show.count(f.globalUsageLimit)) out.push(`Total orders: ${show.count(offer.globalUsageLimit)} → ${show.count(f.globalUsageLimit)}`);
  if (show.count(offer.perCustomerLimit) !== show.count(f.perCustomerLimit)) out.push(`Uses per customer: ${show.count(offer.perCustomerLimit)} → ${show.count(f.perCustomerLimit)}`);
  if (!offer.sharedBudgetName && show.money(offer.budget) !== show.money(f.budget)) out.push(`Budget: ${show.money(offer.budget)} → ${show.money(f.budget)}`);
  return out;
}
