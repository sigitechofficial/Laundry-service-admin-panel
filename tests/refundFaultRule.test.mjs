import test from "node:test";
import assert from "node:assert/strict";
import { faultForRefund, faultForStatus, faultOptions, refundedCustomerFees } from "../src/pages/order-management/refundFaultRule.js";

test("a refund asks whose fault only when a Stripe fee is left behind", () => {
  assert.deepEqual(faultForRefund({ eligible: true, stripeFee: 1.01 }), { required: true, fee: 1.01 });
  assert.equal(faultForRefund({ eligible: true, stripeFee: 0 }).required, false, "cash order, or no shop");
  assert.equal(faultForRefund({ eligible: false, stripeFee: 1.01 }).required, false);
  assert.equal(faultForRefund(null).required, false);
  assert.equal(faultForRefund({ eligible: true }).required, false, "an older API does not send it");
});

test("the status picker asks only when a paid card order is being cancelled", () => {
  const order = { bookingStatusId: 5, stripeFees: { shopDue: 0.58 } };
  assert.deepEqual(faultForStatus(order, "19"), { required: true, fee: 0.58 });
  assert.equal(faultForStatus(order, "7").required, false);
  assert.equal(faultForStatus({ ...order, bookingStatusId: 19 }, "19").required, false);
  assert.equal(faultForStatus({ bookingStatusId: 2, stripeFees: null }, 19).required, false, "only a card hold");
  assert.equal(faultForStatus(undefined, 19).required, false);
});

test("the API's two answers, with the amount the shop would pay", () => {
  assert.deepEqual(faultOptions("£1.01").map((o) => o.value), ["shop", "platform"]);
  assert.match(faultOptions("£1.01")[0].hint, /shop pays the £1\.01/);
});

test("customer fees inside a refund are shown on their own", () => {
  const allocations = [
    { chargeType: "delivery_balance", allocate: 15 },
    { chargeType: "no_show_fee", allocate: 10 },
  ];
  assert.equal(refundedCustomerFees({ allocations }), 10);
  assert.equal(refundedCustomerFees({ allocations: allocations.slice(0, 1) }), 0);
  assert.equal(refundedCustomerFees(null), 0);
});
