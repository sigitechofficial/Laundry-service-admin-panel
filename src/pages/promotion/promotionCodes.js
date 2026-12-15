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

/**
 * How a promotion's codes are limited:
 *  - "shared": all codes together count towards one limit (the promotion's Total uses):
 *    with 20, code A 12 + code B 8 = 20 and the offer stops;
 *  - "each": every code has its own limit (A 20 and B 20).
 * The promotion's Total uses, when set, still stops the offer in both.
 */
export const codeLimitModeOf = (codes = []) => (codes.some((c) => c.isActive !== false && c.usageLimit != null && c.usageLimit !== "") ? "each" : "shared");

/** Every code gets the same limit ("" = none). */
export const withEachCodeLimit = (codes, limit) => codes.map((c) => ({ ...c, usageLimit: limit === "" || limit == null ? null : Number(limit) }));

/** The one limit all codes share, or "" when they differ or have none. */
export function commonCodeLimit(codes = []) {
  const limits = [...new Set(codes.filter((c) => c.isActive !== false).map((c) => (c.usageLimit == null ? "" : String(c.usageLimit))))];
  return limits.length === 1 ? limits[0] : "";
}

/** Orders a code is already on: paid + booked (they count towards its limit). */
export const codeTaken = (c) => Number(c?.usedCount || 0) + Number(c?.bookedCount || 0);

/** "3 paid · 1 booked · 6 left of 10" — a code's record. */
export function codeUsageText(c) {
  const used = Number(c?.usedCount || 0);
  const booked = Number(c?.bookedCount || 0);
  const limit = c?.usageLimit != null && c.usageLimit !== "" ? Number(c.usageLimit) : null;
  const parts = [`${used} paid`];
  if (booked) parts.push(`${booked} booked`);
  if (limit != null) parts.push(`${Math.max(0, limit - used - booked)} left of ${limit}`);
  return parts.join(" · ");
}

/**
 * First problem with the codes' limits, or null.
 * @param {object[]} codes
 * @param {"shared"|"each"} mode
 */
export function codeLimitsProblem(codes = [], mode = codeLimitModeOf(codes)) {
  const active = codes.filter((c) => c.isActive !== false);
  for (const c of active) {
    const has = c.usageLimit != null && c.usageLimit !== "";
    if (mode === "each" && !has) return `Enter how many times ${c.code} can be used, or choose “All codes together”`;
    if (has && !(Number.isInteger(Number(c.usageLimit)) && Number(c.usageLimit) >= 1)) return `Uses for ${c.code} must be a whole number of 1 or more`;
    if (has && Number(c.usageLimit) < codeTaken(c)) {
      return `${c.code} is already on ${codeTaken(c)} order${codeTaken(c) === 1 ? "" : "s"}, so its limit can't be lower than ${codeTaken(c)}`;
    }
  }
  return null;
}
