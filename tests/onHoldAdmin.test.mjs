import test from "node:test";
import assert from "node:assert/strict";
import {
  RISK_OTHER,
  risksForItem,
  holdDescription,
  emptyHoldRow,
  holdRowIssue,
  buildHoldRecords,
  returnedBreakdown,
} from "../src/shared/onHoldAdmin.js";

const items = [
  {
    key: "1:2",
    serviceId: 1,
    subCategoryId: 2,
    serviceName: "Dry Clean",
    itemName: "Silk Dress",
    lines: [{ optionId: "10:0", targetServiceRowId: 10, targetLineNum: null, items: 3, onHold: 1, pieceAddressable: false, heldPieceNos: [] }],
  },
  {
    key: "1:3",
    serviceId: 1,
    subCategoryId: 3,
    serviceName: "Dry Clean",
    itemName: "Wool Trousers",
    lines: [
      { optionId: "11:1", targetServiceRowId: 11, targetLineNum: 1, items: 2, onHold: 1, pieceAddressable: true, piecesKnown: true, heldPieceNos: [1] },
      { optionId: "11:2", targetServiceRowId: 11, targetLineNum: 2, items: 1, onHold: 0, pieceAddressable: true, heldPieceNos: [] },
    ],
  },
];

test("risks follow the item, like the shop app", () => {
  const silk = risksForItem("Dry Clean", "Silk Dress");
  assert.equal(silk[0], "Delicate fabric may be damaged");
  assert.equal(silk.at(-1), RISK_OTHER);
  assert.ok(!risksForItem("Dry Clean", "Skirt").includes("Waterproofing may wear off"), "ski must not match skirt");
  assert.deepEqual(risksForItem("x", ""), []);
  assert.equal(holdDescription("Colour may run or fade", " faded collar "), "Risk: Colour may run or fade. Note: faded collar");
  assert.equal(holdDescription("r", "x".repeat(400)).length, 255);
});

test("form rows are checked", () => {
  const r = (over) => ({ ...emptyHoldRow(1), ...over });
  assert.equal(holdRowIssue(r({}), items, []), "Choose the item");
  assert.equal(holdRowIssue(r({ itemKey: "1:3" }), items, []), "Choose which line of the invoice");
  assert.equal(holdRowIssue(r({ itemKey: "1:3", optionId: "11:1" }), items, []), "Choose which piece");
  assert.equal(holdRowIssue(r({ itemKey: "1:3", optionId: "11:1", pieceNo: 1 }), items, []), "That piece is already on hold");
  assert.equal(holdRowIssue(r({ itemKey: "1:3", optionId: "11:1", pieceNo: 2 }), items, []), "Choose the risk");
  assert.equal(holdRowIssue(r({ itemKey: "1:2", pieces: 3, risk: "x" }), items, []), "Only 2 piece(s) of that line can still go on hold");
  const two = [r({ itemKey: "1:2", pieces: 2, risk: "x" }), { ...r({ itemKey: "1:2", pieces: 1, risk: "x" }), id: 2 }];
  assert.equal(holdRowIssue(two[1], items, two), "Every piece of that line is already on hold");
  assert.equal(holdRowIssue(r({ itemKey: "1:2", pieces: 1, risk: RISK_OTHER }), items, []), 'Write a note for "Other"');
  assert.equal(holdRowIssue(r({ itemKey: "1:2", pieces: 2, risk: RISK_OTHER, note: "seam" }), items, []), null);
});

test("same pieces: a count, not a piece", () => {
  const same = [{ ...items[0], key: "9:9", lines: [{ optionId: "20:0", targetServiceRowId: 20, items: 2, onHold: 0, pieceAddressable: true, piecesKnown: false, heldPieceNos: [] }] }];
  assert.equal(holdRowIssue({ ...emptyHoldRow(1), itemKey: "9:9", pieces: 2, risk: "x" }, same, []), null);
});

