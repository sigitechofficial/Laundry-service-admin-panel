import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import {
  RECEIPT_QR_CAPTION,
  addOnNote,
  noteText,
  receiptQrHtml,
  receiptUrl,
  shopLineNotes,
  tagAddOnsText,
  tagNoteRows,
} from "../src/shared/receiptNotes.js";
import { buildShopReceipt, shopReceiptHtml, shopReceiptLines } from "../src/pages/order-management/invoice/shopReceipt.js";

/*
 * Shop notes (per service line, with or without add-ons, and per add-on) and the
 * receipt QR on every admin print: shop receipt (default), 58 mm thermal, A4,
 * the invoice modal's data and garment tags.
 */

// invoiceView.js uses Vite-style imports (no extensions, import.meta.env):
// bundle it once for Node.
const outDir = mkdtempSync(join(tmpdir(), "admin-invoice-view-"));
const outFile = join(outDir, "invoiceView.mjs");
await build({
  entryPoints: [new URL("../src/pages/order-management/invoice/invoiceView.js", import.meta.url).pathname],
  bundle: true,
  format: "esm",
  platform: "node",
  outfile: outFile,
  logLevel: "silent",
  define: { "import.meta.env": JSON.stringify({ DEV: false, PROD: true, MODE: "test" }) },
});
const { buildInvoiceView, a4InvoiceHtml, thermalInvoiceHtml, tagsInvoiceHtml, invoicePrintHtml } = await import(
  pathToFileURL(outFile).href
);
test.after(() => rmSync(outDir, { recursive: true, force: true }));

const LONG = "Re-sew the hem by hand with matching thread ".repeat(5).trim();

/** admin/invoiceCreation data, as the backend sends it. */
function invoice({ orderTrackId = "2251-482913", serviceLines, addOns } = {}) {
  return {
    id: 2251,
    orderTrackId,
    customer: { firstName: "Ada", lastName: "Lovelace", email: "ada@example.com" },
    paymentType: "card",
    paymentSummary: { currency: "GBP", currencySymbol: "£" },
    billingDetail: { serviceCharge: 2.5, upfrontAmount: 0, discount: 0 },
    customerSelectedServices: [
      {
        id: 41,
        items: 3,
        categoryPrice: 9,
        service: { name: "Dry Clean" },
        subCategory: { name: "Wool Trousers", price: 9, unitCount: 1 },
        addOns: addOns ?? [
          { id: 1, addOnServiceId: 7, price: 2, items: 2, instructions: " Wine on <left> leg ", addOnService: { name: "Stain removal" } },
          { id: 2, addOnServiceId: 8, price: 1, items: 1, instructions: null, addOnService: { name: "Crease" } },
        ],
        serviceLines: serviceLines ?? [
          { id: 1, lineNum: 1, items: 2, instructions: "No starch" },
          { id: 2, lineNum: 2, items: 1, instructions: "  " },
        ],
      },
    ],
  };
}

test("receipt link: only for a real order number", () => {
  assert.equal(receiptUrl("2251-482913"), "https://www.justdrycleans.com/r/2251-482913");
  assert.equal(receiptUrl(" 7-0001 "), "https://www.justdrycleans.com/r/7-0001");
  for (const bad of [undefined, null, "", "INV-12", "2251", "0-123456", "2251-12", "2251-482913/1", "a-123456", "12345678901-123456"]) {
    assert.equal(receiptUrl(bad), null, String(bad));
  }
});

test("notes: trimmed, blank = none, split services say which line", () => {
  assert.equal(noteText(" a\r\nb "), "a\nb");
  assert.equal(noteText({}), "");
  assert.equal(addOnNote({ instructions: " Gold " }), "Gold");
  assert.equal(addOnNote({ instruction: "Old key" }), "Old key");
  assert.equal(addOnNote(null), "");
  assert.deepEqual(shopLineNotes({ serviceLines: [{ lineNum: 1, items: 3, instructions: "Press" }] }), ["Press"]);
  assert.deepEqual(
    shopLineNotes({
      serviceLines: [
        { lineNum: 3, instructions: "Hand finish" },
        { lineNum: 1, items: 2, instructions: "" },
        { lineNum: 2, items: 1, instructions: "Button missing" },
      ],
    }),
    ["Line 2 · 1 item: Button missing", "Line 3: Hand finish"],
  );
  for (const svc of [undefined, {}, { serviceLines: null }, { serviceLines: "x" }, { serviceLines: [null, 2] }]) {
    assert.deepEqual(shopLineNotes(svc), []);
  }
});

