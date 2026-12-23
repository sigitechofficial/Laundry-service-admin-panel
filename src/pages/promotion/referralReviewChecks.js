/**
 * Refer a friend → Settings → "Check before a referral counts". Same keys as the API
 * (Laundry-pipeline-backend services/referrals/referralRules.js REVIEW_CHECKS).
 * A check that is on sends a referral (or its reward) to an admin before anything is given.
 */
export const REVIEW_CHECKS = [
  { key: "same_phone", label: "Same phone number as the inviter", when: "at sign-up" },
  { key: "same_email", label: "Same email as the inviter", when: "at sign-up (Gmail dots and +tags ignored)" },
  { key: "same_device", label: "Signed up on the inviter's phone (same app install)", when: "at sign-up" },
  { key: "same_address", label: "First order goes to the inviter's address", when: "before the inviter's reward" },
];

export const ALL_REVIEW_CHECKS = REVIEW_CHECKS.map((c) => c.key);

/** The checks that are on, in a fixed order. Missing (older settings) = all on. */
export function reviewChecksOf(value) {
  if (!Array.isArray(value)) return [...ALL_REVIEW_CHECKS];
  const on = new Set(value);
  return ALL_REVIEW_CHECKS.filter((k) => on.has(k));
}

/** "Review off", "All 4 checks" or "2 of 4 checks". */
export function reviewSummary(value) {
  const n = reviewChecksOf(value).length;
  if (!n) return "Review off";
  if (n === ALL_REVIEW_CHECKS.length) return `Review on: all ${n} checks`;
  return `Review on: ${n} of ${ALL_REVIEW_CHECKS.length} checks`;
}

/** Turn one check on or off. */
export function toggleReviewCheck(value, key, on) {
  const now = new Set(reviewChecksOf(value));
  if (on) now.add(key);
  else now.delete(key);
  return ALL_REVIEW_CHECKS.filter((k) => now.has(k));
}
