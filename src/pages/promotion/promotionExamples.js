/**
 * Worked examples for offers: a sample order, what each line costs and what the offer takes
 * off it. Same rules and rounding (pence, largest remainder) as the server
 * (services/promotions/benefitHandlers.js), so what the admin reads is what customers get.
 * No React here: shared by Create promotion, the full form, the "How it works" tab and tests.
 */

const toMinor = (n) => Math.round((Number(n) || 0) * 100);
const percentOfMinor = (minor, pct) => Math.round((minor * (Number(pct) || 0)) / 100);

/** Split totalMinor over weights; shares add up to the total and never pass their weight. */
export function allocateMinor(totalMinor, weights) {
  const w = weights.map((x) => Math.max(0, Math.round(Number(x) || 0)));
  const sum = w.reduce((s, x) => s + x, 0);
  const total = Math.max(0, Math.min(Math.round(Number(totalMinor) || 0), sum));
  if (sum <= 0 || total <= 0) return w.map(() => 0);
  const exact = w.map((x) => (x * total) / sum);
  const shares = exact.map(Math.floor);
  let left = total - shares.reduce((s, x) => s + x, 0);
  const order = exact.map((x, i) => ({ i, f: x - Math.floor(x) })).sort((a, b) => b.f - a.f || a.i - b.i);
  for (const { i } of order) {
    if (left <= 0) break;
    if (shares[i] < w[i]) { shares[i] += 1; left -= 1; }
  }
  return shares;
}

/**
 * @typedef {object} ExampleOffer
 * @property {'order'|'service'|'item'} on      whole order, chosen services or chosen items
 * @property {'percent'|'amount'} mode
 * @property {number} value                     % or amount
 * @property {number|null} [cap]                "Up to": most it takes off one order
 * @property {number|null} [min]                spend needed (offer items only, for services/items)
 * @property {'once'|'each'} [amountApplies]    £ on services/items: once in total, or every piece
 * @property {'include'|'exclude'} [addOns]     services/items: add-ons on those garments too?
 *
 * @typedef {object} ExampleLine
 * @property {string} name
 * @property {number} qty
 * @property {number} price                     each
 * @property {boolean} [inOffer]                a garment the offer is for
 * @property {number} [addOnOf]                 index of the garment this add-on is on
 */

/** Does the offer cover this line? (an add-on follows its garment when add-ons are included) */
export function lineCovered(offer, line, lines) {
  if (offer.on === "order") return true;
  if (line.addOnOf != null) return offer.addOns === "include" && Boolean(lines[line.addOnOf]?.inOffer);
  return Boolean(line.inOffer);
}

/**
 * What the offer takes off each line of `lines`.
 * @returns {{ rows: Array<ExampleLine & { totalMinor:number, offMinor:number, covered:boolean }>,
 *   subtotalMinor:number, offerItemsMinor:number, discountMinor:number, payMinor:number,
 *   belowMin:boolean, capped:boolean }}
 */
export function workedExample(offer, lines) {
  const rows = lines.map((l) => ({ ...l, totalMinor: toMinor(l.price) * Math.max(1, Math.round(l.qty) || 1), offMinor: 0 }));
  rows.forEach((r) => { r.covered = lineCovered(offer, r, lines); });
  const subtotalMinor = rows.reduce((s, r) => s + r.totalMinor, 0);
  const offerItemsMinor = rows.filter((r) => r.covered).reduce((s, r) => s + r.totalMinor, 0);
  const capMinor = Number(offer.cap) > 0 ? toMinor(offer.cap) : null;
  const value = Number(offer.value) || 0;
  // Whole-order offers measure the whole laundry; service / item offers only their own items.
  const measured = offer.on === "order" ? subtotalMinor : offerItemsMinor;
  const belowMin = Number(offer.min) > 0 && measured < toMinor(offer.min);
  let capped = false;
  if (!belowMin && value > 0) {
    const weights = rows.map((r) => (r.covered ? r.totalMinor : 0));
    let off;
    if (offer.on === "order") {
      let saving = offer.mode === "percent" ? percentOfMinor(subtotalMinor, value) : toMinor(value);
      if (offer.mode === "percent" && capMinor != null && saving > capMinor) { saving = capMinor; capped = true; }
      off = allocateMinor(Math.min(saving, subtotalMinor), weights);
    } else if (offer.mode === "amount" && offer.amountApplies === "once") {
      off = allocateMinor(Math.min(toMinor(value), offerItemsMinor), weights);
    } else {
      off = rows.map((r) => {
        if (!r.covered) return 0;
        const want = offer.mode === "percent" ? percentOfMinor(r.totalMinor, value) : toMinor(value) * r.qty;
        return Math.max(0, Math.min(want, r.totalMinor));
      });
      const total = off.reduce((s, x) => s + x, 0);
      if (capMinor != null && total > capMinor) { off = allocateMinor(capMinor, off); capped = true; }
    }
    off.forEach((x, i) => { rows[i].offMinor = x; });
  }
  const discountMinor = rows.reduce((s, r) => s + r.offMinor, 0);
  return { rows, subtotalMinor, offerItemsMinor, discountMinor, payMinor: subtotalMinor - discountMinor, belowMin, capped };
}

