import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  cancellationRules, cancellationSummary, chargesNothing, inputValue, minutesText, noShowConfigOf, noShowRules, noShowSummary, numberOr, policyState, rescheduleRules, rescheduleSummary,
} from "../src/pages/policies-management/policyRules.js";

const money = (n) => `£${Number(n).toFixed(2)}`;
const valueOf = (groups, label) => groups.flatMap((g) => g.items).find((i) => i.label === label)?.value;

/** The live policies of December 2026. */
const NO_SHOW = {
  enableForPickup: true, enableForDelivery: true, useUnifiedFee: true, feeType: "absolute", pickupNoShowFee: 10, deliveryNoShowFee: 0,
  graceMinutesOnSite: 10, driverLateSLA: 15, waiveFeeIfDriverLate: true, autoForgiveFirstNoShow: true, autoForgiveCount: 1, autoForgivePeriod: 90,
  perCustomerCap: 3, capWindowDays: 30, requirePaymentAfterCap: true,
};
const CANCEL = {
  prePickupAbsoluteAmount: 5, prePickupPercentage: null, prePickupFreeChargeWindowMinutes: 120, prePickupFirstCancellationLeniency: true,
  unprocessedAbsoluteAmount: 10, unprocessedPercentage: null, unprocessedOrderValuePercentage: 0, allowCancelUnprocessed: true,
  courtesyWindowDays: 30, courtesyCapAmount: 0, courtesyCount: 1, customerLeniencyEnabled: true,
};
const RESCHEDULE = {
  atPickupAbsoluteAmount: 3, atPickupPercentage: null, atPickupCourtesyCount: 2, atPickupCourtesyCountEnabled: true,
  atDeliveryAbsoluteAmount: 5, atDeliveryPercentage: null, atDeliveryCourtesyCount: 1, atDeliveryCourtesyCountEnabled: true,
  courtesyWindowDays: 30, courtesyCapAmount: 0, courtesyCount: 1, customerLeniencyEnabled: false,
};

describe("policy settings", () => {
  it("reads the no-show settings under the name the API sends", () => {
    assert.equal(noShowConfigOf({ noShowConfig: NO_SHOW }).pickupNoShowFee, 10);
    assert.equal(noShowConfigOf({ noShowPolicyConfig: NO_SHOW }).pickupNoShowFee, 10);
    assert.deepEqual(noShowConfigOf(null), {});
  });
  it("keeps 0 in a form box and when saving; only an empty box is empty", () => {
    assert.equal(inputValue(0), "0");
    assert.equal(inputValue(null), "");
    assert.equal(numberOr("0", 15), 0);
    assert.equal(numberOr("", 15), 15);
    assert.equal(numberOr("abc", null), null);
    assert.equal(numberOr("2.50", 0), 2.5);
  });
  it("says whether a policy is in use today", () => {
    const now = new Date("2026-12-30T12:00:00Z");
    assert.equal(policyState({ isActive: true }, now).key, "active");
    assert.equal(policyState({ isActive: 0 }, now).key, "off");
    assert.equal(policyState({ isActive: true, effectiveTo: "2026-09-30" }, now).key, "expired");
    assert.equal(policyState({ isActive: true, effectiveFrom: "2027-01-05" }, now).key, "scheduled");
  });
  it("writes minutes as hours", () => {
    assert.equal(minutesText(120), "2 hours");
    assert.equal(minutesText(90), "1 hour 30 minutes");
    assert.equal(minutesText(1), "1 minute");
  });
});

