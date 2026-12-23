import { Button } from "../../design-system";
import useToaster from "../../components/ui/Toaster";
import {
  useCreateShopPayoutOnboardingLinkMutation,
  useEnsureShopPayoutAccountMutation,
  useGetShopPayoutAccountQuery,
  useGetShopPayoutBankQuery,
} from "../../store/services/api";
import { DirectoryDotPill } from "../directory-table/directoryTable";
import { useAccess } from "../../utilities/useAccess";

const CARD = {
  padding: 20,
  border: "1px solid #e6e9f0",
  borderRadius: 16,
  background: "#fff",
  boxShadow: "0 1px 2px rgba(16, 21, 31, 0.04)",
  marginBottom: 16,
};

/**
 * Enterprise payout destination: Stripe Connect Express (default).
 * Bank details are added in Stripe onboarding — not stored in Laundry admin.
 */
export default function ShopPayoutAccountCard({ shopId }) {
  const { success, error: toastError } = useToaster();
  const { data, isLoading, isError, error, refetch } = useGetShopPayoutAccountQuery(shopId, {
    skip: !shopId,
  });
  const errorMessage =
    error?.data?.message || error?.data?.error || error?.error || error?.message || null;
  const errorStatus = error?.status ?? error?.originalStatus ?? null;
  const {
    data: bankData,
    isLoading: bankLoading,
    isError: bankIsError,
    refetch: refetchBank,
  } = useGetShopPayoutBankQuery(shopId, { skip: !shopId });
  const bank = bankData?.data?.bank || null;
  const [ensureAccount, { isLoading: ensuring }] = useEnsureShopPayoutAccountMutation();
  const [createLink, { isLoading: linking }] = useCreateShopPayoutOnboardingLinkMutation();

  const account = data?.data || {};
  const busy = ensuring || linking;
  const { canCreate } = useAccess("shopManagement");

  const handleEnsure = async () => {
    try {
      const res = await ensureAccount(shopId).unwrap();
      success(res?.message || "Payout account ready");
      refetch();
    } catch (err) {
      toastError(err?.data?.message || err?.message || "Could not ensure Connect account");
    }
  };

  const handleOnboarding = async () => {
    try {
      const res = await createLink(shopId).unwrap();
      const url = res?.data?.onboardingUrl;
      if (url) {
        window.open(url, "_blank", "noopener,noreferrer");
        success("Opened Stripe onboarding — add bank details there");
      } else {
        toastError("No onboarding URL returned");
      }
      refetch();
      refetchBank();
    } catch (err) {
      toastError(err?.data?.message || err?.message || "Could not create onboarding link");
    }
  };

  if (!shopId) return null;

  return (
    <div style={CARD}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div>
          <p
            style={{
              margin: "0 0 4px",
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: "0.04em",
              color: "#64748b",
              textTransform: "uppercase",
            }}
          >
            Agent payout account
          </p>
          <p style={{ margin: 0, fontSize: 14, color: "#4b5563", maxWidth: 520, lineHeight: 1.5 }}>
            Stripe Connect is the default payout method (created at shop signup). The shop adds its
            bank in Stripe onboarding (shop app → Bank Details). Shown below as Stripe holds it —
            Laundry never stores the full account number.
          </p>
        </div>
        {canCreate ? (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-start" }}>
            <Button size="sm" variant="secondary" disabled={busy || isLoading} onClick={handleEnsure}>
              {ensuring ? "Ensuring…" : "Ensure Stripe Connect"}
            </Button>
            <Button size="sm" disabled={busy || isLoading} onClick={handleOnboarding}>
              {linking ? "Opening…" : "Add / update bank (Stripe)"}
            </Button>
          </div>
        ) : null}
      </div>

      {isLoading ? (
        <p className="jd-lead" style={{ margin: "12px 0 0" }}>
          Loading payout account…
        </p>
      ) : isError ? (
        <p className="jd-lead" style={{ margin: "12px 0 0" }} data-testid="payout-account-error">
          Could not load payout account
          {errorMessage ? ` — ${errorMessage}` : ""}
          {errorStatus ? ` (HTTP ${errorStatus})` : ""}.{" "}
          <button type="button" onClick={() => refetch()} style={{ color: "#1d4ed8", background: "none", border: 0, cursor: "pointer" }}>
            Retry
          </button>
        </p>
      ) : (
        <div
          style={{
            marginTop: 14,
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
            gap: 12,
          }}
        >
          <div>
            <div style={{ fontSize: 12, color: "#6b7280" }}>Status</div>
            <DirectoryDotPill tone={account.canReceiveTransfers ? "success" : "warning"}>
              {account.canReceiveTransfers
                ? "Ready for withdrawals"
                : account.connectAccountId
                  ? "Onboarding incomplete"
                  : "Not created"}
            </DirectoryDotPill>
          </div>
          <div>
            <div style={{ fontSize: 12, color: "#6b7280" }}>Connect account</div>
            <div style={{ fontWeight: 600, fontFamily: "ui-monospace, monospace", fontSize: 12 }}>
              {account.connectAccountId || "—"}
            </div>
          </div>
          <div>
            <div style={{ fontSize: 12, color: "#6b7280" }}>Transfers</div>
            <div style={{ fontWeight: 600 }}>
              {account.transfersEnabled ? "Enabled" : "Disabled"}
            </div>
          </div>
          <div>
            <div style={{ fontSize: 12, color: "#6b7280" }}>Payouts</div>
            <div style={{ fontWeight: 600 }}>
              {account.payoutsEnabled ? "Enabled" : "Disabled"}
            </div>
          </div>
        </div>
      )}

      <PayoutBankBlock
        bank={bank}
        loading={bankLoading}
        isError={bankIsError}
        onRetry={refetchBank}
      />
    </div>
  );
}

