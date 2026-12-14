import { useMemo } from "react";
import { exampleSentence, formatMinor, workedExample } from "./promotionExamples.js";
import "./quickOffer.css";

/**
 * "Worked example" table (one sample order through the offer) and the "How it works" page of
 * examples. Every number comes from promotionExamples.js, which follows the server's rules.
 */

export function WorkedExample({ offer, lines, currencySymbol = "", title = "Worked example" }) {
  const result = useMemo(() => workedExample(offer, lines), [offer, lines]);
  const m = (minor) => formatMinor(minor, currencySymbol);
  return (
    <div className="qo-ex">
      {title ? <div className="qo-ex__t">{title}</div> : null}
      <div className="qo-ex__scroll">
        <table className="qo-ex__table">
          <thead>
            <tr><th>On the order</th><th className="num">Price</th><th className="num">Discount</th></tr>
          </thead>
          <tbody>
            {result.rows.map((r, i) => (
              <tr key={i} className={r.covered ? "" : "is-out"}>
                <td>
                  {r.addOnOf != null ? <span className="qo-ex__sub">↳ </span> : null}
                  {r.qty} × {r.name} <span className="qo-ex__each">@ {m(Math.round(r.price * 100))}</span>
                  {!r.covered ? <span className="qo-ex__tag">not in offer</span> : null}
                </td>
                <td className="num">{m(r.totalMinor)}</td>
                <td className="num">{r.offMinor ? `−${m(r.offMinor)}` : "—"}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr><td>Laundry total</td><td className="num">{m(result.subtotalMinor)}</td><td className="num">{result.discountMinor ? `−${m(result.discountMinor)}` : "—"}</td></tr>
            <tr className="is-pay"><td>Customer pays</td><td className="num" colSpan={2}>{m(result.payMinor)}</td></tr>
          </tfoot>
        </table>
      </div>
      <p className="qo-ex__s">{exampleSentence(result, currencySymbol)}</p>
    </div>
  );
}

// One sample order for the page: Dry Clean suit with an add-on, Dry Clean shirts, Laundry towels.
const ORDER = [
  { name: "Suit (Dry Clean)", qty: 1, price: 15, inOffer: true },
  { name: "Stain removal (add-on)", qty: 1, price: 3, addOnOf: 0 },
  { name: "Shirt (Dry Clean)", qty: 3, price: 4, inOffer: true },
  { name: "Towel (Laundry)", qty: 2, price: 2.5, inOffer: false },
];
const SHIRTS_ONLY = [
  { name: "Suit (Dry Clean)", qty: 1, price: 15, inOffer: false },
  { name: "Stain removal (add-on)", qty: 1, price: 3, addOnOf: 0 },
  { name: "Shirt (Dry Clean)", qty: 3, price: 4, inOffer: true },
  { name: "Hanger (add-on)", qty: 3, price: 0.5, addOnOf: 2 },
  { name: "Towel (Laundry)", qty: 2, price: 2.5, inOffer: false },
];

const CASES = (sym) => [
  {
    id: "order-percent",
    title: "Whole order · % off",
    set: `10% off, up to ${sym}3, when the laundry is over ${sym}20`,
    note: "Taken off every line, add-ons included. “Up to” stops a big order getting a big discount.",
    offer: { on: "order", mode: "percent", value: 10, cap: 3, min: 20 },
    lines: ORDER,
  },
  {
    id: "order-amount",
    title: "Whole order · amount off",
    set: `${sym}5 off the order`,
    note: "Shared over the lines. It never takes the order below zero.",
    offer: { on: "order", mode: "amount", value: 5 },
    lines: ORDER,
  },
  {
    id: "service-once",
    title: `Specific service · ${sym}20 once`,
    set: `${sym}20 off Dry Clean · “Once on the order”`,
    note: `${sym}20 in total, shared by all the Dry Clean pieces. Laundry items are not touched. If the Dry Clean pieces cost less than ${sym}20, the discount is what they cost.`,
    offer: { on: "service", mode: "amount", value: 20, amountApplies: "once", addOns: "exclude" },
    lines: ORDER,
  },
  {
    id: "service-each",
    title: `Specific service · ${sym}2 on every piece`,
    set: `${sym}2 off Dry Clean · “On every piece” · up to ${sym}6`,
    note: `${sym}2 for each Dry Clean piece (4 pieces = ${sym}8), stopped at ${sym}6 by “Up to”. A piece never goes below zero. This was the old behaviour: ${sym}20 “on every piece” takes the whole price off cheaper pieces.`,
    offer: { on: "service", mode: "amount", value: 2, amountApplies: "each", cap: 6, addOns: "exclude" },
    lines: ORDER,
  },
  {
    id: "service-percent-addons",
    title: "Specific service · % off with add-ons",
    set: "20% off Dry Clean · Add-ons: included",
    note: "The stain removal on the Dry Clean suit gets 20% off too. With “not included” only the suit and shirts would.",
    offer: { on: "service", mode: "percent", value: 20, addOns: "include" },
    lines: ORDER,
  },
  {
    id: "items",
    title: "Specific items · chosen service first",
    set: "50% off Shirt (Dry Clean) · Add-ons: included",
    note: "Pick the service, then its items. Only shirts and the hangers on them are discounted; the suit's add-on is not, because the suit is not in the offer.",
    offer: { on: "item", mode: "percent", value: 50, addOns: "include" },
    lines: SHIRTS_ONLY,
  },
  {
    id: "service-min",
    title: "Minimum spend on a service offer",
    set: `10% off Dry Clean when Dry Clean is over ${sym}40`,
    note: `For service and item offers the minimum counts only those items (here ${sym}27 of Dry Clean), not the whole order, so no discount.`,
    offer: { on: "service", mode: "percent", value: 10, min: 40, addOns: "exclude" },
    lines: ORDER,
  },
];

const RULES = (sym) => [
  ["When is it worked out?", "At checkout the customer sees the offer. The final discount is worked out on the shop's invoice from what is actually cleaned. If items are added, removed or returned uncleaned, it is worked out again."],
  ["Service fee", "Never discounted. “Laundry total” means the services and add-ons only."],
  ["Never below zero", `No line, and no order, goes below ${sym}0. A ${sym}20 offer on a ${sym}12 order gives ${sym}12.`],
  ["One offer per order", "Offers made here do not combine. When several fit an order, the customer gets the one that saves them most; the others are not added. Offers that combine can be made with More options."],
  ["% or amount", `% off is taken from each line it covers. An amount on a whole order is shared over every line. An amount on services or items is either once in total (shared) or on every piece.`],
  ["Add-ons", "Whole-order offers always include add-ons. Service and item offers include them only when you choose “Add-ons: included”; then an add-on is discounted only when the garment it is on is in the offer."],
  ["Bulk price", `Every full group costs the deal price (10 shirts for ${sym}30); pieces left over pay the normal price. The cheapest pieces are grouped first.`],
  ["Who and how often", "Everyone, a code, or a new customer's first order. Uses per customer, total orders and the budget stop the offer when reached. Orders booked while the offer was on keep it."],
];

export default function PromotionHelp({ currencySymbol = "£" }) {
  const sym = currencySymbol || "";
  return (
    <div className="qo-help">
      <p className="qo-note">
        Each example uses the same order: a Dry Clean suit ({sym}15) with stain removal ({sym}3), 3 Dry Clean shirts ({sym}4 each)
        and 2 Laundry towels ({sym}2.50 each). Laundry total {sym}35.
      </p>
      {CASES(sym).map((c) => (
        <section key={c.id} className="qo-help__case">
          <h5 className="qo-help__t">{c.title}</h5>
          <div className="qo-help__set">Settings: {c.set}</div>
          <WorkedExample offer={c.offer} lines={c.lines} currencySymbol={sym} title="" />
          <p className="qo-note">{c.note}</p>
        </section>
      ))}
      <section className="qo-help__case">
        <h5 className="qo-help__t">Rules for every offer</h5>
        <dl className="qo-help__rules">
          {RULES(sym).map(([k, v]) => (
            <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
          ))}
        </dl>
      </section>
    </div>
  );
}