describe("no-show rules", () => {
  it("shows the same fee for both legs when it is shared", () => {
    assert.deepEqual(noShowSummary(NO_SHOW, money).map((l) => l.value), ["£10.00", "£10.00"]);
    assert.deepEqual(noShowSummary({ ...NO_SHOW, useUnifiedFee: false, deliveryNoShowFee: 4 }, money).map((l) => l.value), ["£10.00", "£4.00"]);
    assert.equal(noShowSummary({ ...NO_SHOW, enableForDelivery: false }, money)[1].value, "No fee");
  });
  it("shows percentage fees", () => {
    assert.equal(noShowSummary({ ...NO_SHOW, feeType: "percentage", percentageFee: 5 }, money)[0].value, "5% of the order");
    assert.equal(noShowSummary({ ...NO_SHOW, feeType: "both", percentageFee: 5 }, money)[0].value, "£10.00 + 5% of the order");
  });
  it("tells what happens after 3 missed collections", () => {
    assert.match(valueOf(noShowRules(NO_SHOW, money), "Money paid at booking"), /minus the last visit's fee/);
    assert.equal(valueOf(noShowRules({ ...NO_SHOW, pickupNoShowFee: 0 }, money), "Money paid at booking"), "Refunded in full");
  });
  it("points out a policy that charges nothing", () => {
    assert.equal(chargesNothing(noShowSummary({ ...NO_SHOW, pickupNoShowFee: 0 }, money)), true);
    assert.equal(chargesNothing(noShowSummary(NO_SHOW, money)), false);
  });
  it("explains the driver-late, free-chance and limit settings", () => {
    const rules = noShowRules(NO_SHOW, money);
    assert.equal(valueOf(rules, "If our driver was late"), "No fee when more than 15 minutes late");
    assert.match(valueOf(rules, "Forgiven no-shows"), /^First in 90 days/);
    assert.equal(valueOf(rules, "Repeat no-shows"), "After 3 in 30 days: always charged, no free chance");
    assert.equal(valueOf(noShowRules({ ...NO_SHOW, waiveFeeIfDriverLate: false }, money), "If our driver was late"), "The fee still applies");
  });
});

describe("cancellation rules", () => {
  it("shows both stages", () => {
    assert.deepEqual(cancellationSummary(CANCEL, money).map((l) => [l.value, l.note || ""]), [["£5.00", "free until 2 hours before"], ["£10.00", ""]]);
    assert.equal(cancellationSummary({ ...CANCEL, allowCancelUnprocessed: false }, money)[1].value, "Can't cancel");
    assert.equal(cancellationSummary({ ...CANCEL, prePickupPercentage: 10 }, money)[0].value, "£5.00 or 10% of what was paid at booking, whichever is higher");
  });
  it("falls back to the old percentage column", () => {
    const c = { ...CANCEL, unprocessedAbsoluteAmount: 0, unprocessedPercentage: 50 };
    assert.equal(cancellationSummary(c, money)[1].value, "50% of what was paid at booking");
  });
  it("explains goodwill as the backend applies it", () => {
    assert.equal(valueOf(cancellationRules(CANCEL, money), "First 1 cancellation in 30 days"), "Free");
    assert.equal(valueOf(cancellationRules({ ...CANCEL, courtesyCapAmount: 2 }, money), "First 1 cancellation in 30 days"), "Costs £2.00 at most");
    assert.equal(valueOf(cancellationRules({ ...CANCEL, courtesyCount: 0 }, money), "Lower fee for occasional cancellations"), "Off");
  });
});

describe("reschedule rules", () => {
  it("shows the free changes, then the fee", () => {
    assert.deepEqual(rescheduleSummary(RESCHEDULE, money).map((l) => [l.value, l.note]), [["£3.00", "after 2 free in 30 days"], ["£5.00", "after 1 free in 30 days"]]);
    assert.equal(valueOf(rescheduleRules({ ...RESCHEDULE, atPickupCourtesyCountEnabled: false }, money), "Free changes"), "None");
  });
  it("leaves the goodwill limit out when no amount is set", () => {
    const on = { ...RESCHEDULE, customerLeniencyEnabled: true };
    assert.equal(valueOf(rescheduleRules(on, money), "Lower fee for occasional changes"), "Off");
    assert.equal(valueOf(rescheduleRules({ ...on, courtesyCapAmount: 2 }, money), "First 1 change in 30 days"), "Costs £2.00 at most");
  });
});
