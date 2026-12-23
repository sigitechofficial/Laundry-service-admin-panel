/**
 * Plain text in admin fields: letters (including accented Latin), numbers and normal
 * punctuation such as £ € % & – “ ” ’ … Emoji, arrows and other symbols are not accepted
 * (decided 2026-12-23). Same rule as the API (Laundry-pipeline-backend utils/plainText.js),
 * which also refuses them, so text that passes here also saves.
 */

// Windows-1252 characters above 0xFF (the rest of the set is U+0000–U+00FF).
const CP1252_EXTRA = new Set("€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ");

export function isAllowedChar(ch) {
  return ch.codePointAt(0) <= 0xff || CP1252_EXTRA.has(ch);
}

/** The characters (each once, in order) that plain text doesn't allow. */
export function unsupportedChars(text) {
  if (typeof text !== "string" || !text) return [];
  const seen = new Set();
  for (const ch of text) if (!isAllowedChar(ch)) seen.add(ch);
  return [...seen];
}

/**
 * The text without emoji / symbols, and where the caret goes so typing carries on in place.
 * caret: the position in the original text (UTF-16 index, as input.selectionStart gives).
 */
export function cleanText(text, caret = null) {
  const value = typeof text === "string" ? text : "";
  let out = "";
  let removed = 0;
  let newCaret = caret;
  let index = 0;
  for (const ch of value) {
    if (isAllowedChar(ch)) {
      out += ch;
    } else {
      removed += 1;
      if (caret != null && index < caret) newCaret -= Math.min(ch.length, caret - index);
    }
    index += ch.length;
  }
  return { value: out, removed, caret: caret == null ? null : Math.max(0, Math.min(newCaret, out.length)) };
}

const GUARDED_INPUT_TYPES = new Set(["", "text", "search", "email", "url", "tel"]);

/** Text fields the rule applies to. Add data-allow-symbols to a field to leave it out. */
export function isGuardedField(el) {
  if (!el || el.readOnly || el.disabled) return false;
  if (el.dataset && "allowSymbols" in el.dataset) return false;
  const tag = String(el.tagName || "").toUpperCase();
  if (tag === "TEXTAREA") return true;
  if (tag !== "INPUT") return false;
  return GUARDED_INPUT_TYPES.has(String(el.getAttribute?.("type") || "").toLowerCase());
}

export const PLAIN_TEXT_NOTICE = "Emoji and special symbols can't be used here, so they were removed.";

/**
 * editorProps for a rich-text (Tiptap / ProseMirror) editor: typed and pasted text loses its
 * emoji / symbols the same way. onRemoved() runs when something was taken out.
 */
export function plainTextEditorProps(onRemoved = () => {}) {
  const strip = (text) => {
    const next = cleanText(text);
    if (next.removed) onRemoved();
    return next.value;
  };
  return {
    handleTextInput(view, from, to, text) {
      const next = cleanText(text);
      if (!next.removed) return false;
      onRemoved();
      if (next.value) view.dispatch(view.state.tr.insertText(next.value, from, to));
      return true;
    },
    transformPastedText: strip,
    transformPastedHTML: strip,
  };
}
