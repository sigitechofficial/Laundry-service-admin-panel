import { useId } from "react";
import { formatMoney } from "../../utilities/formatters";
import { faultOptions } from "./refundFaultRule";

/**
 * "Whose fault is it?" before a refund or a cancellation that leaves a Stripe fee behind
 * (rule: ./refundFaultRule.js). Nothing is chosen for the admin.
 */
export default function RefundFaultChoice({ fault, value, onChange, symbol = "", disabled = false }) {
  const name = useId();
  if (!fault?.required) return null;
  const fee = formatMoney(fault.fee, symbol);
  return (
    <fieldset
      style={{
        margin: 0,
        display: "grid",
        gap: 10,
        padding: "12px 14px",
        borderRadius: "var(--r-md)",
        border: `1px solid ${value ? "var(--line)" : "var(--warning-600)"}`,
        background: value ? "var(--surface)" : "var(--warning-bg)",
      }}
    >
      <legend style={{ padding: "0 4px", fontSize: 13.5, fontWeight: 700, color: "var(--ink)" }}>
        Whose fault is it?
      </legend>
      <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.45, color: "var(--ink-2)" }}>
        Stripe keeps its {fee} card processing fee even when the customer gets everything back.
        Your answer decides who pays it.
      </p>
      {faultOptions(fee).map((option) => (
        <label
          key={option.value}
          style={{ display: "flex", gap: 10, alignItems: "flex-start", cursor: disabled ? "default" : "pointer" }}
        >
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={value === option.value}
            disabled={disabled}
            onChange={() => onChange?.(option.value)}
            style={{ marginTop: 3 }}
          />
          <span style={{ display: "grid", gap: 2 }}>
            <span style={{ fontSize: 13.5, fontWeight: 600, color: "var(--ink)" }}>{option.label}</span>
            <span style={{ fontSize: 12.5, lineHeight: 1.4, color: "var(--ink-2)" }}>{option.hint}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}
