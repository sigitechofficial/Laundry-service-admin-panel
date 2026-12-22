/**
 * Shop notes and the receipt QR, shared by every invoice / receipt / tag the
 * admin prints (invoiceView.js, shopReceipt.js, InvoiceDocument.jsx).
 *
 * Notes come from `admin/invoiceCreation` (customerSelectedServices[]):
 *  - `serviceLines[].instructions`: the shop's note for one line of a service,
 *    with or without add-ons;
 *  - `addOns[].instructions`: the shop's note for an add-on.
 * Garment tags (`printLabelData`) carry `lineInstructions`, the add-on notes in
 * `addOnsDisplay` ("Zip x1: gold") and the customer's choices in
 * `customerPreferences`.
 *
 * The receipt QR holds https://www.justdrycleans.com/r/<orderTrackId>, the same
 * text as the shop app's receipt and the backend's receiptUrl: the customer's
 * app opens the order (else the website does), and the shop scanner reads it.
 */
import { qrSvg } from "./qrCode.js";

export const RECEIPT_ORIGIN = "https://www.justdrycleans.com";
export const RECEIPT_QR_CAPTION = "Scan to view your order";

/** Order number: <bookingId>-<digits> (backend TRACK_RE). */
const TRACK_RE = /^(\d{1,10})-\d{4,10}$/;

/** The text in a receipt's QR, or null when there is no valid order number. */
export function receiptUrl(orderTrackId) {
  const track = String(orderTrackId ?? "").trim();
  const m = TRACK_RE.exec(track);
  if (!m || !(Number(m[1]) > 0)) return null;
  return `${RECEIPT_ORIGIN}/r/${track}`;
}

/** A note as text: trimmed, Windows line breaks made plain; "" when blank or not text. */
export function noteText(value) {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string" && typeof value !== "number") return "";
  return String(value).replace(/\r\n?/g, "\n").trim();
}

/** The shop's note on an add-on, "" when none. */
export function addOnNote(addOn) {
  return noteText(addOn?.instructions ?? addOn?.instruction);
}

/**
 * The shop's notes for one service, in line order. A service split into several
 * lines says which line each note is for ("Line 2 · 1 item: …"); one line gives
 * the note as written. [] for older servers (no serviceLines) or no notes.
 */
export function shopLineNotes(service) {
  const raw = Array.isArray(service?.serviceLines) ? service.serviceLines : [];
  const lines = raw
    .filter((l) => l && typeof l === "object")
    .map((l, i) => {
      const num = Number.parseInt(l.lineNum, 10);
      const items = Number.parseInt(l.items, 10);
      return {
        lineNum: Number.isFinite(num) && num > 0 ? num : i + 1,
        items: Number.isFinite(items) && items > 0 ? items : null,
        note: noteText(l.instructions ?? l.instruction ?? l.note),
      };
    })
    .sort((a, b) => a.lineNum - b.lineNum);
  const split = lines.length > 1;
  return lines
    .filter((l) => l.note)
    .map((l) => {
      if (!split) return l.note;
      const count = l.items ? ` · ${l.items} ${l.items === 1 ? "item" : "items"}` : "";
      return `Line ${l.lineNum}${count}: ${l.note}`;
    });
}

export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * The receipt QR with its caption as HTML (inline SVG), or "" when the order has
 * no valid number. [size]: printed width of the code (CSS length).
 */
export function receiptQrHtml(orderTrackId, { size = "30mm", className = "receipt-qr" } = {}) {
  const url = receiptUrl(orderTrackId);
  if (!url) return "";
  const svg = qrSvg(url, { size, label: `QR code: order ${orderTrackId}` });
  if (!svg) return "";
  return (
    `<div class="${escapeHtml(className)}" style="text-align:center;margin:8px 0 4px">` +
    `<div style="display:inline-block;line-height:0">${svg}</div>` +
    `<div style="font-size:11px;margin-top:4px">${escapeHtml(RECEIPT_QR_CAPTION)}</div>` +
    `</div>`
  );
}

/**
 * A garment tag's extra rows, as printed under the add-ons: the shop's note for
 * the tag's line ("NOTE: …") and the customer's choices. Blank / missing → none.
 */
export function tagNoteRows(tag) {
  const rows = [];
  const note = noteText(tag?.lineInstructions);
  if (note) rows.push({ kind: "note", text: `NOTE: ${note}` });
  const prefs = Array.isArray(tag?.customerPreferences) ? tag.customerPreferences : [];
  for (const p of prefs) {
    const text = noteText(p);
    if (text) rows.push({ kind: "preference", text });
  }
  return rows;
}

/**
 * A tag's add-ons line: the server's `addOnsDisplay` ("Zip x1: gold, Crease x2"),
 * else built from `addOns[]` with each add-on's note; "No add-ons" when none.
 */
export function tagAddOnsText(tag) {
  const display = noteText(tag?.addOnsDisplay);
  if (display) return display;
  const list = Array.isArray(tag?.addOns) ? tag.addOns : [];
  const parts = list
    .filter((a) => a && typeof a === "object")
    .map((a) => {
      const qty = Number.parseInt(a.items ?? a.qty, 10);
      const name = noteText(a.name ?? a.addOnService?.name) || "Add-on";
      const label = `${name} x${Number.isFinite(qty) && qty > 0 ? qty : 1}`;
      const note = addOnNote(a);
      return note ? `${label}: ${note}` : label;
    });
  return parts.length ? parts.join(", ") : "No add-ons";
}
