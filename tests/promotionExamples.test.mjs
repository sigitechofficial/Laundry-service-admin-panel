import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { sampleOrder, workedExample, exampleSentence } from "../src/pages/promotion/promotionExamples.js";
import { INITIAL, toPayload, validate, capApplies } from "../src/pages/promotion/quickOfferRules.js";
import { INITIAL_FORM, buildPayload, formFromPromotion, showsCap, isAmountOnce } from "../src/pages/promotion/promotionForm.js";

// The order on the "How it works" page (same numbers as the backend's promotionItemScope test):
// Dry Clean suit £15 + stain removal £3 on it, 3 Dry Clean shirts £4, 2 Laundry towels £2.50.
const ORDER = [
  { name: "Suit", qty: 1, price: 15, inOffer: true },
  { name: "Stain removal", qty: 1, price: 3, addOnOf: 0 },
  { name: "Shirt", qty: 3, price: 4, inOffer: true },
  { name: "Towel", qty: 2, price: 2.5, inOffer: false },
];
const offs = (offer, lines = ORDER) => workedExample(offer, lines).rows.map((r) => r.offMinor);

describe("Worked examples follow the server's rules", () => {
  it("£20 on Dry Clean, once: £20 in total, shared (server: 1111 / 889)", () => {
    assert.deepEqual(offs({ on: "service", mode: "amount", value: 20, amountApplies: "once" }), [1111, 0, 889, 0]);
  });
  it("£20 on Dry Clean, every piece: each piece's full price (the reported problem)", () => {
    assert.deepEqual(offs({ on: "service", mode: "amount", value: 20, amountApplies: "each" }), [1500, 0, 1200, 0]);
  });
  it("£2 every piece, up to £5", () => {
    assert.equal(workedExample({ on: "service", mode: "amount", value: 2, amountApplies: "each", cap: 5 }, ORDER).discountMinor, 500);
  });
  it("10% Dry Clean, add-ons in and out", () => {
    assert.deepEqual(offs({ on: "service", mode: "percent", value: 10, addOns: "exclude" }), [150, 0, 120, 0]);
    assert.deepEqual(offs({ on: "service", mode: "percent", value: 10, addOns: "include" }), [150, 30, 120, 0]);
  });
  it("£20 once with add-ons: shared by suit, its add-on and shirts", () => {
    assert.deepEqual(offs({ on: "service", mode: "amount", value: 20, amountApplies: "once", addOns: "include" }), [1000, 200, 800, 0]);
  });
  it("£20 once on £8 of items gives £8", () => {
    const r = workedExample({ on: "service", mode: "amount", value: 20, amountApplies: "once" }, [
      { name: "Shirt", qty: 2, price: 4, inOffer: true }, { name: "Towel", qty: 2, price: 2.5, inOffer: false },
    ]);
    assert.equal(r.discountMinor, 800);
    assert.equal(r.payMinor, 500);
  });
  it("whole order 10% up to £3; £5 off; £50 off a £35 order", () => {
    assert.equal(workedExample({ on: "order", mode: "percent", value: 10, cap: 3 }, ORDER).discountMinor, 300);
    assert.equal(workedExample({ on: "order", mode: "amount", value: 5 }, ORDER).discountMinor, 500);
    assert.equal(workedExample({ on: "order", mode: "amount", value: 50 }, ORDER).discountMinor, 3500);
  });
  it("minimum spend on a service offer counts only its items", () => {
    const r = workedExample({ on: "service", mode: "percent", value: 10, min: 30 }, ORDER);
    assert.equal(r.offerItemsMinor, 2700);
    assert.equal(r.belowMin, true);
    assert.equal(r.discountMinor, 0);
    assert.match(exampleSentence(r, "£"), /under the minimum/);
  });
  it("sample order: chosen items first, one add-on on the first, one item not in the offer", () => {
    const lines = sampleOrder({ on: "item", inOffer: [{ name: "Blouse", price: 6 }], notInOffer: [{ name: "Duvet", price: 20 }] });
    assert.deepEqual(lines.map((l) => l.name), ["Blouse", "Stain removal (add-on)", "Duvet"]);
    assert.equal(lines[1].addOnOf, 0);
    assert.equal(lines[2].inOffer, false);
  });
});

