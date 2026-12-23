import { Field, Input } from "../../design-system";
import { DirectoryFormCard } from "../directory-table/directoryTable";
import { FUNDING_CHOICES, fundingChoiceOf, fundingExample, fundingProblem, percentForChoice } from "./promotionFunding";

const gbp = (n) => `£${Number(n).toFixed(2)}`;

/** Runtime checks → who pays a promotion's discount: admin, shop, or both by %. */
export default function PromotionFundingCard({ value, onChange, disabled = false }) {
  const choice = fundingChoiceOf(value);
  const problem = fundingProblem(value);
  const pct = problem ? 0 : Number(value || 0);
  const ex = fundingExample(pct);
  return (
    <DirectoryFormCard
      title="Promotions: who pays the discount"
      hint="Applies to every promotion's discount on the bill. Fixed on each order when the shop accepts it, so a change counts for orders accepted after you save. Cashback and customer credit are always paid by the platform."
    >
      <div role="radiogroup" aria-label="Who pays the discount" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 8 }}>
        {FUNDING_CHOICES.map((c) => {
          const on = c.value === choice;
          return (
            <button
              key={c.value}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={disabled}
              onClick={() => onChange(percentForChoice(c.value, value))}
              style={{
                textAlign: "left",
                padding: "10px 12px",
                borderRadius: 10,
                border: `1px solid ${on ? "#2F4FD8" : "#E2E8F0"}`,
                background: on ? "#EEF2FF" : "#fff",
                cursor: disabled ? "default" : "pointer",
              }}
            >
              <span style={{ display: "block", fontWeight: 600, color: on ? "#1E3A8A" : "#0F172A" }}>{c.label}</span>
              <span style={{ display: "block", fontSize: 12, color: "#64748B" }}>{c.hint}</span>
            </button>
          );
        })}
      </div>
      {choice === "split" || problem ? (
        <div style={{ marginTop: 16 }}>
          <Field
            label="Shop pays (%)"
            htmlFor="rc-promo-shop-share"
            hint={problem ? undefined : `Admin pays the other ${100 - pct}%.`}
            error={problem || undefined}
          >
            <Input
              id="rc-promo-shop-share"
              type="number"
              min={1}
              max={99}
              step={1}
              value={value}
              disabled={disabled}
              onChange={(e) => onChange(e.target.value)}
              style={{ maxWidth: 120 }}
            />
          </Field>
        </div>
      ) : null}
      <div style={{ marginTop: 16, padding: "10px 12px", borderRadius: 10, background: "#F8FAFC", border: "1px solid #E2E8F0", fontSize: 13, color: "#334155", lineHeight: 1.55 }}>
        <strong>Example:</strong> laundry {gbp(100)}, shop commission 80%, promotion {gbp(10)} off.
        <br />
        Shop pays <strong>{gbp(ex.shopPays)}</strong> → shop earns <strong>{gbp(ex.shopEarning)}</strong> (instead of {gbp(80)}).
        <br />
        Admin pays <strong>{gbp(ex.adminPays)}</strong> → admin keeps <strong>{gbp(ex.adminKeeps)}</strong> (plus the service fee).
        <br />
        <span style={{ color: "#64748B" }}>The shop never pays more than its earning on the order. New-shop ramp orders (first 3) already share the discount through their commission.</span>
      </div>
    </DirectoryFormCard>
  );
}
