import { Link } from "react-router-dom";
import { Table } from "../../design-system";
import { DirectoryDotPill, DirectoryMetrics, DirectoryTableWrap } from "../directory-table/directoryTable";
import { formatDate } from "../../utilities/formatters";
import { useCurrencyUnits } from "../../hooks/useCurrency";
import { useGetCustomerReferralsQuery, useGetReferralSettingsQuery } from "../../store/services/api";
import { PROGRESS_TONES, REWARD_LABELS, REWARD_TONES, SOURCE_LABELS, money } from "../promotion/referralLabels";

const PANEL = {
  padding: 16,
  border: "1px solid #e6e9f0",
  borderRadius: 16,
  background: "#fff",
  boxShadow: "0 1px 2px rgba(16, 21, 31, 0.04)",
};

/**
 * Customer page → Referrals: their own code, who invited them, and every friend who joined
 * with their code (with the discount each got and the reward the customer earned).
 */
export default function CustomerReferralsPanel({ customerId }) {
  const { data, isFetching, isError } = useGetCustomerReferralsQuery(customerId, { skip: !customerId });
  const { data: settingsData } = useGetReferralSettingsQuery();
  const { symbolOf } = useCurrencyUnits();
  const sym = symbolOf(settingsData?.data?.settings?.currency || "GBP") || "£";
  const d = data?.data;

  if (isError) return <div style={PANEL}><p style={{ margin: 0, color: "#b42318" }}>Could not load referrals.</p></div>;
  if (!d) return <div style={PANEL}><p style={{ margin: 0 }}>{isFetching ? "Loading…" : ""}</p></div>;

  const t = d.totals;
  const inv = d.invitedBy;
  const columns = [
    {
      key: "friend",
      header: "Friend",
      render: (r) => (
        <div className="flex flex-col gap-0.5">
          <Link to={`/customer-management/details/${r.friend.id}`} className="font-medium text-blue-700 hover:underline">{r.friend.name || `Customer ${r.friend.id}`}</Link>
          <span className="text-xs text-gray-500">{r.friend.email || r.friend.phone || ""}</span>
        </div>
      ),
    },
    { key: "joined", header: "Joined", render: (r) => <span>{formatDate(r.joinedAt)}<br /><span className="text-xs text-gray-500">{SOURCE_LABELS[r.source] || r.source}</span></span> },
    { key: "progressStatus", header: "Status", render: (r) => <DirectoryDotPill tone={PROGRESS_TONES[r.progress.key] || "neutral"}>{r.progress.label}</DirectoryDotPill> },
    {
      key: "order",
      header: "First order",
      render: (r) => (r.firstOrder
        ? <Link to={`/orders/details/${r.firstOrder.bookingId}`} className="text-blue-700 hover:underline">#{r.firstOrder.orderTrackId || r.firstOrder.bookingId}</Link>
        : <span className="text-gray-500">—</span>),
    },
    { key: "discountAmount", header: "Discount", render: (r) => <span className="tabular-nums">{money(r.discount.given, sym)}</span> },
    {
      key: "rewardStatus",
      header: "Reward",
      render: (r) => (
        <span className="flex flex-col items-start gap-1">
          <span className="tabular-nums">{money(r.reward.amount, sym)}</span>
          <DirectoryDotPill tone={REWARD_TONES[r.reward.status] || "neutral"}>{REWARD_LABELS[r.reward.status]}</DirectoryDotPill>
        </span>
      ),
    },
  ];

  return (
    <div style={{ display: "grid", gap: 16, gridTemplateColumns: "minmax(0, 1fr)" }}>
      <div style={PANEL}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="m-0 text-xs font-bold uppercase tracking-wide text-gray-500">Referral code</p>
            <p className="m-0 mt-1 font-mono text-2xl font-extrabold tracking-wider">{d.code || "—"}</p>
          </div>
          <div className="min-w-0 text-sm">
            <p className="m-0 text-xs font-bold uppercase tracking-wide text-gray-500">Invited by</p>
            {inv ? (
              <>
                <Link to={`/customer-management/details/${inv.referrer.id}`} className="mt-1 block font-medium text-blue-700 hover:underline">{inv.referrer.name || `Customer ${inv.referrer.id}`}</Link>
                <span className="text-gray-600">Code {inv.code} · {formatDate(inv.joinedAt)} · </span>
                <DirectoryDotPill tone={PROGRESS_TONES[inv.progress.key] || "neutral"}>{inv.progress.label}</DirectoryDotPill>
                <p className="m-0 mt-1 text-xs text-gray-500">Discount used: {money(inv.discount.given, sym)}</p>
              </>
            ) : (
              <p className="m-0 mt-1 text-gray-600">Joined without a referral code</p>
            )}
          </div>
        </div>
      </div>

      <DirectoryMetrics
        items={[
          { label: "Friends joined", value: t.friends, hint: `${t.ordered} ordered · ${t.completed} completed`, tone: "brand" },
          { label: "Discount given to friends", value: money(t.discountGiven, sym), hint: `${t.discountOrders} order${t.discountOrders === 1 ? "" : "s"}`, tone: "success" },
          { label: "Rewards earned", value: money(t.rewardAmountGiven, sym), hint: `${t.rewardsGiven} reward${t.rewardsGiven === 1 ? "" : "s"}${t.rewardsReversed ? ` · ${t.rewardsReversed} taken back` : ""}`, tone: "warning" },
        ]}
      />

      <div style={PANEL}>
        <h2 style={{ margin: "0 0 12px", fontSize: 16, fontWeight: 700 }}>Friends who joined with this code</h2>
        <DirectoryTableWrap>
          <Table columns={columns} rows={d.friends} rowKey={(r) => r.id} empty="No friends yet" />
        </DirectoryTableWrap>
        {d.friendsTotal > d.friends.length ? (
          <p className="m-0 mt-2 text-xs text-gray-500">
            Showing {d.friends.length} of {d.friendsTotal}. <Link to={`/promotion/referrals?tab=referrals`} className="text-blue-700 hover:underline">See all in Referrals</Link>
          </p>
        ) : null}
      </div>
    </div>
  );
}
