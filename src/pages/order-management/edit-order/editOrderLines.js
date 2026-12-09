/**
 * Item lines for the admin Edit order page — the same model as the shop app.
 *
 * One catalog item (subCategory) has:
 *   - `quantity`: every unit of that item on the order;
 *   - `lines`: add-on lines, each `{ key, items, addOns: [{ id, name, price, items, instructions, pieces }] }`.
 * The plain units (no add-ons) are `quantity − Σ lines.items`.
 *
 * Clicking the item row adds a plain unit. "Add-ons" on the plain item works
 * on its plain units (all of them, as in the shop app), so they become one
 * add-on line instead of a new line per click. Choosing an add-on on a
 * multi-piece line puts it on every piece. Each line has its own quantity.
 * Saved as one `services` entry per item with `serviceLines` (add-on lines
 * first, then the plain line).
 */

let keySeq = 0;
export const newLineKey = () => `line-${Date.now()}-${(keySeq += 1)}`;

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/** Piece numbers 1..n, sorted, unique, within the line; null when unknown/empty. */
export function cleanPieces(raw, lineItems) {
  let list = raw;
  if (typeof raw === "string") {
    try {
      list = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!Array.isArray(list)) return null;
  const max = num(lineItems) || Infinity;
  const out = [...new Set(list.map(Number))]
    .filter((p) => Number.isInteger(p) && p >= 1 && p <= max)
    .sort((a, b) => a - b);
  return out.length ? out : null;
}

export function linesItemCount(item) {
  return (item?.lines || []).reduce((s, l) => s + num(l.items), 0);
}

export function plainQty(item) {
  return Math.max(0, num(item?.quantity) - linesItemCount(item));
}

export function addOnAmount(addOn) {
  return num(addOn?.items) * num(addOn?.price);
}

export function lineTotal(line, unitPrice) {
  return (
    num(line?.items) * num(unitPrice) +
    (line?.addOns || []).reduce((s, a) => s + addOnAmount(a), 0)
  );
}

/** Whole item: every unit at the item price, plus every add-on. */
export function itemTotal(item) {
  const base = num(item?.quantity) * num(item?.unitPrice);
  return (item?.lines || []).reduce(
    (s, l) => s + (l.addOns || []).reduce((t, a) => t + addOnAmount(a), 0),
    base
  );
}

function mapAddOn(a, lineItems) {
  const id = a?.addOnServiceId ?? a?.addOnService?.id ?? a?.id;
  if (id == null) return null;
  const pieces = lineItems > 1 ? cleanPieces(a?.pieces, lineItems) : null;
  return {
    id: Number(id),
    name: a?.addOnService?.name || a?.name || "Add-on",
    price: num(a?.price ?? a?.addOnService?.price),
    items: pieces ? pieces.length : Math.max(1, num(a?.items) || 1),
    instructions: String(a?.instructions || "").trim() || null,
    pieces,
  };
}

/**
 * Build `{ quantity, lines }` from a saved order row (customerSelectedService
 * with `serviceLines` and `addOns`). Plain saved lines fold into the plain count.
 * Older rows without `serviceLines`: their add-ons become one line of all units.
 */
export function linesFromSelected(selected) {
  const quantity = Math.max(0, num(selected?.items));
  const addOns = Array.isArray(selected?.addOns) ? selected.addOns : [];
  const saved = Array.isArray(selected?.serviceLines) ? selected.serviceLines : [];
  const lines = [];

  if (saved.length) {
    const sorted = [...saved].sort((a, b) => num(a.lineNum) - num(b.lineNum));
    for (const sl of sorted) {
      const items = Math.max(0, num(sl.items));
      const own = addOns.filter(
        (a) => String(a?.customerSelectedServiceLineId) === String(sl.id)
      );
      const mapped = own.map((a) => mapAddOn(a, items)).filter(Boolean);
      if (mapped.length && items > 0) {
        lines.push({ key: `saved-${sl.id}`, items, addOns: mapped });
      }
    }
  } else if (addOns.length && quantity > 0) {
    const mapped = addOns.map((a) => mapAddOn(a, quantity)).filter(Boolean);
    if (mapped.length) lines.push({ key: "saved-legacy", items: quantity, addOns: mapped });
  }

  // Never more line units than the item has.
  let room = quantity;
  const fitted = [];
  for (const l of lines) {
    if (room <= 0) break;
    const items = Math.min(l.items, room);
    room -= items;
    fitted.push(items === l.items ? l : resizeLine(l, items));
  }
  return { quantity, lines: fitted };
}

const allPieces = (n) => Array.from({ length: n }, (_, i) => i + 1);

/** The add-on is on every piece of a line of `lineItems`, once each. */
export function onEveryPiece(addOn, lineItems) {
  const n = Math.max(1, num(lineItems));
  if (n === 1) return num(addOn?.items) === 1;
  const pieces = cleanPieces(addOn?.pieces, n);
  return pieces ? pieces.length === n : num(addOn?.items) >= n;
}

/**
 * Change a line's unit count; pieces past the new count go, add-ons with none left go.
 * A line that grows keeps an add-on that was on every piece on every piece.
 */
export function resizeLine(line, items) {
  const n = Math.max(1, num(items));
  const before = Math.max(1, num(line.items) || 1);
  const addOns = (line.addOns || [])
    .map((a) => {
      if (n > before && n > 1 && onEveryPiece(a, before)) {
        return { ...a, pieces: allPieces(n), items: n };
      }
      // Same as the shop app: on a 1-piece line pieces go (qty 1); without pieces the count stays.
      if (n === 1) return a.pieces ? { ...a, pieces: null, items: 1 } : { ...a, pieces: null };
      if (!a.pieces) return a;
      const pieces = cleanPieces(a.pieces, n);
      return pieces ? { ...a, pieces, items: pieces.length } : null;
    })
    .filter(Boolean);
  return { ...line, items: n, addOns };
}

/** Row click / "+" on the plain item: one more plain unit. "−" never touches add-on lines. */
export function bumpPlain(item, delta) {
  if (delta < 0 && plainQty(item) <= 0) return item;
  return { ...item, quantity: Math.max(0, num(item.quantity) + delta) };
}

/** Row click / "+" / "−" on an add-on line. A line at 0 is removed. */
export function bumpLine(item, key, delta) {
  const lines = item.lines || [];
  const idx = lines.findIndex((l) => l.key === key);
  if (idx === -1) return item;
  const next = num(lines[idx].items) + delta;
  const nextLines =
    next <= 0
      ? lines.filter((_, i) => i !== idx)
      : lines.map((l, i) => (i === idx ? resizeLine(l, next) : l));
  const quantity = Math.max(0, num(item.quantity) + (next <= 0 ? -num(lines[idx].items) : delta));
  return { ...item, quantity, lines: nextLines };
}

/** Add-ons that make a line "the same" as another: each on every piece once, same instructions. */
function sameAddOnsKey(line) {
  const n = Math.max(1, num(line?.items));
  const addOns = line?.addOns || [];
  if (!addOns.length || !addOns.every((a) => onEveryPiece(a, n))) return null;
  return addOns
    .map((a) => `${Number(a.id)}:${String(a.instructions || "").trim().toLowerCase()}`)
    .sort()
    .join("|");
}

/** Units the add-on window starts with for the plain item: all its plain units (at least 1). */
export function plainLineStart(item) {
  return Math.max(1, plainQty(item));
}

/**
 * Save the add-on window.
 * - New line (`key` null): its units come from the plain units first; any extra are added.
 *   When a line with the same add-ons (on every piece) is already there, the units join it.
 * - Existing line: the item count changes by the line's change.
 * - No add-ons chosen: an existing line goes back to plain units; a new one adds nothing.
 */
export function applyLineEdit(item, { key, items, addOns }) {
  const n = Math.max(1, num(items));
  const chosen = (addOns || []).filter((a) => num(a.items) > 0);
  const lines = item.lines || [];
  const idx = key ? lines.findIndex((l) => l.key === key) : -1;

  if (idx === -1) {
    if (!chosen.length) return item;
    const extra = Math.max(0, n - plainQty(item));
    const fresh = resizeLine({ key: newLineKey(), items: n, addOns: chosen }, n);
    const same = sameAddOnsKey(fresh);
    const twin = same ? lines.findIndex((l) => sameAddOnsKey(l) === same) : -1;
    return {
      ...item,
      quantity: num(item.quantity) + extra,
      lines:
        twin === -1
          ? [...lines, fresh]
          : lines.map((l, i) => (i === twin ? resizeLine(l, num(l.items) + n) : l)),
    };
  }

  if (!chosen.length) {
    // Units stay on the order as plain units.
    return { ...item, lines: lines.filter((_, i) => i !== idx) };
  }
  const delta = n - num(lines[idx].items);
  return {
    ...item,
    quantity: Math.max(0, num(item.quantity) + delta),
    lines: lines.map((l, i) => (i === idx ? resizeLine({ ...l, addOns: chosen }, n) : l)),
  };
}

/* ── Add-on window: clicking an add-on row adds one, never the item ───────── */

/**
 * One more of this add-on on a line of `lineItems` units.
 * First click: on a multi-unit line it goes on every piece (the shop app's tick);
 * Piece chips take pieces off. 1-unit line: count goes up (e.g. two stains).
 * Multi-unit line after that: the next piece without it is added (at most every piece).
 */
export function tapAddOn(draft, addOn, lineItems) {
  const n = Math.max(1, num(lineItems));
  const id = Number(addOn.id);
  const cur = draft.find((a) => a.id === id);
  if (!cur) {
    const base = {
      id,
      name: addOn.name,
      price: num(addOn.price),
      instructions: null,
    };
    return [...draft, n > 1 ? { ...base, items: n, pieces: allPieces(n) } : { ...base, items: 1, pieces: null }];
  }
  if (n === 1) {
    return draft.map((a) => (a.id === id ? { ...a, items: num(a.items) + 1 } : a));
  }
  // Pieces not known yet: count them as the first pieces (the shop app does the same).
  const have =
    cleanPieces(cur.pieces, n) ||
    Array.from({ length: Math.min(n, Math.max(0, num(cur.items))) }, (_, i) => i + 1);
  const free = [];
  for (let p = 1; p <= n; p += 1) if (!have.includes(p)) free.push(p);
  if (!free.length) return draft;
  const pieces = [...have, free[0]].sort((a, b) => a - b);
  return draft.map((a) => (a.id === id ? { ...a, pieces, items: pieces.length } : a));
}

/** One less; at 0 the add-on comes off. */
export function minusAddOn(draft, addOnId, lineItems) {
  const n = Math.max(1, num(lineItems));
  const id = Number(addOnId);
  const cur = draft.find((a) => a.id === id);
  if (!cur) return draft;
  if (n > 1 && cur.pieces) {
    const pieces = cur.pieces.slice(0, -1);
    return pieces.length
      ? draft.map((a) => (a.id === id ? { ...a, pieces, items: pieces.length } : a))
      : draft.filter((a) => a.id !== id);
  }
  const left = num(cur.items) - 1;
  return left > 0
    ? draft.map((a) => (a.id === id ? { ...a, items: left } : a))
    : draft.filter((a) => a.id !== id);
}

/** Piece chip: put the add-on on / take it off one piece. */
export function togglePiece(draft, addOnId, piece, lineItems) {
  const id = Number(addOnId);
  const cur = draft.find((a) => a.id === id);
  if (!cur) return draft;
  const have = cleanPieces(cur.pieces, lineItems) || [];
  const pieces = have.includes(piece)
    ? have.filter((p) => p !== piece)
    : [...have, piece].sort((a, b) => a - b);
  return pieces.length
    ? draft.map((a) => (a.id === id ? { ...a, pieces, items: pieces.length } : a))
    : draft.filter((a) => a.id !== id);
}

/** Line count changed inside the window (from `prevItems`): keep pieces inside the line. */
export function fitDraftToLine(draft, lineItems, prevItems = lineItems) {
  const n = Math.max(1, num(lineItems));
  return resizeLine({ items: Math.max(1, num(prevItems)), addOns: draft }, n).addOns.map((a) =>
    // 1 → many: an add-on that had a count gets that many first pieces.
    n > 1 && !a.pieces
      ? { ...a, pieces: cleanPieces(Array.from({ length: Math.min(n, num(a.items) || 1) }, (_, i) => i + 1), n), items: Math.min(n, num(a.items) || 1) }
      : a
  );
}

/** Request shape for one item: `{ items, serviceLines? , addOns }` (see backend syncInvoiceDraftServiceLines). */
export function itemLinesPayload(item) {
  const quantity = Math.max(0, num(item.quantity));
  const lines = (item.lines || []).filter((l) => num(l.items) > 0);
  if (!lines.length) return { items: quantity, addOns: [] };
  const serviceLines = lines.map((l, i) => ({
    lineNum: i + 1,
    items: num(l.items),
    addOns: (l.addOns || []).map((a) => {
      const out = { addOnServiceId: Number(a.id), items: num(a.items) || 1 };
      if (num(l.items) > 1 && a.pieces && a.pieces.length) {
        out.pieces = a.pieces;
        out.items = a.pieces.length;
      }
      if (a.instructions && String(a.instructions).trim()) {
        out.instructions = String(a.instructions).trim();
      }
      return out;
    }),
  }));
  const plain = plainQty(item);
  if (plain > 0) serviceLines.push({ lineNum: serviceLines.length + 1, items: plain, addOns: [] });
  return { items: quantity, serviceLines };
}
