import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  codeLimitModeOf, codeLimitsProblem, codeUsageText, commonCodeLimit, withEachCodeLimit,
} from "../src/pages/promotion/promotionCodes.js";
import { INITIAL, toPayload, validate } from "../src/pages/promotion/quickOfferRules.js";
import { INITIAL_FORM, buildPayload, formFromPromotion, validateStep } from "../src/pages/promotion/promotionForm.js";
import { formWarnings, promotionAlerts } from "../src/pages/promotion/promotionInsights.js";
import {
  fundingChoiceOf, fundingExample, fundingProblem, percentForChoice,
} from "../src/pages/policies-management/promotionFunding.js";

const quick = (over) => ({ ...INITIAL(), name: "Xmas", value: "10", who: "code", code: "XMAS1, XMAS2", currency: "GBP", ...over });

describe("Several codes: how they are counted", () => {
  it("all together: no limit on the codes, Total orders is the limit", () => {
    const p = toPayload(quick({ codeLimitMode: "shared", totalUses: "20" }));
    assert.equal(p.globalUsageLimit, 20);
    assert.deepEqual(p.couponCodes.map((c) => c.usageLimit), [undefined, undefined]);
    assert.equal(p.codeLimitMode, undefined);
  });
  it("each code its own limit", () => {
    const p = toPayload(quick({ codeLimitMode: "each", codeLimit: "20" }));
    assert.deepEqual(p.couponCodes.map((c) => c.usageLimit), [20, 20]);
    assert.equal(p.globalUsageLimit, null);
  });
  it("each code needs a whole number", () => {
    assert.match(validate(quick({ codeLimitMode: "each", codeLimit: "" })), /each code can be used/);
    assert.match(validate(quick({ codeLimitMode: "each", codeLimit: "2.5" })), /whole number/);
    assert.equal(validate(quick({ codeLimitMode: "each", codeLimit: "20" })), null);
  });
  it("per customer can't be more than total", () => {
    assert.match(validate(quick({ perCustomer: "3", totalUses: "2" })), /per customer \(3\).*Total orders \(2\)/);
  });
});

describe("Code records and limits", () => {
  const codes = [
    { code: "A", usedCount: 12, bookedCount: 1, usageLimit: 20 },
    { code: "B", usedCount: 8, bookedCount: 0, usageLimit: 20 },
  ];
  it("record text", () => {
    assert.equal(codeUsageText(codes[0]), "12 paid · 1 booked · 7 left of 20");
    assert.equal(codeUsageText({ usedCount: 3 }), "3 paid");
  });
  it("mode and the shared limit", () => {
    assert.equal(codeLimitModeOf(codes), "each");
    assert.equal(codeLimitModeOf([{ code: "A" }]), "shared");
    assert.equal(commonCodeLimit(codes), "20");
    assert.equal(commonCodeLimit([{ code: "A", usageLimit: 5 }, { code: "B", usageLimit: 6 }]), "");
    assert.deepEqual(withEachCodeLimit(codes, "").map((c) => c.usageLimit), [null, null]);
  });
  it("a limit can't go below the orders a code is on", () => {
    assert.match(codeLimitsProblem(withEachCodeLimit(codes, "10"), "each"), /A is already on 13 orders.*13/);
    assert.match(codeLimitsProblem([{ code: "C" }], "each"), /Enter how many times C/);
    assert.equal(codeLimitsProblem(codes, "each"), null);
    assert.equal(codeLimitsProblem([{ code: "C" }], "shared"), null);
  });
  it("the wizard stops on it and always sends the limit (so it can be cleared)", () => {
    const form = { ...INITIAL_FORM(), name: "X", discountValue: "10", activationType: "coupon_required", visibility: "private_code", codeLimitMode: "each", couponCodes: [{ code: "AAA" }] };
    assert.match(validateStep(2, form, null), /Enter how many times AAA/);
    const shared = { ...form, codeLimitMode: "shared", couponCodes: [{ code: "AAA", usageLimit: null }] };
    assert.equal(validateStep(2, shared, null), null);
    assert.deepEqual(buildPayload(shared).couponCodes, [{ code: "AAA", codeType: "shared", usageLimit: null }]);
    assert.equal(buildPayload(shared).codeLimitMode, undefined);
  });
  it("edit reads the mode back", () => {
    assert.equal(formFromPromotion({ name: "X", couponCodes: [{ code: "A", usageLimit: 20, bookedCount: 2 }] }).codeLimitMode, "each");
    assert.equal(formFromPromotion({ name: "X", couponCodes: [{ code: "A", usageLimit: 20, bookedCount: 2 }] }).couponCodes[0].bookedCount, 2);
  });
  it("warns when Total uses stops before the code limits", () => {
    const form = { ...INITIAL_FORM(), activationType: "coupon_required", codeLimitMode: "each", globalUsageLimit: "20", couponCodes: [{ code: "A", usageLimit: 20 }, { code: "B", usageLimit: 20 }], endDate: "2027-01-01" };
    assert.ok(formWarnings(form).some((w) => /stops after 20 orders.*40 together/.test(w)));
  });
});

describe("View alerts for codes", () => {
  const base = { status: "live", activationType: "coupon_required", startDate: "2026-01-01" };
  it("one code used up", () => {
    const a = promotionAlerts({ ...base, couponCodes: [{ code: "A", usedCount: 20, usageLimit: 20 }, { code: "B", usedCount: 3, usageLimit: 20 }] }, null, { now: new Date("2026-12-15") });
    assert.ok(a.some((x) => x.tone === "warning" && /Used up: A \(20 of 20\)/.test(x.text)));
  });
  it("all codes used up", () => {
    const a = promotionAlerts({ ...base, couponCodes: [{ code: "A", usedCount: 19, bookedCount: 1, usageLimit: 20 }] }, null, { now: new Date("2026-12-15") });
    assert.ok(a.some((x) => x.tone === "danger" && /Every code is used up \(A\)/.test(x.text)));
  });
  it("shared limit: no code alert", () => {
    const a = promotionAlerts({ ...base, couponCodes: [{ code: "A", usedCount: 50 }] }, null, { now: new Date("2026-12-15") });
    assert.ok(!a.some((x) => /used up/i.test(x.text)));
  });
});

describe("Who pays the discount (Runtime checks)", () => {
  it("choice ↔ %", () => {
    assert.equal(fundingChoiceOf(0), "admin");
    assert.equal(fundingChoiceOf("100"), "shop");
    assert.equal(fundingChoiceOf(30), "split");
    assert.equal(percentForChoice("split", "0"), "50");
    assert.equal(percentForChoice("split", "30"), "30");
    assert.equal(percentForChoice("shop", "30"), "100");
  });
  it("only whole numbers 0–100", () => {
    assert.equal(fundingProblem("30"), null);
    assert.equal(fundingProblem(""), null);
    assert.match(fundingProblem("101"), /0 to 100/);
    assert.match(fundingProblem("2.5"), /whole number/);
  });
  it("worked example: £100 laundry, shop 80%, £10 off", () => {
    assert.deepEqual(fundingExample(0), { shopPays: 0, adminPays: 10, shopEarning: 80, adminKeeps: 10 });
    assert.deepEqual(fundingExample(30), { shopPays: 3, adminPays: 7, shopEarning: 77, adminKeeps: 13 });
    assert.deepEqual(fundingExample(100), { shopPays: 10, adminPays: 0, shopEarning: 70, adminKeeps: 20 });
  });
});
