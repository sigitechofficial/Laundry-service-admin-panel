/**
 * Office on-hold tools (admin order page):
 *  - risks to pick when the office puts an item on hold (same list as the shop app,
 *    justlaundryAgent lib/Data/onhold_risks.dart), saved as "Risk: … Note: …";
 *  - checking the "Put items on hold" form and turning it into the records the backend
 *    takes (POST admin/onHoldAdd, one record per piece like the shop app);
 *  - the "Returned uncleaned" breakdown for the Payment card.
 */

export const RISK_OTHER = "Other (see note)";
export const DESCRIPTION_MAX = 255;

const GENERAL = [
  "Stain may not fully come out",
  "Existing tear, hole or damage",
  "Colour may run or fade",
  "Missing or loose buttons",
  "No care label",
];

const BY_ITEM = [
  { words: ["bead", "sequin", "embellish", "wedding", "evening", "prom", "sherwani", "sari", "lehenga", "party"], risks: ["Beads, sequins or embellishments may come loose"] },
  { words: ["leather", "suede", "sheepskin", "shearling", "fur"], risks: ["Colour or texture may change", "May stiffen or crack"] },
  { words: ["feather", "down", "duvet", "pillow", "puffer", "quilt", "topper"], risks: ["Filling may clump or leak"] },
  { words: ["silk", "cashmere", "wool", "velvet", "delicate", "lace", "chiffon", "satin", "georgette", "crepe", "tulle"], risks: ["Delicate fabric may be damaged", "May shrink"] },
  { words: ["wash", "laundry", "sheet", "valance", "towel", "cotton", "linen", "bed", "bedspread", "blanket", "napkin", "tablecloth", "t-shirt", "t shirt", "knit", "jumper", "cardigan"], risks: ["May shrink"] },
  { words: ["wax", "ski", "waterproof", "motorcycle", "raincoat"], risks: ["Waterproofing may wear off"] },
  { words: ["pleat"], risks: ["Pleats may soften"] },
  { words: ["curtain"], risks: ["May shrink", "Sun-weakened fabric may tear"] },
  { words: ["alteration", "repair"], risks: ["Old stitch marks may show", "Fabric is worn and may not hold the repair"] },
];

const WHOLE_WORDS = new Set(["ski", "down", "bed", "fur", "sari"]);

function matches(text, word) {
  const w = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = WHOLE_WORDS.has(word) ? new RegExp(`\\b${w}(s)?\\b`) : new RegExp(`(^|[^a-z])${w}`);
  return re.test(text);
}

/** Risks for an item: item-specific first, then general, then "Other". */
export function risksForItem(serviceName, itemName) {
  if (!String(itemName || "").trim()) return [];
  const text = `${String(serviceName || "").toLowerCase()} ${String(itemName).toLowerCase()}`;
  const out = [];
  BY_ITEM.forEach((g) => {
    if (g.words.some((w) => matches(text, w))) g.risks.forEach((r) => { if (!out.includes(r)) out.push(r); });
  });
  GENERAL.forEach((r) => { if (!out.includes(r)) out.push(r); });
  out.push(RISK_OTHER);
  return out;
}

/** "Risk: Colour may run or fade. Note: …" (the shop app's format), at most 255 chars. */
export function holdDescription(risk, note) {
  return `Risk: ${String(risk || "").trim()}. Note: ${String(note || "").trim()}`.slice(0, DESCRIPTION_MAX);
}

/** A blank form row. */
export function emptyHoldRow(id) {
  return { id, itemKey: "", optionId: "", pieceNo: null, pieces: 1, risk: "", note: "", photo: null };
}

/** The item and line a row points at (line chosen, or the item's only line). */
export function rowTarget(row, items) {
  const item = (items || []).find((i) => i.key === row.itemKey) || null;
  if (!item) return { item: null, line: null };
  const lines = item.lines || [];
  const line = lines.length === 1 ? lines[0] : lines.find((l) => l.optionId === row.optionId) || null;
  return { item, line };
}

/**
 * The office names the piece when the line's pieces differ and the add-ons say which
 * is which. Same pieces (no add-ons, or the same on every piece): just how many.
 */
export function needsPiece(line) {
  return Boolean(line && Number(line.items) > 1 && line.pieceAddressable && line.piecesKnown);
}

/** Pieces of a line still free to go on hold, after other rows of this form. */
export function freeOnLine(line, rows, exceptRowId) {
  if (!line) return 0;
  const taken = (rows || [])
    .filter((r) => r.id !== exceptRowId && r.optionId === line.optionId)
    .reduce((s, r) => s + (Number(r.pieces) || 0), 0);
  return Math.max(0, (Number(line.items) || 0) - (Number(line.onHold) || 0) - taken);
}

/** What is wrong with one row (null when fine). */
export function holdRowIssue(row, items, rows) {
  const { item, line } = rowTarget(row, items);
  if (!item) return "Choose the item";
  if (!line) return "Choose which line of the invoice";
  const pieces = Number(row.pieces);
  if (needsPiece(line)) {
    if (!row.pieceNo) return "Choose which piece";
    if ((line.heldPieceNos || []).includes(Number(row.pieceNo))) return "That piece is already on hold";
    const same = (rows || []).some((r) => r.id !== row.id && r.optionId === line.optionId && Number(r.pieceNo) === Number(row.pieceNo));
    if (same) return "That piece is already in this list";
  } else if (!Number.isInteger(pieces) || pieces < 1) {
    return "Enter how many pieces";
  }
  const free = freeOnLine(line, rows.map((r) => ({ ...r, optionId: rowTarget(r, items).line?.optionId })), row.id);
  const want = needsPiece(line) ? 1 : pieces;
  if (want > free) return free > 0 ? `Only ${free} piece(s) of that line can still go on hold` : "Every piece of that line is already on hold";
  if (!row.risk) return "Choose the risk";
  if (row.risk === RISK_OTHER && !String(row.note || "").trim()) return "Write a note for \"Other\"";
  return null;
}

