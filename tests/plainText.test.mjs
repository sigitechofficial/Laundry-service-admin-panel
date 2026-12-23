import assert from "node:assert/strict";
import { it } from "node:test";
import {
  unsupportedChars, cleanText, isGuardedField, plainTextEditorProps,
} from "../src/utilities/plainText.js";

it("allows letters, accents, numbers and normal punctuation", () => {
  for (const ok of ["Winter offer 20% off", "£10 off first order of £20+", "Café crème – “best” deal’s back…", "€5 • 2 × shirts", "Line\nTwo\tTab", ""]) {
    assert.deepEqual(unsupportedChars(ok), [], ok);
  }
});

it("finds emoji, arrows, symbols and other alphabets once each", () => {
  assert.deepEqual(unsupportedChars("Sale 🔥🔥 now"), ["🔥"]);
  assert.deepEqual(unsupportedChars("Referrals → Settings"), ["→"]);
  assert.deepEqual(unsupportedChars("❤️ ✓ ★"), ["❤", "\uFE0F", "✓", "★"]);
  assert.deepEqual(unsupportedChars("آفر"), ["آ", "ف", "ر"]);
  assert.deepEqual(unsupportedChars(null), []);
});

it("cleans text and keeps the caret where the person was typing", () => {
  // "Hi 😀|" (caret after the emoji, emoji is 2 UTF-16 units) -> "Hi |"
  assert.deepEqual(cleanText("Hi 😀", 5), { value: "Hi ", removed: 1, caret: 3 });
  // Emoji typed in the middle: "Win😀|ter" -> "Win|ter"
  assert.deepEqual(cleanText("Win😀ter", 5), { value: "Winter", removed: 1, caret: 3 });
  // Pasted after the caret: removed text after it doesn't move it.
  assert.deepEqual(cleanText("ab|👍🏽cd".replace("|", ""), 2), { value: "abcd", removed: 2, caret: 2 });
  assert.deepEqual(cleanText("£5 – café", 4), { value: "£5 – café", removed: 0, caret: 4 });
  assert.deepEqual(cleanText("→", null), { value: "", removed: 1, caret: null });
  assert.deepEqual(cleanText(undefined), { value: "", removed: 0, caret: null });
});

it("guards text fields only, and a field can opt out", () => {
  const field = (tagName, type, extra = {}) => ({
    tagName, readOnly: false, disabled: false, dataset: {}, getAttribute: (k) => (k === "type" ? type : null), ...extra,
  });
  assert.equal(isGuardedField(field("INPUT", null)), true, "no type = text");
  for (const t of ["text", "search", "email", "url", "tel"]) assert.equal(isGuardedField(field("INPUT", t)), true, t);
  assert.equal(isGuardedField(field("TEXTAREA", null)), true);
  for (const t of ["password", "number", "date", "checkbox", "file"]) assert.equal(isGuardedField(field("INPUT", t)), false, t);
  assert.equal(isGuardedField(field("INPUT", "text", { readOnly: true })), false);
  assert.equal(isGuardedField(field("INPUT", "text", { disabled: true })), false);
  assert.equal(isGuardedField(field("INPUT", "text", { dataset: { allowSymbols: "" } })), false);
  assert.equal(isGuardedField(field("DIV", null)), false);
  assert.equal(isGuardedField(null), false);
});

it("rich-text editors drop them from typing and pasting", () => {
  let notices = 0;
  const props = plainTextEditorProps(() => { notices += 1; });
  const inserted = [];
  const view = { state: { tr: { insertText: (t, from, to) => ({ t, from, to }) } }, dispatch: (tr) => inserted.push(tr) };
  assert.equal(props.handleTextInput(view, 3, 3, "a"), false, "normal typing is left to the editor");
  assert.equal(props.handleTextInput(view, 3, 3, "😀"), true, "an emoji is stopped");
  assert.equal(inserted.length, 0);
  assert.equal(props.handleTextInput(view, 3, 4, "x😀"), true);
  assert.deepEqual(inserted, [{ t: "x", from: 3, to: 4 }]);
  assert.equal(props.transformPastedText("Hello 👋 team"), "Hello  team");
  assert.equal(props.transformPastedHTML("<p>Deal ✓</p>"), "<p>Deal </p>");
  assert.equal(props.transformPastedText("plain £5"), "plain £5");
  assert.equal(notices, 4);
});
