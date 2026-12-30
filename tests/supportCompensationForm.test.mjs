import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  couponDetails, givenText, initialCompensationForm, kindOptions, newRequestId, payerText,
  toCompensationBody, totalsText, validateCompensationForm,
} from "../src/pages/support-tickets/compensationForm.js";

const money = (v) => `£${Number(v).toFixed(2)}`;
const OPTIONS = {
  ticketId: 5,
  customer: { id: 3, name: "Ann" },
  shop: { userId: 44, name: "Clean Co" },
  order: { bookingId: 9, currencySymbol: "£", refundable: { card: 0, cash: 40, total: 40 } },
  suggestedCouponCode: "SORRY-ABC234",
};
const form = (patch = {}) => ({ ...initialCompensationForm(OPTIONS), note: "Shirt shrank", ...patch });

describe("give compensation form", () => {
  it("starts on customer credit, platform pays, with the suggested code", () => {
    const f = initialCompensationForm(OPTIONS);
    assert.equal(f.recipient, "customer");
    assert.equal(f.kind, "credit");
    assert.equal(f.payer, "platform");
    assert.equal(f.coupon.code, "SORRY-ABC234");
    assert.equal(initialCompensationForm({ shop: OPTIONS.shop }).kind, "shop_credit");
  });

  it("offers refunds only for what the order holds", () => {
    const k = Object.fromEntries(kindOptions("customer", OPTIONS).map((o) => [o.value, o]));
    assert.equal(k.refund_card.disabled, true);
    assert.equal(k.refund_cash.disabled, false);
    assert.match(k.refund_cash.label, /up to £40\.00/);
    assert.ok(kindOptions("customer", { ...OPTIONS, order: null }).find((o) => o.value === "refund_cash").disabled);
    assert.deepEqual(kindOptions("shop", OPTIONS).map((o) => o.value), ["shop_credit"]);
  });

  it("checks the who-pays split", () => {
    assert.equal(validateCompensationForm(form({ amount: "8" }), OPTIONS), null);
    assert.match(validateCompensationForm(form({ amount: "" }), OPTIONS), /amount/);
    assert.match(validateCompensationForm(form({ amount: "8.123" }), OPTIONS), /2 decimals/);
    assert.match(validateCompensationForm(form({ amount: "10", payer: "both", shopShare: "6", platformShare: "3" }), OPTIONS), /add up to 10\.00 \(now 9\.00\)/);
    assert.equal(validateCompensationForm(form({ amount: "0.3", payer: "both", shopShare: "0.1", platformShare: "0.2" }), OPTIONS), null);
    assert.match(validateCompensationForm(form({ amount: "10", payer: "both", shopShare: "10", platformShare: "0" }), OPTIONS), /each more than 0/);
    assert.match(validateCompensationForm(form({ amount: "8", payer: "shop" }), { ...OPTIONS, shop: null }), /only the platform/);
    assert.match(validateCompensationForm(form({ amount: "8", note: "" }), OPTIONS), /short note/);
  });

  it("caps refunds at what can be refunded", () => {
    assert.equal(validateCompensationForm(form({ kind: "refund_cash", amount: "40" }), OPTIONS), null);
    assert.match(validateCompensationForm(form({ kind: "refund_cash", amount: "40.01" }), OPTIONS), /more than the cash/);
    assert.match(validateCompensationForm(form({ kind: "refund_card", amount: "5" }), OPTIONS), /cannot be given/);
  });

  it("checks coupon settings", () => {
    const coupon = (c, extra = {}) => form({ kind: "coupon", coupon: { ...initialCompensationForm(OPTIONS).coupon, value: "20", ...c }, ...extra });
    assert.equal(validateCompensationForm(coupon({}), OPTIONS), null);
    assert.match(validateCompensationForm(coupon({ code: "a b" }), OPTIONS), /3–30/);
    assert.match(validateCompensationForm(coupon({ value: "120" }), OPTIONS), /more than 100/);
    assert.match(validateCompensationForm(coupon({ maxUses: "1", maxOrders: "2" }), OPTIONS), /more orders/);
    assert.match(validateCompensationForm(coupon({}, { payer: "both", shopSharePercent: "100" }), OPTIONS), /1–99/);
    assert.equal(validateCompensationForm(coupon({}, { payer: "both", shopSharePercent: "40" }), OPTIONS), null);
  });

  it("builds the request body", () => {
    assert.deepEqual(toCompensationBody(form({ amount: "10", payer: "both", shopShare: "6", platformShare: "4" })), {
      recipient: "customer", kind: "credit", note: "Shirt shrank", payer: "both", amount: 10, shopShare: 6, platformShare: 4,
    });
    assert.deepEqual(toCompensationBody(form({ recipient: "shop", kind: "shop_credit", amount: "5" })), {
      recipient: "shop", kind: "shop_credit", note: "Shirt shrank", amount: 5,
    });
    const b = toCompensationBody(form({ kind: "coupon", payer: "both", shopSharePercent: "40", coupon: { code: "sorry-x1", discountType: "amount", value: "5", maxDiscount: "3", maxUses: "2", maxOrders: "1", minOrder: "", expiresOn: "2027-01-31" } }));
    assert.deepEqual(b.coupon, { code: "SORRY-X1", discountType: "amount", value: 5, maxDiscount: null, maxUses: 2, maxOrders: 1, minOrder: null, expiresOn: "2027-01-31" });
    assert.equal(b.shopSharePercent, 40);
    assert.notEqual(newRequestId(), newRequestId());
  });

  it("lets only the full amount go back before the order is delivered and paid", () => {
    const why = "A partial refund is possible after the order is delivered and paid.";
    const options = { ...OPTIONS, order: { ...OPTIONS.order, partialBlockedReason: why } };
    const cash = (amount) => form({ kind: "refund_cash", payer: "platform", amount });
    assert.equal(validateCompensationForm(cash("5"), options), why);
    assert.equal(validateCompensationForm(cash("40"), options), null);
    assert.equal(validateCompensationForm(cash("5"), OPTIONS), null);
  });

  it("describes what was given and who paid", () => {
    assert.equal(payerText({ kind: "credit", shopShare: 6, platformShare: 4 }, money), "Shop £6.00 · platform £4.00");
    assert.equal(payerText({ kind: "credit", shopShare: 8, platformShare: 0 }, money), "Shop £8.00");
    assert.equal(payerText({ kind: "shop_credit", shopShare: 0, platformShare: 5 }, money), "Platform £5.00");
    assert.equal(payerText({ kind: "coupon", shopSharePercent: 50 }, money), "Shop 50% of each discount · platform the rest");
    assert.equal(payerText({ kind: "coupon", shopSharePercent: 0 }, money), "Platform");
    const coupon = { kind: "coupon", couponCode: "SORRY-X", coupon: { discountType: "percent", value: 20, maxDiscount: 10, maxOrders: 2, maxUses: 2, minOrder: 5, expiresOn: "2027-06-30" }, couponUses: 1, couponDiscountSoFar: 6 };
    assert.equal(givenText(coupon, money), "SORRY-X · 20% off (max £10.00)");
    assert.equal(couponDetails(coupon, money), "2 orders · 2 uses · min £5.00 · until 2027-06-30 · used 1×, £6.00 off so far");
    assert.equal(totalsText({ count: 0 }, money), "No compensation given on this ticket.");
    assert.equal(
      totalsText({ count: 3, customerGets: 24, shopGets: 5, shopCost: 17, platformCost: 12, coupons: 0 }, money),
      "Customer got £24.00 · shop got £5.00 · shop cost £17.00 · platform cost £12.00"
    );
  });
});
