import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formWarnings, promotionAlerts, timeStatus } from "../src/pages/promotion/promotionInsights.js";
import { INITIAL_FORM, validateStep } from "../src/pages/promotion/promotionForm.js";
import { liveEditChanges, liveEditErrors } from "../src/pages/promotion/liveOfferRules.js";

const NOW = new Date("2026-12-15T12:00:00Z");
const form = (over) => ({ ...INITIAL_FORM(), name: "Test", ...over });

describe("When it runs (View)", () => {
  it("ends soon is a warning", () => {
    const t = timeStatus({ startDate: "2026-12-01T00:00:00Z", endDate: "2026-12-16T23:59:00Z" }, NOW);
    assert.equal(t.state, "running");
    assert.equal(t.tone, "warning");
    assert.match(t.text, /^Ends in 1 day/);
  });
  it("not started / ended / no dates", () => {
    assert.match(timeStatus({ startDate: "2026-12-20T00:00:00Z" }, NOW).text, /^Starts in 5 days/);
    assert.equal(timeStatus({ endDate: "2026-12-10T00:00:00Z" }, NOW).state, "ended");
    assert.match(timeStatus({}, NOW).text, /No end date/);
  });
});

describe("Things to notice (View)", () => {
  it("live offer with orders nearly used and budget nearly used", () => {
    const p = { status: "active", globalUsageLimit: 10, globalUsedCount: 7, globalReservedCount: 1, activationType: "automatic" };
    const c = { id: 1, ownerPromotionId: 5, status: "active", budgetMinor: 2000, usedBudgetMinor: 1500, heldBudgetMinor: 200 };
    const texts = promotionAlerts(p, c, { now: NOW }).map((a) => a.text);
    assert.ok(texts.includes("2 of 10 orders left."));
    assert.ok(texts.some((t) => /Budget nearly used: 3\.00 left/.test(t)));
  });
  it("all orders used, budget used up and no code are serious", () => {
    const p = { status: "active", globalUsageLimit: 2, globalUsedCount: 2, activationType: "coupon_required", couponCodes: [{ code: "A", isActive: false }] };
    const c = { id: 1, ownerPromotionId: 5, status: "active", budgetMinor: 1000, usedBudgetMinor: 1000 };
    const alerts = promotionAlerts(p, c, { now: NOW });
    assert.ok(alerts.every((a) => a.tone === "danger"));
    assert.equal(alerts.length, 3);
  });
  it("paused and draft say what that means", () => {
    assert.match(promotionAlerts({ status: "paused" }, null, { now: NOW })[0].text, /Paused/);
    assert.match(promotionAlerts({ status: "draft" }, null, { now: NOW })[0].text, /Draft/);
  });
});

describe("Please check (Review)", () => {
  const priceOf = (id) => ({ 1: 18, 2: 30 })[id];
  it("£ off every piece at least an item's price", () => {
    const w = formWarnings(form({ benefitType: "item_discount", targetType: "subCategory", targetIds: [1, 2], discountMode: "amount", discountValue: "20", amountApplies: "each" }), { priceOf, now: NOW });
    assert.ok(w.some((x) => /every piece .*18\.00.*Once on the order/.test(x)));
  });
  it("once on the order is fine", () => {
    const w = formWarnings(form({ benefitType: "item_discount", targetType: "subCategory", targetIds: [1], discountMode: "amount", discountValue: "20", amountApplies: "once", endDate: "2027-01-01" }), { priceOf, now: NOW });
    assert.deepEqual(w, []);
  });
  it("no end, limit or budget; 100% off; start passed", () => {
    const w = formWarnings(form({ discountValue: "100", startDate: "2026-12-01" }), { isNew: true, now: NOW });
    assert.ok(w.some((x) => /100% off/.test(x)));
    assert.ok(w.some((x) => /runs until you pause it/.test(x)));
    assert.ok(w.some((x) => /start date has passed/.test(x)));
  });
});

