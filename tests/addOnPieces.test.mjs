import test from "node:test";
import assert from "node:assert/strict";
import {
  parsePieces,
  piecesLabel,
  pieceChoices,
  holdPieceSummary,
  changePieceBody,
  canChangePiece,
} from "../src/shared/addOnPieces.js";

test("parsePieces reads arrays and JSON text, null when unknown", () => {
  assert.deepEqual(parsePieces([2, 1, 2]), [1, 2]);
  assert.deepEqual(parsePieces("[3,1]"), [1, 3]);
  assert.equal(parsePieces(null), null);
  assert.equal(parsePieces(""), null);
  assert.equal(parsePieces("not json"), null);
  assert.equal(parsePieces([]), null);
  assert.deepEqual(parsePieces([0, -1, "2", 1.5]), [2]);
});

test("piecesLabel", () => {
  assert.equal(piecesLabel([1]), "piece 1");
  assert.equal(piecesLabel("[1,3]"), "pieces 1, 3");
  assert.equal(piecesLabel([1, 2], 2), "all pieces");
  assert.equal(piecesLabel([1], 2), "piece 1");
  assert.equal(piecesLabel(null, 2), "");
});

test("pieceChoices uses the server's pieces, else 1..n", () => {
  const option = {
    items: 2,
    pieces: [{ pieceNo: 1, addOns: [{ name: "Re-Clean" }, { name: "Stain Removal" }], amount: 21 }],
  };
  const out = pieceChoices(option);
  assert.equal(out.length, 2);
  assert.deepEqual(out[0].addOns.map((a) => a.name), ["Re-Clean", "Stain Removal"]);
  assert.equal(out[0].amount, 21);
  assert.deepEqual(out[1], { pieceNo: 2, addOns: [], amount: null });
  assert.deepEqual(pieceChoices(null), []);
});

test("holdPieceSummary: piece known", () => {
  const s = holdPieceSummary({
    targetPieceNo: 1,
    pieceCount: 2,
    pieceAddOns: [{ name: "Re-Clean" }, { name: "Stain Removal" }],
    otherPiecesAddOns: [{ name: "Stain Removal", pieces: [2] }],
    amountOff: 21.5,
  });
  assert.equal(s.title, "Piece 1 of 2");
  assert.deepEqual(s.onPiece, ["Re-Clean", "Stain Removal"]);
  assert.deepEqual(s.others, ["Stain Removal · piece 2"]);
  assert.equal(s.amountOff, 21.5);
});

test("holdPieceSummary: legacy hold has no piece", () => {
  assert.equal(holdPieceSummary({ targetPieceNo: null, target: { items: 2 } }), null);
  assert.equal(holdPieceSummary(null), null);
});

test("changePieceBody keeps the line and names the piece", () => {
  const item = { id: 9, line: { target: { targetServiceRowId: 5, targetLineNum: 2, items: 2 } } };
  assert.deepEqual(changePieceBody(item, 2), { onHoldId: 9, targetServiceRowId: 5, targetLineNum: 2, targetPieceNo: 2 });
  assert.equal(changePieceBody({ id: 1, line: {} }, 1), null);
});

test("canChangePiece only for open one-piece holds on multi-piece lines", () => {
  const line = { lineStatus: "ok", target: { items: 2 } };
  assert.equal(canChangePiece({ pieces: 1, line }), true);
  assert.equal(canChangePiece({ pieces: 2, line }), false);
  assert.equal(canChangePiece({ pieces: 1, handledByShop: true, line }), false);
  assert.equal(canChangePiece({ pieces: 1, line: { lineStatus: "done", target: { items: 2 } } }), false);
  assert.equal(canChangePiece({ pieces: 1, line: { lineStatus: "ok", target: { items: 1 } } }), false);
});
