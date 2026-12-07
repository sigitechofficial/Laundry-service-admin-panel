/**
 * Add-ons per piece: which pieces of an invoice line an add-on is on, and what an
 * on-hold piece takes off the bill when it goes back uncleaned.
 *
 * `pieces` on an invoice add-on is a list of 1-based piece numbers within its line
 * (null = not known, an older invoice). The live database can send it as JSON text.
 */

/** Piece numbers as sorted unique positive integers, or null when not known. */
export function parsePieces(raw) {
  let value = raw;
  if (typeof value === "string") {
    const text = value.trim();
    if (!text) return null;
    try {
      value = JSON.parse(text);
    } catch {
      return null;
    }
  }
  if (!Array.isArray(value)) return null;
  const nums = [...new Set(value.map(Number).filter((n) => Number.isInteger(n) && n > 0))].sort((a, b) => a - b);
  return nums.length ? nums : null;
}

/**
 * "piece 1", "pieces 1, 3", "all pieces" (when it is on every piece of a line of
 * more than one) or "" when not known.
 */
export function piecesLabel(raw, lineItems = null) {
  const pieces = parsePieces(raw);
  if (!pieces) return "";
  const n = Number(lineItems);
  if (Number.isInteger(n) && n > 1 && pieces.length >= n) return "all pieces";
  return pieces.length === 1 ? `piece ${pieces[0]}` : `pieces ${pieces.join(", ")}`;
}

/**
 * The pieces of a line for a "which piece?" choice: the server's list when it sent
 * one, else piece 1…n with no add-ons named.
 * @returns {Array<{ pieceNo: number, addOns: Array<{ name: string }>, amount: number|null }>}
 */
export function pieceChoices(option) {
  const n = Number(option?.items) || 0;
  const given = Array.isArray(option?.pieces) ? option.pieces : [];
  const out = [];
  for (let k = 1; k <= n; k += 1) {
    const p = given.find((x) => Number(x?.pieceNo) === k);
    out.push({
      pieceNo: k,
      addOns: Array.isArray(p?.addOns) ? p.addOns : [],
      amount: p?.amount != null && Number.isFinite(Number(p.amount)) ? Number(p.amount) : null,
    });
  }
  return out;
}

/**
 * What the on-hold card shows about the held piece.
 * @returns {null | {
 *   title: string,
 *   onPiece: string[],
 *   others: string[],
 *   amountOff: number|null,
 * }}
 */
export function holdPieceSummary(line) {
  if (!line) return null;
  const pieceNo = Number(line.targetPieceNo);
  const count = Number(line.pieceCount ?? line.target?.items);
  const known = Number.isInteger(pieceNo) && pieceNo > 0;
  if (!known) return null;
  const name = (a) => a?.name || "Add-on";
  const onPiece = (Array.isArray(line.pieceAddOns) ? line.pieceAddOns : []).map(name);
  const others = (Array.isArray(line.otherPiecesAddOns) ? line.otherPiecesAddOns : []).map((a) => {
    const where = piecesLabel(a?.pieces);
    return where ? `${name(a)} · ${where}` : name(a);
  });
  const amount = Number(line.amountOff);
  return {
    title: Number.isInteger(count) && count > 0 ? `Piece ${pieceNo} of ${count}` : `Piece ${pieceNo}`,
    onPiece,
    others,
    amountOff: line.amountOff != null && Number.isFinite(amount) ? amount : null,
  };
}

/** Body for PATCH /admin/onHoldLine/:id when only the piece changes. */
export function changePieceBody(item, pieceNo) {
  const target = item?.line?.target;
  if (!target?.targetServiceRowId) return null;
  return {
    onHoldId: item.id,
    targetServiceRowId: target.targetServiceRowId,
    targetLineNum: target.targetLineNum ?? null,
    targetPieceNo: Number(pieceNo) || null,
  };
}

/** A piece can be chosen when the hold is open and its line has more than one piece. */
export function canChangePiece(item) {
  const line = item?.line;
  if (!line || item?.handledByShop || line.lineStatus === "done") return false;
  // One hold = one piece; an older hold of several pieces has no single piece.
  if ((Number(item?.pieces) || 1) !== 1) return false;
  return (Number(line.target?.items) || 0) > 1;
}
