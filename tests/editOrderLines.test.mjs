import test from "node:test";
import assert from "node:assert/strict";
import {
  applyLineEdit,
  bumpLine,
  bumpPlain,
  fitDraftToLine,
  itemLinesPayload,
  itemTotal,
  linesFromSelected,
  minusAddOn,
  plainLineStart,
  plainQty,
  onEveryPiece,
  tapAddOn,
  togglePiece,
} from "../src/pages/order-management/edit-order/editOrderLines.js";

const STAIN = { id: 5, name: "Stain removal", price: 3 };
const shirt = (extra = {}) => ({ id: 700, itemName: "Shirt", unitPrice: 4, quantity: 0, lines: [], ...extra });

test("row click adds plain units; − never goes below the plain count", () => {
  let it = bumpPlain(bumpPlain(shirt(), 1), 1);
  assert.equal(it.quantity, 2);
  assert.equal(plainQty(it), 2);
  it = applyLineEdit(it, { key: null, items: 1, addOns: tapAddOn([], STAIN, 1) });
  assert.equal(it.quantity, 2, "add-on line takes a plain unit, count unchanged");
  assert.equal(plainQty(it), 1);
  it = bumpPlain(bumpPlain(it, -1), -1);
  assert.equal(plainQty(it), 0);
  assert.equal(it.quantity, 1, "the add-on line is untouched");
});

test("add-ons on an item with no plain units add a new unit", () => {
  const it = applyLineEdit(shirt(), { key: null, items: 1, addOns: tapAddOn([], STAIN, 1) });
  assert.equal(it.quantity, 1);
  assert.equal(it.lines.length, 1);
  assert.equal(plainQty(it), 0);
});

test("clicking an add-on raises the add-on, not the item", () => {
  let d = tapAddOn([], STAIN, 1);
  d = tapAddOn(d, STAIN, 1);
  d = tapAddOn(d, STAIN, 1);
  assert.equal(d[0].items, 3);
  let it = applyLineEdit(shirt({ quantity: 1 }), { key: null, items: 1, addOns: d });
  assert.equal(it.quantity, 1);
  assert.equal(itemTotal(it), 4 + 3 * 3);
  d = minusAddOn(minusAddOn(minusAddOn(d, 5, 1), 5, 1), 5, 1);
  assert.deepEqual(d, []);
});

test("multi-piece line: first click puts the add-on on every piece; pieces come off by chip", () => {
  let d = tapAddOn([], STAIN, 3);
  assert.deepEqual(d[0].pieces, [1, 2, 3]);
  assert.equal(d[0].items, 3);
  assert.deepEqual(tapAddOn(d, STAIN, 3), d, "already on every piece");
  d = togglePiece(d, 5, 2, 3);
  assert.deepEqual(d[0].pieces, [1, 3]);
  d = tapAddOn(d, STAIN, 3);
  assert.deepEqual(d[0].pieces, [1, 2, 3]);
  d = togglePiece(d, 5, 2, 3);
  assert.deepEqual(fitDraftToLine(d, 2, 3)[0].pieces, [1]);
});

test("line row click / − change that line only; 0 removes it", () => {
  let it = applyLineEdit(shirt({ quantity: 2 }), { key: null, items: 1, addOns: tapAddOn([], STAIN, 1) });
  const key = it.lines[0].key;
  it = bumpLine(it, key, 1);
  assert.equal(it.lines[0].items, 2);
  assert.equal(it.quantity, 3);
  assert.equal(plainQty(it), 1);
  it = bumpLine(bumpLine(it, key, -1), key, -1);
  assert.equal(it.lines.length, 0);
  assert.equal(it.quantity, 1);
});

test("editing a line to no add-ons returns its units to plain", () => {
  let it = applyLineEdit(shirt({ quantity: 1 }), { key: null, items: 1, addOns: tapAddOn([], STAIN, 1) });
  it = applyLineEdit(it, { key: it.lines[0].key, items: 1, addOns: [] });
  assert.equal(it.lines.length, 0);
  assert.equal(it.quantity, 1);
});

test("payload: one entry per item with serviceLines, plain line last", () => {
  let it = shirt({ quantity: 3 });
  let d = tapAddOn(tapAddOn([], STAIN, 2), STAIN, 2);
  d = d.map((a) => ({ ...a, instructions: "  red wine " }));
  it = applyLineEdit(it, { key: null, items: 2, addOns: d });
  assert.deepEqual(itemLinesPayload(it), {
    items: 3,
    serviceLines: [
      { lineNum: 1, items: 2, addOns: [{ addOnServiceId: 5, items: 2, pieces: [1, 2], instructions: "red wine" }] },
      { lineNum: 2, items: 1, addOns: [] },
    ],
  });
  assert.deepEqual(itemLinesPayload(shirt({ quantity: 2 })), { items: 2, addOns: [] });
});

