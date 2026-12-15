/**
 * Who pays a promotion's discount (runtime setting promotionShopSharePercent), in words and
 * with a worked example. Same rule as the API (utils/promotionFunding.js): the shop's % of
 * the discount comes off its commission, never more than that commission.
 */

export const FUNDING_CHOICES = [
  { value: "admin", label: "Admin pays", hint: "Shop earning stays the same" },
  { value: "shop", label: "Shop pays", hint: "All of it off the shop's earning" },
  { value: "split", label: "Both pay", hint: "Split by %" },
];

export const fundingChoiceOf = (pct) => {
  const n = Number(pct);
  if (!(n > 0)) return "admin";
  if (n >= 100) return "shop";
  return "split";
};

/** Shop % to save for a choice: keeps a split % that is already between 1 and 99. */
export function percentForChoice(choice, current) {
  if (choice === "admin") return "0";
  if (choice === "shop") return "100";
  const n = Number(current);
  return n > 0 && n < 100 ? String(current) : "50";
}

/** Message when the % is not a whole number 0–100, else null. */
export function fundingProblem(value) {
  const raw = String(value ?? "").trim();
  const n = raw === "" ? 0 : Number(raw);
  if (!Number.isInteger(n) || n < 0 || n > 100) return "Promotions: shop's share must be a whole number from 0 to 100";
  return null;
}

const r2 = (n) => Math.round(n * 100) / 100;

/**
 * Example order: laundry £100, shop commission 80%, £10 off.
 * @returns {{ shopPays, adminPays, shopEarning, adminKeeps }} in pounds
 */
export function fundingExample(pct, { laundry = 100, shopPercent = 80, discount = 10 } = {}) {
  const p = Math.min(100, Math.max(0, Number(pct) || 0));
  const shopBefore = r2((laundry * shopPercent) / 100);
  const shopPays = Math.min(shopBefore, r2((discount * p) / 100));
  const adminPays = r2(discount - shopPays);
  return {
    shopPays,
    adminPays,
    shopEarning: r2(shopBefore - shopPays),
    adminKeeps: r2(laundry - shopBefore + shopPays - discount),
  };
}
