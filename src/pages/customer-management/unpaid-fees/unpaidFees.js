import { useCallback } from "react";
import { useCurrencyUnits } from "../../../hooks/useCurrency";
import { formatMoney } from "../../../utilities/formatters";
import { shopSettlementPath } from "../../reports/reportUi";

/**
 * Customer unpaid fees (cancellation / no-show / reschedule fees that could not be taken
 * when they happened). Shared by the ledger page, the customer tab and the order detail card.
 */

export const UNPAID_FEES_PATH = "/customer-management/unpaid-fees";

export const FEE_STATUS = {
  open: { label: "Unpaid", tone: "warning" },
  collected: { label: "Collected", tone: "success" },
  waived: { label: "Waived", tone: "neutral" },
};

export const FEE_TYPE_LABELS = {
  cancellation: "Cancellation fee",
  no_show: "No-show fee",
  reschedule: "Reschedule fee",
  storage: "Storage fee",
};

export const FEE_STATUS_OPTIONS = [
  { value: "", label: "All statuses" },
  { value: "open", label: "Unpaid" },
  { value: "collected", label: "Collected" },
  { value: "waived", label: "Waived" },
];

export const FEE_TYPE_OPTIONS = [
  { value: "", label: "All fee types" },
  { value: "cancellation", label: "Cancellation" },
  { value: "no_show", label: "No-show" },
  { value: "reschedule", label: "Reschedule" },
  { value: "storage", label: "Storage" },
];

export const EVENT_LABELS = {
  created: "Recorded as unpaid",
  added_to_bill: "Added to a bill",
  removed_from_bill: "Removed from a bill",
  collected: "Collected",
  shop_credited: "Credited to the shop",
  waived: "Waived",
};

export const EVENT_TONES = {
  created: "warning",
  added_to_bill: "brand",
  removed_from_bill: "neutral",
  collected: "success",
  shop_credited: "success",
  waived: "neutral",
};

export function feeTypeLabel(fee) {
  return fee?.feeTypeLabel || FEE_TYPE_LABELS[fee?.feeType] || fee?.feeType || "Fee";
}

export function feeStatusMeta(status) {
  return FEE_STATUS[status] || { label: status || "—", tone: "neutral" };
}


export function orderPath(bookingId) {
  return bookingId != null && bookingId !== "" ? `/orders/details/${bookingId}` : null;
}

/** Canonical shop id → that shop's settlement page (it redirects to the canonical id). */
export { shopSettlementPath };

export function customerPath(customerId) {
  return customerId != null && customerId !== "" ? `/customer-management/details/${customerId}` : null;
}

/** "+44 7700 900123" — the customer's phone with its country code (email when there is no phone). */
export function customerContact(customer) {
  const phone = String(customer?.phone || "").trim();
  if (!phone) return customer?.email || "";
  if (phone.startsWith("+")) return phone;
  const raw = String(customer?.countryCode || "").trim();
  if (!raw) return phone;
  const code = raw.startsWith("+") ? raw : `+${raw}`;
  return `${code} ${phone.replace(/^0+/, "")}`;
}

/** The fee's reason without the fee name repeated at the start ("No-show fee — …" → "…"). */
export function feeReasonText(fee) {
  const reason = String(fee?.reason || "").trim();
  const label = feeTypeLabel(fee);
  const lower = reason.toLowerCase();
  if (label && lower.startsWith(label.toLowerCase())) {
    const rest = reason.slice(label.length).replace(/^\s*[—–:-]\s*/, "").trim();
    if (rest) return rest.charAt(0).toUpperCase() + rest.slice(1);
  }
  return reason;
}

export function orderLabel(trackId, bookingId) {
  if (trackId) return `#${trackId}`;
  if (bookingId != null && bookingId !== "") return `#${bookingId}`;
  return "";
}

/** Formats an amount in a fee's own currency (ISO code or symbol from the API). */
export function useFeeMoney() {
  const { symbolOf } = useCurrencyUnits();
  return useCallback(
    (amount, currency) => {
      const code = String(currency || "").trim();
      return formatMoney(amount, code ? symbolOf(code) : "", code);
    },
    [symbolOf]
  );
}
