import test from "node:test";
import assert from "node:assert/strict";
import { recurringTipScope } from "../src/shared/recurringTipScope.js";

test("open order: applies to this order and next orders", () => {
  const s = recurringTipScope({ appliesTo: "this_and_next", reason: null, canLowerTipForThisOrder: true });
  assert.equal(s.label, "Tip on each order: ");
  assert.equal(s.note, "Applies to this order (if not invoiced yet) and next orders.");
});

test("card already charged: can go up, not down", () => {
  const s = recurringTipScope({ appliesTo: "this_and_next", reason: null, canLowerTipForThisOrder: false });
  assert.match(s.note, /can go up here, not down/);
});

test("closed / invoiced / paid order: from the next order, Add extra tip", () => {
  for (const [reason, text] of [["closed", "delivered or closed"], ["invoiced", "invoiced"], ["paid", "paid"]]) {
    const s = recurringTipScope({ appliesTo: "next", reason });
    assert.equal(s.label, "Tip on future orders: ");
    assert.match(s.note, new RegExp(`already ${text}, so a change applies from the next order`));
    assert.match(s.note, /"Add extra tip"/);
  }
});

test("whole series (no order)", () => {
  assert.match(recurringTipScope(null).note, /every open order of the series/);
});
