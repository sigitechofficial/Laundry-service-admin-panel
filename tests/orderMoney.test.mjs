import test from "node:test";
import assert from "node:assert/strict";
import { afterRefunds, billTotals, orderMoneySplit } from "../src/shared/orderMoney.js";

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
  assert.equal(m.adminTotal, 11); // £6 + £10 fee − £5 discount the platform paid
});

test("order 2264 (live 15 Dec): platform pays the 10% promotion, shop + admin = what the customer paid", () => {
  const m = orderMoneySplit({
    totals: { minimumTopUp: 0, keptMinimum: 0, beforeDiscount: 39.5, afterDiscount: 36.55 },
    paymentType: "cash", discount: 2.95, totalRefunded: 0, otherRefunded: 0,
    platformLaundryShare: 14.75, serviceFee: 10, revenueRampStep: null,
  });
  assert.equal(m.discountOffPlatform, 2.95);
  assert.equal(m.adminTotal, 21.8);
  assert.equal(14.75 + m.adminTotal, m.customerNet); // shop £14.75
});

test("shop pays part of the discount: the platform takes off only its own part", () => {
  // £30 laundry, 50/50, £10 off; shop pays 40% (£4): shop 15 − 4 = 11, platform 15 + 4 = 19
  // (backend already moved the £4), then the whole £10 comes off the platform: 19 + 10 − 10.
  const m = orderMoneySplit({
    totals: { minimumTopUp: 0, keptMinimum: 0, beforeDiscount: 40, afterDiscount: 30 },
    paymentType: "card", discount: 10, totalRefunded: 0, otherRefunded: 0,
    platformLaundryShare: 19, serviceFee: 10,
  });
  assert.equal(m.discountOffPlatform, 10);
  assert.equal(m.adminTotal, 19);
  assert.equal(11 + m.adminTotal, m.customerNet);
});

test("ramp order: the share is already on the laundry after discount, nothing taken off twice", () => {
  // £30 laundry, £4.50 off, ramp step 2 (50/50 of £25.50).
  const m = orderMoneySplit({
    totals: { minimumTopUp: 0, keptMinimum: 0, beforeDiscount: 40, afterDiscount: 35.5 },
    paymentType: "cash", discount: 4.5, totalRefunded: 0, otherRefunded: 0,
    platformLaundryShare: 12.75, serviceFee: 10, revenueRampStep: 2,
  });
  assert.equal(m.discountOffPlatform, 0);
  assert.equal(m.adminTotal, 22.75);
  assert.equal(12.75 + m.adminTotal, m.customerNet);
});

test("after refunds: shop and admin each lose their part, a cancelled order earns nobody", () => {
  const base = { shopTotal: 28, adminTotal: 12 };
  assert.deepEqual(afterRefunds({ ...base, takenFrom: { shop: 7, platform: 3 } }), {
    shopRefunded: 7, adminRefunded: 3, shopKeeps: 21, adminKeeps: 9,
  });
  const none = afterRefunds({ ...base, takenFrom: null });
  assert.deepEqual([none.shopKeeps, none.adminKeeps], [28, 12]);
  const full = afterRefunds({ ...base, takenFrom: { shop: 20, platform: 12 }, fullyRefunded: true });
  assert.deepEqual([full.shopKeeps, full.adminKeeps], [0, 0]);
  const off = afterRefunds({ ...base, cancelled: true });
  assert.deepEqual([off.shopKeeps, off.adminKeeps], [0, 0]);
});