describe("Create promotion: services and items", () => {
  const base = { ...INITIAL(), name: "Dry Clean", on: "service", targetIds: ["2"], what: "amount", value: "20" };
  it("£ on services saves once by default, add-ons not included", () => {
    const p = toPayload(base, { zonesCurrency: "GBP" });
    assert.deepEqual(p.benefitConfig, { addOns: "exclude", amountApplies: "once" });
    assert.equal(p.maxDiscountCap, null, "no cap for once");
  });
  it("every piece keeps “Up to”", () => {
    const f = { ...base, amountApplies: "each", maxOff: "6" };
    assert.equal(capApplies(f), true);
    const p = toPayload(f, { zonesCurrency: "GBP" });
    assert.deepEqual(p.benefitConfig, { addOns: "exclude", amountApplies: "each" });
    assert.equal(p.maxDiscountCap, 6);
  });
  it("% on services with add-ons", () => {
    const p = toPayload({ ...base, what: "percent", value: "10", addOns: "include" }, { zonesCurrency: "GBP" });
    assert.deepEqual(p.benefitConfig, { addOns: "include" });
  });
  it("items need their service first, and save it", () => {
    const f = { ...INITIAL(), name: "Shirts", on: "item", what: "percent", value: "50", targetIds: ["21"] };
    assert.match(validate(f, () => 4, { zonesCurrency: "GBP" }), /service first/);
    const p = toPayload({ ...f, itemServiceIds: ["2"] }, { zonesCurrency: "GBP" });
    assert.deepEqual(p.benefitConfig, { addOns: "exclude", onlyServiceIds: [2] });
    assert.deepEqual(p.targetIds, [21]);
  });
  it("whole order has no item settings", () => {
    assert.equal(toPayload({ ...INITIAL(), name: "10%", value: "10" }, { zonesCurrency: "GBP" }).benefitConfig, null);
  });
});

describe("Full form keeps the new settings", () => {
  it("More options saves the same benefitConfig as Create promotion", async () => {
    const { quickOfferToPreset } = await import("../src/pages/promotion/quickOfferRules.js");
    const answers = { ...INITIAL(), name: "Shirts £3", on: "item", itemServiceIds: ["2"], targetIds: ["21"], what: "amount", value: "3", addOns: "include" };
    const quick = toPayload(answers, { zonesCurrency: "GBP" });
    const full = buildPayload({ ...INITIAL_FORM(), ...quickOfferToPreset(answers) }, { zonesCurrency: "GBP" });
    assert.deepEqual(full.benefitConfig, quick.benefitConfig);
    assert.equal(full.maxDiscountCap, quick.maxDiscountCap);
  });
  it("an older £ service offer (no choice saved) stays “every piece” and keeps its cap", () => {
    const old = { benefitType: "service_discount", targetType: "service", targetIds: [2], discountMode: "amount", discountValue: "2", maxDiscountCap: "6", benefitConfig: null };
    const f = formFromPromotion(old);
    assert.equal(f.amountApplies, "each");
    assert.equal(f.addOns, "exclude");
    assert.equal(showsCap(f), true);
    const p = buildPayload({ ...f, name: "Old" });
    assert.deepEqual(p.benefitConfig, { addOns: "exclude", amountApplies: "each" });
    assert.equal(p.maxDiscountCap, 6);
  });
  it("editing an item offer keeps its only-in-services setting (was dropped before)", () => {
    const old = { benefitType: "item_discount", targetType: "subCategory", targetIds: [21], discountMode: "percent", discountValue: "50", benefitConfig: { onlyServiceIds: [2] } };
    const p = buildPayload({ ...formFromPromotion(old), name: "Shirts" });
    assert.deepEqual(p.benefitConfig, { onlyServiceIds: [2], addOns: "exclude" });
  });
  it("“All items” offers keep covering add-ons", () => {
    const f = formFromPromotion({ benefitType: "item_discount", targetType: "all", discountMode: "percent", discountValue: "10" });
    assert.equal(f.addOns, "include");
  });
  it("once on an amount offer hides the cap and saves none", () => {
    const f = { ...INITIAL_FORM(), name: "£20 DC", benefitType: "service_discount", targetType: "service", targetIds: ["2"], discountMode: "amount", discountValue: "20", maxDiscountCap: "9" };
    assert.equal(isAmountOnce(f), true);
    assert.equal(showsCap(f), false);
    assert.equal(buildPayload(f).maxDiscountCap, null);
  });
  it("a whole-order offer is unchanged", () => {
    const p = buildPayload({ ...INITIAL_FORM(), name: "10%", discountValue: "10" });
    assert.equal(p.benefitConfig, null);
  });
});