test("records: one per piece, photos by index", () => {
  const photo = { name: "a.jpg" };
  const rows = [
    { ...emptyHoldRow(1), itemKey: "1:2", pieces: 2, risk: "Colour may run or fade", note: "", photo },
    { ...emptyHoldRow(2), itemKey: "1:3", optionId: "11:1", pieceNo: 2, risk: RISK_OTHER, note: "seam open" },
  ];
  const { records, photos } = buildHoldRecords(55, rows, items);
  assert.equal(records.length, 3);
  assert.deepEqual(photos, [photo]);
  assert.equal(records[0].photoIndex, 0);
  assert.equal(records[1].photoIndex, 0);
  assert.equal(records[0].noOfItems, 1);
  assert.equal(records[0].targetServiceRowId, 10);
  assert.equal(records[2].photoIndex, null);
  assert.equal(records[2].targetPieceNo, 2);
  assert.equal(records[2].targetLineNum, 1);
  assert.equal(records[2].description, "Risk: Other (see note). Note: seam open");
  assert.equal(records[2].bookingId, 55);
});

test("returned breakdown: saved records, estimates, pending", () => {
  const out = returnedBreakdown([
    { id: 1, customerAnswered: true, customerKeeps: true, handledByShop: true },
    {
      id: 2,
      serviceName: "Dry Clean",
      itemName: "Wool Trousers",
      customerAnswered: true,
      customerKeeps: false,
      handledByShop: true,
      returnReasonLabel: "I'll get it cleaned elsewhere",
      removal: { pieces: 1, unitPrice: 9, itemAmount: 9, pieceNo: 2, pieceCount: 3, addOns: [{ name: "Stain Removal", price: 4, units: 1, amount: 4 }], amount: 13 },
    },
    { id: 3, itemName: "Shirt", pieces: 1, customerAnswered: true, customerKeeps: false, handledByShop: true, line: { amountOff: 3.5 } },
    { id: 4, itemName: "Coat", pieces: 1, customerAnswered: true, customerKeeps: false, handledByShop: false, line: { amountOff: 12, target: { unitPrice: 12 } } },
    { id: 5, itemName: "Hat", customerAnswered: false, customerKeeps: null },
  ]);
  assert.equal(out.rows.length, 3);
  assert.equal(out.rows[0].piece, "Piece 2 of 3");
  assert.equal(out.rows[0].addOns[0].amount, 4);
  assert.equal(out.rows[0].estimated, false);
  assert.equal(out.rows[1].estimated, true);
  assert.equal(out.rows[1].amount, 3.5);
  assert.equal(out.rows[2].status, "pending");
  assert.equal(out.rows[2].itemAmount, 12);
  assert.equal(out.removedTotal, 16.5);
  assert.equal(out.pendingTotal, 12);
  assert.equal(out.pieces, 3);
  assert.equal(out.anyUnknown, false);
  assert.equal(returnedBreakdown(null).rows.length, 0);
  const pend = returnedBreakdown([
    {
      id: 9, itemName: "Trousers", pieces: 1, customerAnswered: true, customerKeeps: false, handledByShop: false,
      line: { amountOff: 11.5, target: { unitPrice: 7.5, items: 2, addOns: [{ addOnServiceId: 2, name: "Stain Removal", price: 4, items: 2, coversAllPieces: true }] } },
    },
    {
      id: 10, itemName: "Coat", pieces: 1, customerAnswered: true, customerKeeps: false, handledByShop: false,
      line: { amountOff: 20, target: { unitPrice: 12, items: 1, addOns: [] } },
    },
  ]);
  assert.deepEqual(pend.rows[0].addOns, [{ name: "Stain Removal", units: 1, price: 4, amount: 4 }]);
  assert.deepEqual(pend.rows[1].addOns, [], "parts that don't add up are left out");
  assert.equal(pend.pendingTotal, 31.5);
});