const LABEL = { fontSize: 12, color: "#6b7280" };

/** The bank the shop added in Stripe (read-only): name, holder, sort code, last 4, status. */
function PayoutBankBlock({ bank, loading, isError, onRetry }) {
  const box = {
    marginTop: 16,
    paddingTop: 14,
    borderTop: "1px solid #e6e9f0",
  };
  const title = (
    <p
      style={{
        margin: "0 0 10px",
        fontSize: 11,
        fontWeight: 700,
        letterSpacing: "0.04em",
        color: "#64748b",
        textTransform: "uppercase",
      }}
    >
      Bank account (from Stripe)
    </p>
  );
  if (loading) {
    return (
      <div style={box}>
        {title}
        <p className="jd-lead" style={{ margin: 0 }}>Loading bank details…</p>
      </div>
    );
  }
  if (isError || bank?.error) {
    return (
      <div style={box} data-testid="payout-bank-error">
        {title}
        <p className="jd-lead" style={{ margin: 0 }}>
          Could not load bank details from Stripe.{" "}
          <button
            type="button"
            onClick={() => onRetry?.()}
            style={{ color: "#1d4ed8", background: "none", border: 0, cursor: "pointer" }}
          >
            Retry
          </button>
        </p>
      </div>
    );
  }
  const primary = bank?.primary;
  if (!primary) {
    return (
      <div style={box} data-testid="payout-bank-empty">
        {title}
        <DirectoryDotPill tone="warning">No bank account added yet</DirectoryDotPill>
        <p className="jd-lead" style={{ margin: "8px 0 0" }}>
          The shop adds it in the shop app (Profile → Bank Details), or use “Add / update bank
          (Stripe)” above.
        </p>
      </div>
    );
  }
  const others = (bank.bankAccounts || []).length - 1;
  const cells = [
    ["Bank", primary.bankName],
    ["Account holder", primary.accountHolderName],
    ["Sort code", primary.sortCode],
    ["Account number", primary.last4 ? `•••• ${primary.last4}` : null],
    ["Currency", primary.currency],
  ];
  return (
    <div style={box} data-testid="payout-bank">
      {title}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
          gap: 12,
        }}
      >
        {cells.map(([label, value]) => (
          <div key={label}>
            <div style={LABEL}>{label}</div>
            <div style={{ fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>{value || "—"}</div>
          </div>
        ))}
        <div>
          <div style={LABEL}>Bank status</div>
          <DirectoryDotPill tone={primary.problem ? "danger" : "success"}>
            {primary.statusLabel || primary.status || "—"}
          </DirectoryDotPill>
        </div>
      </div>
      {others > 0 ? (
        <p className="jd-lead" style={{ margin: "10px 0 0" }}>
          +{others} more bank account{others > 1 ? "s" : ""} in Stripe (the default one is shown).
        </p>
      ) : null}
    </div>
  );
}