test("saved order rows: lines restored by line id, plain lines folded, legacy flat add-ons", () => {
  const saved = linesFromSelected({
    items: 3,
    serviceLines: [
      { id: 11, lineNum: 1, items: 2 },
      { id: 12, lineNum: 2, items: 1 },
    ],
    addOns: [
      { addOnServiceId: 5, items: 1, price: "3.00", pieces: "[2]", customerSelectedServiceLineId: 12, addOnService: { name: "Stain removal" } },
    ],
  });
  assert.equal(saved.quantity, 3);
  assert.equal(saved.lines.length, 1);
  assert.equal(saved.lines[0].items, 1);
  assert.equal(saved.lines[0].addOns[0].pieces, null, "1-piece line has no piece list");
  assert.equal(plainQty({ ...saved }), 2);

  const legacy = linesFromSelected({
    items: 2,
    addOns: [{ addOnServiceId: 5, items: 2, price: 3, addOnService: { name: "Stain removal" } }],
  });
  assert.equal(legacy.lines.length, 1);
  assert.equal(legacy.lines[0].items, 2);
  assert.equal(plainQty(legacy), 0);
});

test("line resize matches the shop app: pieces trimmed, 1-piece line → qty 1", () => {
  let it = shirt({ quantity: 0 });
  it = applyLineEdit(it, { key: null, items: 3, addOns: tapAddOn(tapAddOn([], STAIN, 3), STAIN, 3) });
  const key = it.lines[0].key;
  it = bumpLine(it, key, -1);
  assert.deepEqual(it.lines[0].addOns[0].pieces, [1, 2]);
  it = bumpLine(it, key, -1);
  assert.equal(it.lines[0].addOns[0].pieces, null);
  assert.equal(it.lines[0].addOns[0].items, 1);
  // 1-piece line with 3 stains grows: count kept, no pieces invented.
  let one = applyLineEdit(shirt(), { key: null, items: 1, addOns: tapAddOn(tapAddOn(tapAddOn([], STAIN, 1), STAIN, 1), STAIN, 1) });
  one = bumpLine(one, one.lines[0].key, 1);
  assert.equal(one.lines[0].addOns[0].items, 3);
  assert.equal(one.lines[0].addOns[0].pieces, null);
});

test("add-on without known pieces on a multi-piece line counts as its first pieces", () => {
  const legacy = [{ id: 5, name: "Stain removal", price: 3, items: 1, pieces: null }];
  assert.deepEqual(tapAddOn(legacy, STAIN, 3)[0].pieces, [1, 2]);
  const many = [{ id: 5, name: "Stain removal", price: 3, items: 3, pieces: null }];
  const fitted = fitDraftToLine(many, 2);
  assert.deepEqual(fitted[0].pieces, [1, 2]);
  assert.equal(fitted[0].items, 2);
});

const FOLDED = { id: 9, name: "Folded", price: 0 };

test("Add-ons on the plain item: all plain units become one line, no extra line per click", () => {
  let it = shirt({ quantity: 3 });
  const n = plainLineStart(it);
  assert.equal(n, 3);
  it = applyLineEdit(it, { key: null, items: n, addOns: tapAddOn([], FOLDED, n) });
  assert.equal(it.lines.length, 1);
  assert.equal(it.lines[0].items, 3);
  assert.equal(it.lines[0].addOns[0].items, 3);
  assert.equal(plainQty(it), 0);
  assert.equal(it.quantity, 3, "item count unchanged");
  assert.equal(plainLineStart(it), 1, "no plain units left: the next line adds one");
});

test("same add-ons again: the units join the existing line instead of a duplicate", () => {
  let it = applyLineEdit(shirt({ quantity: 2 }), { key: null, items: 2, addOns: tapAddOn([], FOLDED, 2) });
  it = bumpPlain(it, 1);
  it = applyLineEdit(it, { key: null, items: plainLineStart(it), addOns: tapAddOn([], FOLDED, 1) });
  assert.equal(it.lines.length, 1);
  assert.equal(it.lines[0].items, 3);
  assert.deepEqual(it.lines[0].addOns[0].pieces, [1, 2, 3]);
  assert.equal(it.lines[0].addOns[0].items, 3);
  assert.equal(it.quantity, 3);
  assert.equal(plainQty(it), 0);
  // Different add-ons, or an add-on on only some pieces: a line of its own.
  it = bumpPlain(it, 1);
  it = applyLineEdit(it, { key: null, items: 1, addOns: tapAddOn([], STAIN, 1) });
  assert.equal(it.lines.length, 2);
  assert.equal(it.quantity, 4);
});

test("a line that grows keeps an add-on that was on every piece on every piece", () => {
  let it = applyLineEdit(shirt({ quantity: 1 }), { key: null, items: 1, addOns: tapAddOn([], FOLDED, 1) });
  const key = it.lines[0].key;
  it = bumpLine(it, key, 1);
  assert.deepEqual(it.lines[0].addOns[0].pieces, [1, 2]);
  assert.equal(it.lines[0].addOns[0].items, 2);
  it = bumpLine(it, key, 1);
  assert.equal(it.lines[0].addOns[0].items, 3);
  assert.equal(it.quantity, 3);
  // Only on some pieces: stays on those.
  let part = applyLineEdit(shirt(), { key: null, items: 2, addOns: togglePiece(tapAddOn([], STAIN, 2), 5, 2, 2) });
  part = bumpLine(part, part.lines[0].key, 1);
  assert.deepEqual(part.lines[0].addOns[0].pieces, [1]);
  assert.equal(onEveryPiece({ items: 1, pieces: null }, 1), true);
  assert.equal(onEveryPiece({ items: 2, pieces: null }, 1), false);
});