/**
 * A sample order for an offer: two garments the offer is for (one with an add-on) and one it
 * is not for. `inOffer` / `notInOffer`: [{ name, price }] from the catalog (real names and
 * prices when the admin has chosen some); placeholders fill the gaps.
 */
export function sampleOrder({ on, inOffer = [], notInOffer = [] } = {}) {
  const priced = (list) => list.filter((x) => x && x.name && Number(x.price) > 0);
  const a = priced(inOffer);
  const b = priced(notInOffer);
  const first = a[0] || { name: on === "item" ? "Shirt" : "Suit", price: on === "item" ? 4 : 15 };
  const second = a[1] || (on === "item" ? null : { name: "Shirt", price: 4 });
  const other = b[0] || { name: on === "service" ? "Towel (another service)" : "Towel", price: 2.5 };
  const lines = [{ name: first.name, qty: on === "item" ? 3 : 1, price: Number(first.price), inOffer: true }];
  lines.push({ name: "Stain removal (add-on)", qty: 1, price: 3, addOnOf: 0 });
  if (second) lines.push({ name: second.name, qty: 3, price: Number(second.price), inOffer: true });
  if (on !== "order") lines.push({ name: other.name, qty: 2, price: Number(other.price), inOffer: false });
  return lines;
}

const fmt = (minor, sym) => `${sym || ""}${(minor / 100).toFixed(2)}`;

/** One sentence: "Customer pays £15.00 instead of £35.00 (saves £20.00)." */
export function exampleSentence(result, sym = "") {
  if (result.belowMin) return `No discount: the ${fmt(result.offerItemsMinor || result.subtotalMinor, sym)} spend is under the minimum.`;
  if (!result.discountMinor) return "No discount on this order.";
  return `Customer pays ${fmt(result.payMinor, sym)} instead of ${fmt(result.subtotalMinor, sym)} (saves ${fmt(result.discountMinor, sym)}${result.capped ? ", stopped by the “Up to” limit" : ""}).`;
}

export { fmt as formatMinor };

/**
 * Sample order from the admin's own catalog: up to two priced items of the offer (the chosen
 * items, else items of the chosen services) and one priced item outside it.
 * `items`: catalog items ({ value, label, price, serviceId, serviceLabel }).
 */
export function catalogSampleOrder({ on, items = [], itemIds = [], serviceIds = [] }) {
  const chosen = new Set(itemIds.map(String));
  const services = new Set(serviceIds.map(String));
  const priced = items.filter((o) => Number(o.price) > 0);
  const inOfferItems = on === "item" ? priced.filter((o) => chosen.has(String(o.value)))
    : on === "service" ? priced.filter((o) => o.serviceId && services.has(String(o.serviceId)))
    : [];
  const outside = on === "order" ? null
    : priced.find((o) => o.serviceId && !services.has(String(o.serviceId)) && !chosen.has(String(o.value)))
      || (on === "item" ? priced.find((o) => !chosen.has(String(o.value))) : null);
  return sampleOrder({
    on,
    inOffer: inOfferItems.slice(0, 2).map((o) => ({ name: o.label, price: Number(o.price) })),
    notInOffer: outside ? [{ name: `${outside.label}${outside.serviceLabel ? ` (${outside.serviceLabel})` : ""}`, price: Number(outside.price) }] : [],
  });
}