test("invoice view carries the notes and the receipt link", () => {
  const view = buildInvoiceView(invoice());
  const [item] = view.items;
  assert.deepEqual(item.lineNotes, ["Line 1 · 2 items: No starch"]);
  assert.equal(item.addOns[0].instruction, "Wine on <left> leg");
  assert.equal(item.addOns[1].instruction, "");
  assert.equal(view.orderTrackId, "2251-482913");
  assert.equal(view.receiptUrl, "https://www.justdrycleans.com/r/2251-482913");

  // A note on a line without add-ons is kept too.
  const noAddOns = buildInvoiceView(invoice({ addOns: [], serviceLines: [{ lineNum: 1, items: 3, instructions: "Fold, no hanger" }] }));
  assert.deepEqual(noAddOns.items[0].lineNotes, ["Fold, no hanger"]);
  assert.deepEqual(noAddOns.items[0].addOns, []);

  // Older servers: no serviceLines.
  const old = buildInvoiceView(invoice({ serviceLines: [] }));
  assert.deepEqual(old.items[0].lineNotes, []);
});

test("shop receipt (default print): notes under their line / add-on, then the QR", () => {
  const view = buildInvoiceView(invoice());
  const r = view.receipt;
  assert.equal(r.qrUrl, "https://www.justdrycleans.com/r/2251-482913");
  assert.deepEqual(r.items[0].notes, ["Line 1 · 2 items: No starch"]);
  assert.equal(r.items[0].addons[0].note, "Wine on <left> leg");

  const lines = shopReceiptLines(r);
  const texts = lines.map((l) => l.text ?? `[${l.kind}]`);
  const at = (t) => texts.indexOf(t);
  assert.ok(at("  Note: Line 1 · 2 items: No starch") > at("3x Dry Clean - Wool Trousers"));
  assert.ok(at("  Note: Line 1 · 2 items: No starch") < at("  + 2x Stain removal"));
  assert.equal(at("    Note: Wine on <left> leg"), at("  + 2x Stain removal") + 3);
  // Crease has no note: nothing extra after it.
  assert.equal(texts[at("  + Crease") + 3], "[divider]");
  const qr = lines.findIndex((l) => l.kind === "qr");
  assert.ok(qr > at("BALANCE DUE"));
  assert.equal(lines[qr].data, "https://www.justdrycleans.com/r/2251-482913");
  assert.equal(texts[qr + 1], RECEIPT_QR_CAPTION);
  assert.ok(qr < at("Thank you for choosing Just Dry Cleans"));

  const html = shopReceiptHtml(r, { origin: "" });
  assert.match(html, /<div class="qr"><svg [^>]*width="34mm"/);
  assert.match(html, /Scan to view your order/);
  assert.match(html, /Note: Wine on &lt;left&gt; leg/);
  assert.ok(!html.includes("<left>"));
  // Wrapped notes hang under the note text.
  assert.match(html, /style="padding-left:8ch;text-indent:-8ch">  Note: Line 1/);
  assert.match(html, /style="padding-left:10ch;text-indent:-10ch">    Note: Wine/);
});

test("no order number: no QR anywhere, the rest prints", () => {
  const view = buildInvoiceView(invoice({ orderTrackId: "" }));
  assert.equal(view.receiptUrl, null);
  assert.equal(view.receipt.qrUrl, null);
  assert.ok(!shopReceiptLines(view.receipt).some((l) => l.kind === "qr"));
  for (const html of [shopReceiptHtml(view.receipt, { origin: "" }), a4InvoiceHtml(view), thermalInvoiceHtml(view)]) {
    assert.ok(!html.includes("<svg"));
    assert.ok(!html.includes(RECEIPT_QR_CAPTION));
    assert.match(html, /No starch/);
  }
  assert.equal(receiptQrHtml("INV-12"), "");
});

