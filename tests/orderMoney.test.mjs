import test from "node:test";
import assert from "node:assert/strict";
import { billTotals, orderMoneySplit } from "../src/shared/orderMoney.js";

const ps2253 = {
  paymentType: "card",
  bill: { totals: { minimumTopUp: 10, keptMinimum: 10, beforeDiscount: 30, afterDiscount: 30 } },
};

test("order 2253: top-up counted, on-hold refund not taken off twice", () => {
  const totals = billTotals(ps2253);
  assert.equal(totals.afterDiscount, 30);
  const m = orderMoneySplit({
    totals,
    paymentType: "card",
    fallbackGross: 20,
    discount: 0,
    totalRefunded: 50,
    otherRefunded: 0,
    platformLaundryShare: 10,
    serviceFee: 10,
  });
  assert.equal(m.platformMinimumTopUp, 10);
  assert.equal(m.adminTotal, 30); // shop £0 (1st ramp order) + admin £30 = customer paid £30
  assert.equal(m.customerGross, 30);
  assert.equal(m.repricedRefunded, 50);
  assert.equal(m.offBillRefunded, 0);
  assert.equal(m.customerNet, 30);
});

test("admin goodwill refund is still taken off", () => {
  const m = orderMoneySplit({
    totals: billTotals(ps2253), paymentType: "card", discount: 0,
    totalRefunded: 55, otherRefunded: 5, platformLaundryShare: 10, serviceFee: 10,
  });
  assert.equal(m.customerNet, 25);
  assert.equal(m.repricedRefunded, 50);
});

test("cash: the minimum is already in the shared laundry, no extra platform line", () => {
  const m = orderMoneySplit({
    totals: { minimumTopUp: 10, keptMinimum: 0, beforeDiscount: 30, afterDiscount: 30 },
    paymentType: "cash", discount: 0, totalRefunded: 0, otherRefunded: 0,
    platformLaundryShare: 4, serviceFee: 10,
  });
  assert.equal(m.platformMinimumTopUp, 0);
  assert.equal(m.adminTotal, 14);
});

test("older backend without bill totals / refund split keeps the old numbers", () => {
  assert.equal(billTotals({}), null);
  const m = orderMoneySplit({
    totals: null, paymentType: "card", fallbackGross: 40, discount: 5,
    totalRefunded: 10, otherRefunded: null, platformLaundryShare: 6, serviceFee: 10,
  });
  assert.equal(m.customerGross, 40);
  assert.equal(m.offBillRefunded, 10);
  assert.equal(m.customerNet, 25);
  assert.equal(m.adminTotal, 16);
});
