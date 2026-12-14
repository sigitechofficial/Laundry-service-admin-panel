/**
 * Coupon codes as the server accepts them: 3–30 capital letters, numbers, - or _.
 * Typing is cleaned as you go: spaces and other symbols are simply ignored, letters become capitals.
 */
export const CODE_RULE = /^[A-Z0-9_-]{3,30}$/;
export const cleanCode = (value) => String(value ?? "").toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 30);
export const codeError = (code) => (CODE_RULE.test(code) ? null : "A code needs at least 3 letters or numbers");

/**
 * Several codes typed or pasted at once: split on commas, semicolons, spaces or new lines.
 * Each piece is cleaned like a single code (capitals, symbols dropped).
 * @param {string} text
 * @param {string[]} [existing] codes already on the promotion (not added twice)
 * @returns {{ codes: string[], invalid: string[], repeated: string[] }}
 *   codes: new valid codes in the order typed; invalid: pieces that are not a valid code
 *   (as typed); repeated: codes typed twice or already on the promotion.
 */
export function parseCodes(text, existing = []) {
  const have = new Set(existing.map((c) => String(c).toUpperCase()));
  const codes = [];
  const invalid = [];
  const repeated = [];
  for (const piece of String(text ?? "").split(/[\s,;]+/)) {
    if (!piece) continue;
    const code = cleanCode(piece);
    if (!CODE_RULE.test(code)) invalid.push(piece);
    else if (have.has(code)) { if (!repeated.includes(code)) repeated.push(code); }
    else { have.add(code); codes.push(code); }
  }
  return { codes, invalid, repeated };
}

/** Keeps what someone types in a "several codes" box tidy: capitals, and only code characters and separators. */
export const cleanCodesText = (value) => String(value ?? "").toUpperCase().replace(/[^A-Z0-9_\-\s,;]/g, "");

/** "SAVE10, WELCOME5" → one line for messages. */
export const codesProblem = ({ invalid, repeated }) => [
  invalid.length ? `${invalid.length === 1 ? "Not a valid code" : "Not valid codes"}: ${invalid.join(", ")} (3–30 letters or numbers)` : null,
  repeated.length ? `${repeated.length === 1 ? "Already added" : "Already added"}: ${repeated.join(", ")}` : null,
].filter(Boolean).join(". ");