describe("Edit form blocks", () => {
  const rules = { serviceOf: (id) => ({ 1: 24, 2: 9 })[id], nameOf: (id) => ({ 1: "Duvet", 2: "Suit" })[id], now: NOW };
  it("items must be in the chosen services", () => {
    const f = form({ benefitType: "item_discount", targetType: "subCategory", targetIds: [1, 2], discountValue: "10", keptConfig: { onlyServiceIds: [24] } });
    assert.match(validateStep(0, f, () => 10, rules), /Suit is not in the chosen service/);
    assert.equal(validateStep(0, { ...f, targetIds: [1] }, () => 10, rules), null);
  });
  it("per customer can't be more than total", () => {
    assert.match(validateStep(3, form({ discountValue: "10", globalUsageLimit: "2", perCustomerLimit: "3" }), null, rules), /per customer \(3\).*Total Uses \(2\)/);
  });
  it("not below what is already taken", () => {
    const taken = { orders: 5, budgetMinor: 620 };
    assert.match(validateStep(3, form({ discountValue: "10", globalUsageLimit: "4", taken }), null, rules), /5 orders already/);
    assert.match(validateStep(3, form({ discountValue: "10", budget: "5", taken }), null, { ...rules, currencySymbol: "£" }), /£6\.20 of the budget/);
    assert.equal(validateStep(3, form({ discountValue: "10", budget: "7", globalUsageLimit: "5", taken }), null, rules), null);
  });
  it("end date in the past", () => {
    assert.match(validateStep(4, form({ endDate: "2026-12-14" }), null, rules), /end date has passed/);
    assert.equal(validateStep(4, form({ endDate: "2026-12-15", endTime: "18:00" }), null, rules), null);
  });
});

describe("Edit live offer", () => {
  const offer = { name: "Xmas", endDate: "2026-12-31", endTime: "", globalUsageLimit: 6, perCustomerLimit: 2, budget: 20, taken: 3, takenBudgetMinor: 620, startDay: "2026-12-01", currencySymbol: "£" };
  const fields = { name: "Xmas", endDate: "2026-12-31", endTime: "", globalUsageLimit: 6, perCustomerLimit: 2, budget: 20 };
  it("nothing wrong, nothing changed", () => {
    assert.deepEqual(liveEditErrors(fields, offer, NOW), {});
    assert.deepEqual(liveEditChanges(fields, offer), []);
  });
  it("a message on each wrong field", () => {
    const e = liveEditErrors({ name: " ", endDate: "2026-12-10", endTime: "", globalUsageLimit: "2", perCustomerLimit: "1.5", budget: "5" }, offer, NOW);
    assert.match(e.name, /name/);
    assert.match(e.endDate, /passed/);
    assert.match(e.globalUsageLimit, /3 orders/);
    assert.match(e.perCustomerLimit, /whole number/);
    assert.match(e.budget, /£6\.20/);
    assert.match(liveEditErrors({ ...fields, perCustomerLimit: "8" }, offer, NOW).perCustomerLimit, /Total orders \(6\)/);
    assert.match(liveEditErrors({ ...fields, endDate: "2026-11-30" }, offer, NOW).endDate, /start date/);
  });
  it("lists what will change", () => {
    assert.deepEqual(liveEditChanges({ ...fields, globalUsageLimit: "10", budget: "", endDate: "" }, offer), [
      "Ends: 31 Dec 2026, 23:59 → no end date",
      "Total orders: 6 → 10",
      "Budget: £20.00 → no limit",
    ]);
  });
});

describe("Offer bigger than small orders (form warning)", () => {
  const unused = (w) => w.some((t) => /The unused part of the offer is not kept as credit or refunded/.test(t));
  it("£30 off with no minimum warns", () => {
    const w = formWarnings(form({ benefitType: "basket_discount", discountMode: "amount", discountValue: "30", minSubtotal: "" }), { now: NOW });
    assert.ok(unused(w), w.join(" | "));
    assert.ok(w.some((t) => /Orders under 30\.00 get less than the full 30\.00 off/.test(t)));
  });
  it("£30 off with a £20 minimum warns", () => {
    assert.ok(unused(formWarnings(form({ benefitType: "basket_discount", discountMode: "amount", discountValue: "30", minSubtotal: "20" }), { now: NOW })));
  });
  it("£30 off with a £40 minimum or a % offer does not", () => {
    assert.ok(!unused(formWarnings(form({ benefitType: "basket_discount", discountMode: "amount", discountValue: "30", minSubtotal: "40" }), { now: NOW })));
    assert.ok(!unused(formWarnings(form({ benefitType: "basket_discount", discountMode: "percent", discountValue: "30", minSubtotal: "" }), { now: NOW })));
  });
});
