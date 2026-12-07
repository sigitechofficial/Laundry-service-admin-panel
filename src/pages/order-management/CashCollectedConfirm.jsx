import { formatMoney } from "../../utilities/formatters";

/**
 * Required "cash collected" tick under the status picker when a cash order with money due is
 * marked Delivered / Completed (rule: ./cashCollectedRule.js).
 */
export default function CashCollectedConfirm({ confirm, checked, onChange, disabled = false }) {
  if (!confirm?.required) return null;
  const amount = formatMoney(confirm.amountDue, confirm.symbol);
  return (
    <div
      role="group"
      aria-label="Cash collected confirmation"
      style={{
        display: "grid",
        gap: 6,
        padding: "10px 12px",
        borderRadius: "var(--r-md)",
        border: `1px solid ${checked ? "var(--line)" : "var(--warning-600)"}`,
        background: checked ? "var(--surface)" : "var(--warning-bg)",
        fontSize: 13.5,
      }}
    >
      <label
        style={{
          display: "flex",
          gap: 8,
          alignItems: "center",
          fontWeight: 600,
          color: "var(--ink)",
          cursor: disabled ? "default" : "pointer",
        }}
      >
        <input
          type="checkbox"
          checked={Boolean(checked)}
          disabled={disabled}
          onChange={(e) => onChange?.(e.target.checked)}
        />
        Cash collected from the customer: {amount}
      </label>
      <span
        style={{
          fontSize: 12.5,
          color: checked ? "var(--ink-2)" : "var(--warning-700)",
          lineHeight: 1.4,
        }}
      >
        {checked
          ? `It is recorded as paid in cash (like the shop's "Record cash") when the order is marked ${confirm.statusLabel}.`
          : `This cash order still has ${amount} to pay. Tick to confirm the cash was collected before marking it ${confirm.statusLabel}.`}
      </span>
    </div>
  );
}