/**
 * Records for POST admin/onHoldAdd and the photos to send (in photoIndex order).
 * Several pieces of one row become one record each (one answer per piece, like the
 * shop app); they share the row's photo.
 */
export function buildHoldRecords(bookingId, rows, items) {
  const records = [];
  const photos = [];
  (rows || []).forEach((row) => {
    const { item, line } = rowTarget(row, items);
    if (!item || !line) return;
    let photoIndex = null;
    if (row.photo) {
      photoIndex = photos.length;
      photos.push(row.photo);
    }
    const base = {
      bookingId: Number(bookingId),
      serviceId: item.serviceId,
      subCategoryId: item.subCategoryId,
      noOfItems: 1,
      description: holdDescription(row.risk, row.note),
      targetServiceRowId: line.targetServiceRowId,
      targetLineNum: line.targetLineNum ?? null,
      photoIndex,
    };
    if (needsPiece(line)) {
      records.push({ ...base, targetPieceNo: Number(row.pieceNo) });
      return;
    }
    const n = Math.max(1, Number(row.pieces) || 1);
    for (let i = 0; i < n; i += 1) records.push({ ...base });
  });
  return { records, photos };
}

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

/**
 * Add-ons that go with a hold not yet taken off (same rule as the server's amountOff):
 * the named piece's add-ons; else add-ons on every piece (one per piece, all units when
 * the whole line goes) and the ones ticked to remove.
 */
function estimateAddOns(line, pieces) {
  const shape = (a, units) => ({
    name: a.name || "Add-on",
    units,
    price: round2(a.price),
    amount: round2((Number(a.price) || 0) * units),
  });
  if (Array.isArray(line.pieceAddOns) && line.pieceAddOns.length) {
    return line.pieceAddOns.map((a) => shape(a, Number(a.units) || 1));
  }
  const target = line.target || {};
  const lineItems = Number(target.items) || 0;
  const ticked = (line.removeAddOnIds || []).map(Number);
  const out = [];
  (Array.isArray(target.addOns) ? target.addOns : []).forEach((a) => {
    const all = Number(a.items) || 0;
    let units = 0;
    if (a.coversAllPieces) units = lineItems > 0 && pieces >= lineItems ? Math.max(all, pieces) : pieces;
    else if (ticked.includes(Number(a.addOnServiceId))) units = Math.min(pieces, all);
    if (units > 0) out.push(shape(a, units));
  });
  return out;
}

/**
 * Items the customer asked to get back uncleaned, with what each takes off the bill.
 * `removed`: the shop has taken it off (saved record, or an estimate for holds removed
 * before records were kept); `pending`: comes off when the shop finishes the hold.
 */
export function returnedBreakdown(onHoldItems) {
  const rows = [];
  (Array.isArray(onHoldItems) ? onHoldItems : []).forEach((it) => {
    if (!it?.customerAnswered || it.customerKeeps !== false) return;
    const name = [it.serviceName, it.itemName].filter(Boolean).join(" · ") || "Item";
    const rec = it.removal || null;
    const line = it.line || {};
    let pieces;
    let unitPrice = null;
    let itemAmount = null;
    let addOns;
    let amount;
    let estimated = false;
    if (rec) {
      pieces = Number(rec.pieces) || 0;
      unitPrice = round2(rec.unitPrice);
      itemAmount = round2(rec.itemAmount);
      addOns = (rec.addOns || []).map((a) => ({
        name: a.name || "Add-on",
        units: Number(a.units) || 0,
        price: round2(a.price),
        amount: round2(a.amount),
      }));
      amount = round2(rec.amount);
    } else {
      estimated = true;
      pieces = Number(it.pieces) || 1;
      const off = Number(line.amountOff);
      amount = line.amountOff != null && Number.isFinite(off) ? round2(off) : null;
      const target = line.target || {};
      if (target.unitPrice != null) {
        unitPrice = round2(target.unitPrice);
        itemAmount = round2(unitPrice * pieces);
      }
      addOns = estimateAddOns(line, pieces);
      // Only show the parts when they add up to the amount the server worked out.
      const parts = round2((itemAmount || 0) + addOns.reduce((s, a) => s + a.amount, 0));
      if (amount != null && (itemAmount == null || parts !== amount)) addOns = [];
    }
    const pieceNo = Number(rec?.pieceNo ?? line.targetPieceNo) || null;
    const pieceCount = Number(rec?.pieceCount ?? line.pieceCount) || null;
    rows.push({
      id: it.id,
      name,
      piece: pieceNo ? (pieceCount > 1 ? `Piece ${pieceNo} of ${pieceCount}` : null) : null,
      pieces,
      unitPrice,
      itemAmount,
      addOns,
      amount,
      estimated,
      status: it.handledByShop ? "removed" : "pending",
      reason: it.returnReasonLabel || null,
      customerNote: it.customerNote || null,
    });
  });
  const sum = (list) => round2(list.reduce((s, r) => s + (Number(r.amount) || 0), 0));
  const removed = rows.filter((r) => r.status === "removed");
  const pending = rows.filter((r) => r.status === "pending");
  return {
    rows,
    pieces: rows.reduce((s, r) => s + (Number(r.pieces) || 0), 0),
    removedTotal: sum(removed),
    pendingTotal: sum(pending),
    anyUnknown: rows.some((r) => r.amount == null),
  };
}
