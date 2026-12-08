import { useGetRuntimeStripeAccountQuery } from "../../store/services/api";

/** Read-only: the Stripe account the API server uses, and whether webhooks are set up. */
export function StripeAccountPanel() {
  const { data, isLoading, isError } = useGetRuntimeStripeAccountQuery();
  const a = data?.data?.account;
  const box = {
    display: "grid",
    gap: 4,
    padding: 12,
    borderRadius: 8,
    background: "var(--jd-surface-subtle, #F8FAFC)",
    border: "1px solid var(--jd-border, #E5E7EB)",
    fontSize: 13,
    color: "#374151",
  };
  if (isLoading) return <div style={box}>Checking the Stripe account…</div>;
  if (isError || !a) return <div style={box}>Could not read the Stripe account.</div>;
  if (!a.configured) return <div style={box}>No Stripe key is set on the server.</div>;
  const live = a.mode === "live";
  return (
    <div style={box}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
        <strong style={{ fontSize: 14, color: "#111827" }}>
          {a.businessName || a.dashboardName || "Stripe account"}
        </strong>
        <span
          style={{
            borderRadius: 999,
            padding: "1px 8px",
            fontSize: 12,
            fontWeight: 600,
            background: live ? "#DCFCE7" : "#FEF3C7",
            color: live ? "#166534" : "#92400E",
          }}
        >
          {live ? "Live" : "Test mode"}
        </span>
      </div>
      {a.error ? <div style={{ color: "#B91C1C" }}>Stripe said: {a.error}</div> : null}
      {a.accountId ? (
        <div>
          Account <code>{a.accountId}</code>
          {a.dashboardName && a.dashboardName !== a.businessName ? ` · ${a.dashboardName}` : ""}
          {a.country ? ` · ${a.country}` : ""}
          {a.defaultCurrency ? ` · ${a.defaultCurrency}` : ""}
        </div>
      ) : null}
      {a.email ? <div>Owner email {a.email}</div> : null}
      <div>
        Webhooks:{" "}
        {a.webhookConfigured ? (
          <span style={{ color: "#166534" }}>signing secret set</span>
        ) : (
          <span style={{ color: "#B45309" }}>
            not set up (add the endpoint {a.webhookPath} in Stripe and STRIPE_WEBHOOK_SECRET on the server)
          </span>
        )}
      </div>
    </div>
  );
}
