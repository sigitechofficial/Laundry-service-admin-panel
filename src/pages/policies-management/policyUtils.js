import dayjs from "dayjs";
import {
  formatDate,
  formatMoney,
  resolveCurrencySymbol,
} from "../../utilities/formatters";

export { formatMoney as formatPolicyMoney, formatDate as formatPolicyDate };

/** Symbol of the policy's zone currency, else of its ISO code; '' when neither is known. */
export function resolvePolicyCurrencySymbol({ zone, code, currencyUnits = [] } = {}) {
  return resolveCurrencySymbol(zone, currencyUnits) || resolveCurrencySymbol(code, currencyUnits);
}

/** The part every policy form saves the same way: name, zone, dates and status. */
export function policyBasicsPayload(data) {
  return {
    name: data.name,
    description: data.description,
    zoneId: data.zoneId ? parseInt(String(data.zoneId), 10) : null,
    effectiveFrom: (data.effectiveFrom ? dayjs(data.effectiveFrom) : dayjs()).toISOString(),
    effectiveTo: data.effectiveTo ? dayjs(data.effectiveTo).toISOString() : null,
    isActive: Boolean(data.isActive),
    isDefault: Boolean(data.isDefault),
  };
}

/** The dates a policy applies: "From 18 Sep 2026", "18 Sep 2026 to 30 Sep 2026". */
export function policyDatesText(policy) {
  const from = policy?.effectiveFrom ? formatDate(policy.effectiveFrom) : "";
  const to = policy?.effectiveTo ? formatDate(policy.effectiveTo) : "";
  if (from && to) return `${from} to ${to}`;
  if (from) return `From ${from}`;
  return to ? `Until ${to}` : "No end date";
}