test("A4 and 58 mm thermal: notes (escaped) and the QR", () => {
  const view = buildInvoiceView(invoice({ serviceLines: [{ lineNum: 1, items: 3, instructions: LONG }] }));
  const a4 = a4InvoiceHtml(view);
  assert.match(a4, new RegExp(`<div class="itemNote">Shop note: ${LONG}</div>`));
  assert.match(a4, /<div class="itemNote">Note: Wine on &lt;left&gt; leg<\/div>/);
  assert.match(a4, /\.itemNote\{[^}]*word-break:break-word/);
  assert.match(a4, /<div class="qrRow"><div class="receipt-qr"[^>]*><div[^>]*><svg [^>]*width="30mm"/);
  assert.ok(a4.includes(RECEIPT_QR_CAPTION));

  const thermal = thermalInvoiceHtml(view);
  assert.match(thermal, new RegExp(`<div class="note">Note: ${LONG}</div>`));
  assert.match(thermal, /<div class="note addon">Note: Wine on &lt;left&gt; leg<\/div>/);
  assert.match(thermal, /<svg [^>]*width="34mm"/);
  assert.ok(thermal.includes(RECEIPT_QR_CAPTION));
  assert.equal(invoicePrintHtml(view, "thermal"), thermal);
  assert.equal(invoicePrintHtml(view, "a4"), a4);
  assert.match(invoicePrintHtml(view, "receipt"), /Scan to view your order/);
});

test("garment tags: add-on notes, the line's note and the customer's choices", () => {
  const tag = {
    printIndex: 1,
    orderTrackId: "2251-482913",
    customerName: "Ada Lovelace",
    subCategoryName: "Wool Trousers",
    subCategoryPrice: 9,
    serviceOrder: 1,
    addOnsDisplay: "Stain removal x2: Wine on left leg, Crease x1",
    lineInstructions: "No <starch>",
    customerPreferences: ["Mixed Wash: 30C", " ", "Instructions: Gentle"],
  };
  assert.deepEqual(tagNoteRows(tag), [
    { kind: "note", text: "NOTE: No <starch>" },
    { kind: "preference", text: "Mixed Wash: 30C" },
    { kind: "preference", text: "Instructions: Gentle" },
  ]);
  assert.deepEqual(tagNoteRows({}), []);
  assert.equal(tagAddOnsText(tag), "Stain removal x2: Wine on left leg, Crease x1");
  assert.equal(
    tagAddOnsText({ addOns: [{ name: "Zip", items: 1, instructions: "gold" }, { addOnService: { name: "Crease" }, qty: 2 }] }),
    "Zip x1: gold, Crease x2",
  );
  assert.equal(tagAddOnsText({}), "No add-ons");

  const html = tagsInvoiceHtml({ orderTrackId: "2251-482913", totalTags: 1, tags: [tag] }, "£");
  assert.match(html, /<div class="muted">Stain removal x2: Wine on left leg, Crease x1<\/div>/);
  assert.match(html, /<div class="note">NOTE: No &lt;starch&gt;<\/div>/);
  assert.match(html, /<div class="pref">Mixed Wash: 30C<\/div>/);
  // Older label data: no note rows.
  const plain = tagsInvoiceHtml({ tags: [{ ...tag, lineInstructions: null, customerPreferences: undefined }] });
  assert.ok(!plain.includes('class="note"'));
  assert.ok(!plain.includes('class="pref"'));
});

test("receipt QR block reads back to the link", () => {
  const html = receiptQrHtml("2251-482913", { size: "28mm" });
  assert.match(html, /^<div class="receipt-qr"/);
  assert.match(html, /aria-label="QR code: order 2251-482913"/);
  assert.match(html, /<svg [^>]*width="28mm" height="28mm"/);
  // Built from the same encoder the QR tests read back.
  const fresh = buildShopReceipt(buildInvoiceView(invoice()), invoice());
  assert.equal(fresh.qrUrl, receiptUrl("2251-482913"));
});