describe("Sample order from the catalog", async () => {
  const { catalogSampleOrder } = await import("../src/pages/promotion/promotionExamples.js");
  const items = [
    { value: "1", label: "Trousers", price: 7.5, serviceId: "2", serviceLabel: "Dry Clean" },
    { value: "41", label: "Jacket", price: 12, serviceId: "2", serviceLabel: "Dry Clean" },
    { value: "9", label: "Duvet", price: 0, serviceId: "3", serviceLabel: "Wash & Iron" },
    { value: "7", label: "Shirt", price: 2, serviceId: "3", serviceLabel: "Wash & Iron" },
  ];
  it("services: their priced items, plus one from another service", () => {
    const lines = catalogSampleOrder({ on: "service", items, serviceIds: ["2"] });
    assert.deepEqual(lines.map((l) => [l.name, l.price, Boolean(l.inOffer)]), [
      ["Trousers", 7.5, true], ["Stain removal (add-on)", 3, false], ["Jacket", 12, true], ["Shirt (Wash & Iron)", 2, false],
    ]);
  });
  it("items: only the chosen ones are in the offer", () => {
    const lines = catalogSampleOrder({ on: "item", items, itemIds: ["41"], serviceIds: ["2"] });
    assert.deepEqual(lines.filter((l) => l.inOffer).map((l) => l.name), ["Jacket"]);
  });
  it("no catalog: placeholders", () => {
    assert.equal(catalogSampleOrder({ on: "service" }).length, 4);
  });
});

describe("Several codes at once", async () => {
  const { parseCodes, codesProblem, cleanCodesText } = await import("../src/pages/promotion/promotionCodes.js");
  const { INITIAL: QI, toPayload: qPayload, validate: qValidate } = await import("../src/pages/promotion/quickOfferRules.js");
  it("splits on commas, spaces, semicolons and new lines; capitals; keeps order", () => {
    assert.deepEqual(parseCodes("save10, welcome5\nFRIENDS20;vip_1  x-mas").codes, ["SAVE10", "WELCOME5", "FRIENDS20", "VIP_1", "X-MAS"]);
  });
  it("reports codes that are too short and ones typed twice or already added", () => {
    const r = parseCodes("AB, SAVE10, save10, OLD1", ["OLD1"]);
    assert.deepEqual(r, { codes: ["SAVE10"], invalid: ["AB"], repeated: ["SAVE10", "OLD1"] });
    assert.match(codesProblem(r), /Not a valid code: AB/);
  });
  it("typing keeps separators but drops other symbols", () => {
    assert.equal(cleanCodesText("save10, we!come\n"), "SAVE10, WECOME\n");
  });
  it("Create promotion saves every code", () => {
    const f = { ...QI(), name: "Codes", value: "10", who: "code", code: "SAVE10, WELCOME5\nSAVE10" };
    assert.equal(qValidate(f, () => 0, { zonesCurrency: "GBP" }), null);
    const p = qPayload(f, { zonesCurrency: "GBP" });
    assert.deepEqual(p.couponCodes, [{ code: "SAVE10", codeType: "shared" }, { code: "WELCOME5", codeType: "shared" }]);
    assert.equal(p.activationType, "coupon_required");
  });
  it("a code that is not valid stops saving", () => {
    const f = { ...QI(), name: "Codes", value: "10", who: "code", code: "SAVE10, X" };
    assert.match(qValidate(f, () => 0, { zonesCurrency: "GBP" }), /Not a valid code: X/);
  });
});

describe("Budget in the View popup", async () => {
  const { budgetBreakdown } = await import("../src/pages/promotion/campaignState.js");
  it("live example: £20 budget, £6.20 held by a booked order", () => {
    const b = budgetBreakdown({ budgetMinor: 2000, usedBudgetMinor: 0, heldBudgetMinor: 620, ownerPromotionId: 38, name: "x" });
    assert.deepEqual(
      { paid: b.paidMinor, held: b.heldMinor, left: b.leftMinor, paidPct: b.paidPct, heldPct: b.heldPct, usedUp: b.usedUp, shared: b.shared },
      { paid: 0, held: 620, left: 1380, paidPct: 0, heldPct: 31, usedUp: false, shared: false },
    );
  });
  it("used up, shared campaign; no budget → null", () => {
    const b = budgetBreakdown({ budgetMinor: 1000, usedBudgetMinor: 800, heldBudgetMinor: 400, ownerPromotionId: null, name: "Xmas" });
    assert.equal(b.leftMinor, 0);
    assert.equal(b.usedUp, true);
    assert.equal(b.shared, true);
    assert.equal(b.paidPct + b.heldPct, 100);
    assert.equal(budgetBreakdown({ budgetMinor: null }), null);
    assert.equal(budgetBreakdown(null), null);
  });
});
