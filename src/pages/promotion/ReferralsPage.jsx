import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Button, Field, Input, Modal, PageHeader, Select, Table, Textarea } from "../../design-system";
import { PaginationBar } from "../misc-kit";
import {
  DirectoryActions, DirectoryActionView, DirectoryClearButton, DirectoryDateInput, DirectoryDotPill,
  DirectoryExportButton, DirectoryIdentity, DirectoryMetrics, DirectorySearch, DirectoryTableWrap,
  DirectoryToolSelect, DirectoryToolbar, DirectoryToolbarEnd, DirectoryViewModal,
} from "../directory-table/directoryTable";
import { ReportTabs } from "../reports/ReportToolbar";
import useToaster from "../../components/ui/Toaster";
import { useAccess } from "../../utilities/useAccess";
import { REVIEW_CHECKS, ALL_REVIEW_CHECKS, reviewChecksOf, reviewSummary, toggleReviewCheck } from "./referralReviewChecks";
import { getApiErrorMessage } from "../../store/services/apiErrors";
import { currencyPrefix, formatDate, labelWithCurrency } from "../../utilities/formatters";
import { csvFilename, downloadCsv } from "../../utilities/csvExport";
import { useCurrencyUnits } from "../../hooks/useCurrency";
import CurrencySelect from "./CurrencySelect";
import {
  useGetReferralSummaryQuery, useGetReferralsQuery, useLazyGetReferralsQuery, useGetReferralReferrersQuery,
  useLazyGetReferralReferrersQuery, useGetReferralByIdQuery, useGetReferralSettingsQuery,
  useSaveReferralSettingsMutation, useReviewReferralMutation,
} from "../../store/services/api";
import {
  PROGRESS_TONES, REWARD_LABELS, REWARD_TONES, SOURCE_LABELS, EVENT_LABELS, friendOfferPreview, money,
} from "./referralLabels";

const TABS = [
  { value: "overview", label: "Overview" },
  { value: "referrals", label: "All referrals" },
  { value: "referrers", label: "Top referrers" },
  { value: "settings", label: "Settings" },
];

const PANEL = "rounded-xl border border-gray-200 bg-white p-4";
const PAGE_SIZE = 25;
const debounceMs = 300;

function useDebounced(value) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), debounceMs);
    return () => clearTimeout(t);
  }, [value]);
  return v;
}

/** Friend's progress pill + any review flags. */
function ProgressCell({ row }) {
  return (
    <div className="flex flex-col items-start gap-1">
      <DirectoryDotPill tone={PROGRESS_TONES[row.progress?.key] || "neutral"}>{row.progress?.label || "—"}</DirectoryDotPill>
      {row.riskFlags?.length ? (
        <span className="text-xs text-amber-700">{row.riskFlags.map((f) => f.label).join(" · ")}</span>
      ) : null}
    </div>
  );
}

function RewardCell({ row, sym }) {
  const r = row.reward || {};
  return (
    <div className="flex flex-col items-start gap-1">
      <span className="tabular-nums">{money(r.amount, sym)}</span>
      <DirectoryDotPill tone={REWARD_TONES[r.status] || "neutral"}>{REWARD_LABELS[r.status] || r.status}</DirectoryDotPill>
    </div>
  );
}

function FirstOrderCell({ order, sym }) {
  if (!order) return <span className="text-gray-500">No order yet</span>;
  return (
    <div className="flex flex-col gap-0.5">
      <Link to={`/orders/details/${order.bookingId}`} className="font-medium text-blue-700 hover:underline">
        #{order.orderTrackId || order.bookingId}
      </Link>
      <span className="text-xs text-gray-600">
        {order.status || "—"}{order.total != null ? ` · ${money(order.total, sym)}` : ""}{order.paymentStatus ? ` · ${order.paymentStatus}` : ""}
      </span>
    </div>
  );
}

// ─── Overview ────────────────────────────────────────────────────────────────

function OverviewTab({ onOpen, onGoTo, sym }) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const { data, isFetching, isError, refetch } = useGetReferralSummaryQuery({ from, to });
  const { data: waiting } = useGetReferralsQuery({ progress: "review", limit: 10 });
  const t = data?.data?.totals;
  const { canCreate } = useAccess("promotion");
  const settings = data?.data?.settings;
  const waitingRows = waiting?.data?.rows || [];

  return (
    <div className="space-y-4">
      <div className={PANEL}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="m-0 text-xs font-bold uppercase tracking-wide text-gray-500">Current offer</p>
            {settings ? (
              <>
                <p className="m-0 mt-1 text-lg font-semibold text-gray-900">
                  Friend: {settings.friendOfferLabel} · Inviter: {settings.rewardLabel || "no reward"}
                </p>
                <p className="m-0 mt-1 text-sm text-gray-600">
                  {settings.enabled ? "Running" : "Switched off"} · friends have {settings.friendValidDays} days to order
                  {settings.rewardMaxPerReferrer ? ` · up to ${settings.rewardMaxPerReferrer} rewards per inviter` : " · no reward limit"}
                  {` · ${settings.currency}`}
                </p>
              </>
            ) : (
              <p className="m-0 mt-1 text-sm text-gray-600">Not set up yet. Open Settings to choose the offer and switch it on.</p>
            )}
          </div>
          <div className="flex items-center gap-2">
            {settings ? <DirectoryDotPill tone={settings.enabled ? "success" : "neutral"}>{settings.enabled ? "On" : "Off"}</DirectoryDotPill> : null}
            <Button size="sm" variant="secondary" onClick={() => onGoTo("settings")}>Settings</Button>
          </div>
        </div>
      </div>

      <DirectoryToolbar>
        <DirectoryDateInput id="ref-from" value={from} onChange={setFrom} aria-label="Joined from" title="Joined from" />
        <DirectoryDateInput id="ref-to" value={to} onChange={setTo} aria-label="Joined to" title="Joined to" />
        {from || to ? <DirectoryClearButton onClick={() => { setFrom(""); setTo(""); }} /> : null}
        <DirectoryToolbarEnd>
          <span className="text-xs text-gray-500">{from || to ? "Friends who joined in these dates" : "All time"}</span>
        </DirectoryToolbarEnd>
      </DirectoryToolbar>

      {isError ? (
        <div className={PANEL}>
          <p className="m-0 text-sm text-red-700">Could not load the referral figures.</p>
          <Button size="sm" variant="secondary" onClick={refetch}>Retry</Button>
        </div>
      ) : (
        <DirectoryMetrics
          items={[
            { label: "Friends joined", value: isFetching && !t ? "…" : t?.friends ?? 0, hint: t ? `${t.active} active · ${t.inReview} in review · ${t.rejected} rejected` : null, tone: "brand" },
            { label: "First orders", value: t?.ordered ?? 0, hint: t ? `${t.completed} completed · ${money(t.revenue, sym)} paid` : null, tone: "navy" },
            { label: "Discount given", value: money(t?.discountGiven, sym), hint: t ? `${t.discountOrders} order${t.discountOrders === 1 ? "" : "s"} · ${money(t.discountHeld, sym)} held on unpaid` : null, tone: "success" },
            { label: "Rewards given", value: money(t?.rewardAmountGiven, sym), hint: t ? `${t.rewardsGiven} inviter reward${t.rewardsGiven === 1 ? "" : "s"}${t.rewardsReversed ? ` · ${t.rewardsReversed} taken back` : ""}` : null, tone: "warning" },
          ]}
        />
      )}

      <div className={PANEL}>
        <div className="mb-2 flex items-center justify-between gap-2">
          <h3 className="m-0 text-sm font-semibold text-gray-900">Waiting for review {waitingRows.length ? `(${waiting?.data?.total})` : ""}</h3>
          {waitingRows.length ? <Button size="sm" variant="secondary" onClick={() => onGoTo("referrals", { progress: "review" })}>See all</Button> : null}
        </div>
        {!waitingRows.length ? (
          <p className="m-0 text-sm text-gray-500">Nothing to check. Sign-ups with the inviter&rsquo;s phone, email or phone app, and first orders sent to the inviter&rsquo;s address, wait here.</p>
        ) : (
          <ul className="m-0 list-none divide-y divide-gray-100 p-0">
            {waitingRows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div className="min-w-0 text-sm">
                  <span className="font-medium text-gray-900">{r.friend.name || `Customer ${r.friend.id}`}</span>
                  <span className="text-gray-500"> invited by {r.referrer.name || `Customer ${r.referrer.id}`}</span>
                  <p className="m-0 text-xs text-amber-700">{r.riskFlags.map((f) => f.label).join(" · ") || r.reward.note}</p>
                </div>
                <Button size="sm" onClick={() => onOpen(r.id)}>{canCreate ? "Review" : "View"}</Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

// ─── All referrals ───────────────────────────────────────────────────────────

const STATUS_OPTIONS = [
  { value: "", label: "Any status" },
  { value: "active", label: "Active" },
  { value: "review", label: "Waiting for review" },
  { value: "rejected", label: "Rejected" },
];
const REWARD_OPTIONS = [
  { value: "", label: "Any reward" },
  ...["waiting", "review", "given", "capped", "reversed", "none"].map((v) => ({ value: v, label: REWARD_LABELS[v] })),
];

const REFERRAL_CSV = (sym) => [
  { key: "id", header: "Referral" },
  { key: "joinedAt", header: "Joined", value: (r) => formatDate(r.joinedAt) },
  { key: "friend", header: "Friend", value: (r) => r.friend.name },
  { key: "friendEmail", header: "Friend email", value: (r) => r.friend.email },
  { key: "friendPhone", header: "Friend phone", value: (r) => r.friend.phone },
  { key: "inviter", header: "Invited by", value: (r) => r.referrer.name },
  { key: "inviterEmail", header: "Inviter email", value: (r) => r.referrer.email },
  { key: "code", header: "Code", value: (r) => r.code },
  { key: "source", header: "How", value: (r) => SOURCE_LABELS[r.source] || r.source },
  { key: "progress", header: "Progress", value: (r) => r.progress?.label },
  { key: "flags", header: "Flags", value: (r) => r.riskFlags.map((f) => f.label).join("; ") },
  { key: "firstOrder", header: "First order", value: (r) => (r.firstOrder ? r.firstOrder.orderTrackId || r.firstOrder.bookingId : "") },
  { key: "orderStatus", header: "Order status", value: (r) => r.firstOrder?.status || "" },
  { key: "orderTotal", header: `Order total (${sym})`, value: (r) => r.firstOrder?.total ?? "" },
  { key: "discount", header: `Discount given (${sym})`, value: (r) => r.discount.given },
  { key: "held", header: `Discount held (${sym})`, value: (r) => r.discount.held },
  { key: "reward", header: `Reward (${sym})`, value: (r) => r.reward.amount },
  { key: "rewardStatus", header: "Reward status", value: (r) => REWARD_LABELS[r.reward.status] || r.reward.status },
];

function ReferralsTab({ initial, onOpen, sym }) {
  const { canCreate } = useAccess("promotion");
  const toast = useToaster();
  const [search, setSearch] = useState(initial.search || "");
  const [status, setStatus] = useState(initial.status || "");
  const [rewardStatus, setRewardStatus] = useState(initial.rewardStatus || "");
  const [progress, setProgress] = useState(initial.progress || "");
  const [referrerId, setReferrerId] = useState(initial.referrerId || "");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const q = useDebounced(search.trim());
  const params = { search: q, status, rewardStatus, progress, referrerId, from, to };
  const { data, isFetching, isError, refetch } = useGetReferralsQuery({ ...params, page, limit: PAGE_SIZE });
  const [fetchAll, { isFetching: exporting }] = useLazyGetReferralsQuery();
  const rows = data?.data?.rows || [];
  const total = data?.data?.total || 0;
  useEffect(() => { setPage(1); }, [q, status, rewardStatus, progress, referrerId, from, to]);

  const exportCsv = async () => {
    try {
      const res = await fetchAll({ ...params, export: 1 }).unwrap();
      downloadCsv(csvFilename("referrals", { status, reward: rewardStatus, from, to }), REFERRAL_CSV(sym), res?.data?.rows || []);
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Could not download the referrals"));
    }
  };

  const filtered = Boolean(search || status || rewardStatus || progress || referrerId || from || to);
  const columns = [
    {
      key: "friend",
      header: "Friend",
      render: (r) => <DirectoryIdentity name={r.friend.name || `Customer ${r.friend.id}`} email={r.friend.email} meta={r.friend.phone} id={r.friend.id} />,
    },
    {
      key: "inviter",
      header: "Invited by",
      render: (r) => (
        <div className="flex flex-col gap-0.5">
          <Link to={`/customer-management/details/${r.referrer.id}`} className="font-medium text-blue-700 hover:underline">{r.referrer.name || `Customer ${r.referrer.id}`}</Link>
          <span className="font-mono text-xs text-gray-600">{r.code}</span>
        </div>
      ),
    },
    {
      key: "joined",
      header: "Joined",
      render: (r) => (
        <div className="flex flex-col gap-0.5">
          <span>{formatDate(r.joinedAt)}</span>
          <span className="text-xs text-gray-500">{SOURCE_LABELS[r.source] || r.source}</span>
        </div>
      ),
    },
    { key: "progressStatus", header: "Status", render: (r) => <ProgressCell row={r} /> },
    { key: "order", header: "First order", render: (r) => <FirstOrderCell order={r.firstOrder} sym={sym} /> },
    {
      key: "discountAmount",
      header: "Discount",
      render: (r) => (
        <div className="flex flex-col items-end gap-0.5 tabular-nums">
          <span>{money(r.discount.given, sym)}</span>
          {r.discount.held > 0 ? <span className="text-xs text-gray-500">{money(r.discount.held, sym)} held</span> : null}
        </div>
      ),
    },
    { key: "rewardStatus", header: "Reward", render: (r) => <RewardCell row={r} sym={sym} /> },
    {
      key: "actions",
      header: "Actions",
      render: (r) => (
        <DirectoryActions>
          {r.canReview && canCreate ? <Button size="sm" onClick={() => onOpen(r.id)}>Review</Button> : <DirectoryActionView onClick={() => onOpen(r.id)} />}
        </DirectoryActions>
      ),
    },
  ];

  return (
    <>
      <DirectoryToolbar>
        <DirectorySearch id="ref-search" value={search} onChange={setSearch} placeholder="Search code, name, email, phone…" />
        <DirectoryToolSelect>
          <Select aria-label="Status" options={STATUS_OPTIONS} value={status} onChange={(v) => setStatus(v ?? "")} placeholder="Any status" />
        </DirectoryToolSelect>
        <DirectoryToolSelect>
          <Select aria-label="Reward" options={REWARD_OPTIONS} value={rewardStatus} onChange={(v) => setRewardStatus(v ?? "")} placeholder="Any reward" />
        </DirectoryToolSelect>
        <DirectoryDateInput id="refl-from" value={from} onChange={setFrom} aria-label="Joined from" title="Joined from" />
        <DirectoryDateInput id="refl-to" value={to} onChange={setTo} aria-label="Joined to" title="Joined to" />
        {filtered ? (
          <DirectoryClearButton onClick={() => { setSearch(""); setStatus(""); setRewardStatus(""); setProgress(""); setReferrerId(""); setFrom(""); setTo(""); }} />
        ) : null}
        <DirectoryToolbarEnd>
          <DirectoryExportButton onClick={exportCsv} loading={exporting} disabled={!total} count={total} />
        </DirectoryToolbarEnd>
      </DirectoryToolbar>
      {progress === "review" || referrerId ? (
        <p className="mb-2 mt-0 text-sm text-gray-600">
          {progress === "review" ? "Showing only referrals waiting for a review. " : ""}
          {referrerId ? `Showing only friends of customer ${referrerId}. ` : ""}
        </p>
      ) : null}
      {isError ? (
        <div className={PANEL}>
          <p className="m-0 text-sm text-red-700">Could not load the referrals.</p>
          <Button size="sm" variant="secondary" onClick={refetch}>Retry</Button>
        </div>
      ) : (
        <DirectoryTableWrap>
          <Table columns={columns} rows={rows} rowKey={(r) => r.id} empty={isFetching ? "Loading…" : filtered ? "No referrals match" : "No referrals yet"} />
        </DirectoryTableWrap>
      )}
      <PaginationBar page={page} limit={PAGE_SIZE} total={total} onPageChange={setPage} />
    </>
  );
}

// ─── Top referrers ───────────────────────────────────────────────────────────

const SORTS = [
  { value: "friends", label: "Most friends" },
  { value: "discount", label: "Most discount given" },
  { value: "rewards", label: "Most rewards" },
  { value: "recent", label: "Latest friend" },
];

const REFERRER_CSV = (sym) => [
  { key: "referrerId", header: "Customer" },
  { key: "name", header: "Name" },
  { key: "email", header: "Email" },
  { key: "phone", header: "Phone" },
  { key: "code", header: "Code" },
  { key: "friends", header: "Friends joined" },
  { key: "ordered", header: "Ordered" },
  { key: "completed", header: "Completed" },
  { key: "discountOrders", header: "Orders with discount" },
  { key: "discountGiven", header: `Discount given (${sym})` },
  { key: "rewardsGiven", header: "Rewards" },
  { key: "rewardAmountGiven", header: `Rewards (${sym})` },
  { key: "waitingReview", header: "Waiting review" },
  { key: "lastJoinedAt", header: "Latest friend", value: (r) => formatDate(r.lastJoinedAt) },
];

function ReferrersTab({ onShowFriends, sym }) {
  const toast = useToaster();
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("friends");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const q = useDebounced(search.trim());
  const params = { search: q, sort, from, to };
  const { data, isFetching, isError, refetch } = useGetReferralReferrersQuery({ ...params, page, limit: PAGE_SIZE });
  const [fetchAll, { isFetching: exporting }] = useLazyGetReferralReferrersQuery();
  const rows = data?.data?.rows || [];
  const total = data?.data?.total || 0;
  useEffect(() => { setPage(1); }, [q, sort, from, to]);

  const exportCsv = async () => {
    try {
      const res = await fetchAll({ ...params, export: 1 }).unwrap();
      downloadCsv(csvFilename("top-referrers", { sort, from, to }), REFERRER_CSV(sym), res?.data?.rows || []);
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Could not download the list"));
    }
  };

  const columns = [
    {
      key: "inviter",
      header: "Inviter",
      render: (r) => (
        <div className="flex flex-col gap-0.5">
          <Link to={`/customer-management/details/${r.referrerId}`} className="font-medium text-blue-700 hover:underline">{r.name || `Customer ${r.referrerId}`}</Link>
          <span className="text-xs text-gray-500">{[r.email, r.phone].filter(Boolean).join(" · ")}</span>
        </div>
      ),
    },
    { key: "code", header: "Code", render: (r) => <span className="font-mono text-sm">{r.code}</span> },
    { key: "friendsCount", header: "Friends", align: "right", render: (r) => <span className="tabular-nums">{r.friends}</span> },
    { key: "orders", header: "Orders", render: (r) => <span className="tabular-nums" title="First orders placed · completed">{r.ordered} · {r.completed} done</span> },
    {
      key: "discountGiven",
      header: "Discount given",
      render: (r) => (
        <div className="flex flex-col items-end tabular-nums">
          <span>{money(r.discountGiven, sym)}</span>
          <span className="text-xs text-gray-500">{r.discountOrders} order{r.discountOrders === 1 ? "" : "s"}</span>
        </div>
      ),
    },
    {
      key: "rewardAmountGiven",
      header: "Rewards",
      render: (r) => (
        <div className="flex flex-col items-end tabular-nums">
          <span>{money(r.rewardAmountGiven, sym)}</span>
          <span className="text-xs text-gray-500">{r.rewardsGiven} given{r.waitingReview ? ` · ${r.waitingReview} to review` : ""}</span>
        </div>
      ),
    },
    { key: "lastJoinedAt", header: "Latest friend", render: (r) => formatDate(r.lastJoinedAt) },
    {
      key: "actions",
      header: "Actions",
      render: (r) => <Button size="sm" variant="secondary" onClick={() => onShowFriends(r.referrerId)}>Friends</Button>,
    },
  ];

  return (
    <>
      <DirectoryToolbar>
        <DirectorySearch id="refr-search" value={search} onChange={setSearch} placeholder="Search inviter, code, email, phone…" />
        <DirectoryToolSelect>
          <Select aria-label="Sort" options={SORTS} value={sort} onChange={(v) => setSort(v || "friends")} />
        </DirectoryToolSelect>
        <DirectoryDateInput id="refr-from" value={from} onChange={setFrom} aria-label="Friends joined from" title="Friends joined from" />
        <DirectoryDateInput id="refr-to" value={to} onChange={setTo} aria-label="Friends joined to" title="Friends joined to" />
        {search || from || to ? <DirectoryClearButton onClick={() => { setSearch(""); setFrom(""); setTo(""); }} /> : null}
        <DirectoryToolbarEnd>
          <DirectoryExportButton onClick={exportCsv} loading={exporting} disabled={!total} count={total} />
        </DirectoryToolbarEnd>
      </DirectoryToolbar>
      {isError ? (
        <div className={PANEL}>
          <p className="m-0 text-sm text-red-700">Could not load the inviters.</p>
          <Button size="sm" variant="secondary" onClick={refetch}>Retry</Button>
        </div>
      ) : (
        <DirectoryTableWrap>
          <Table columns={columns} rows={rows} rowKey={(r) => r.referrerId} empty={isFetching ? "Loading…" : "No inviters yet"} />
        </DirectoryTableWrap>
      )}
      <PaginationBar page={page} limit={PAGE_SIZE} total={total} onPageChange={setPage} />
    </>
  );
}

// ─── Settings ────────────────────────────────────────────────────────────────

const toForm = (s) => ({
  enabled: Boolean(s?.enabled),
  friendDiscountMode: s?.friendDiscountMode || "amount",
  friendDiscountValue: s?.friendDiscountValue ?? "",
  friendMaxDiscount: s?.friendMaxDiscount ?? "",
  friendMinOrder: s?.friendMinOrder ?? "",
  friendValidDays: s?.friendValidDays ?? 30,
  rewardAmount: s?.rewardAmount ?? "",
  rewardMaxPerReferrer: s?.rewardMaxPerReferrer ?? "",
  rewardExpiryDays: s?.rewardExpiryDays ?? "",
  currency: s?.currency || "GBP",
  reviewChecks: reviewChecksOf(s?.reviewChecks),
  changeNote: "",
});

const MODE_OPTIONS = [
  { value: "amount", label: "Amount off" },
  { value: "percent", label: "Percentage off" },
];

function SettingsTab() {
  const toast = useToaster();
  const { symbolOf } = useCurrencyUnits();
  const { data, isLoading, isError, refetch } = useGetReferralSettingsQuery();
  const [save, { isLoading: saving }] = useSaveReferralSettingsMutation();
  const { canUpdate } = useAccess("promotion");
  const current = data?.data?.settings;
  const history = data?.data?.history || [];
  const [form, setForm] = useState(null);
  const [confirm, setConfirm] = useState(false);
  const [warnings, setWarnings] = useState([]);
  const [allHistory, setAllHistory] = useState(false);

  useEffect(() => {
    if (data && !form) setForm(toForm(current || data?.data?.defaults));
  }, [data, form, current]);

  if (isError) {
    return (
      <div className={PANEL}>
        <p className="m-0 text-sm text-red-700">Could not load the referral settings.</p>
        <Button size="sm" variant="secondary" onClick={refetch}>Retry</Button>
      </div>
    );
  }
  if (isLoading || !form) return <div className={PANEL}><p className="m-0 text-sm text-gray-500">Loading…</p></div>;

  const sym = symbolOf(form.currency) || "£";
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const preview = friendOfferPreview(form, sym);
  const num = (v) => (v === "" || v == null ? null : Number(v));
  const offerChanges = current && (
    current.friendDiscountMode !== form.friendDiscountMode
    || Number(current.friendDiscountValue) !== Number(form.friendDiscountValue)
    || (form.friendDiscountMode === "percent" && num(current.friendMaxDiscount) !== num(form.friendMaxDiscount))
    || num(current.friendMinOrder) !== num(form.friendMinOrder)
    || current.currency !== form.currency
  );

  /** The same limits the server checks, so most mistakes are caught before the confirm step. */
  const formError = () => {
    const v = Number(form.friendDiscountValue);
    if (!(v > 0)) return "Enter the friend's discount (more than 0)";
    if (form.friendDiscountMode === "percent" && v > 100) return "A percentage can be at most 100";
    const days = Number(form.friendValidDays);
    if (!Number.isInteger(days) || days < 1 || days > 365) return "Days to use it must be a whole number from 1 to 365";
    if (form.friendMinOrder !== "" && Number(form.friendMinOrder) < 0) return "The smallest order can't be negative";
    if (form.rewardAmount !== "" && Number(form.rewardAmount) < 0) return "The inviter's credit can't be negative";
    if (form.rewardMaxPerReferrer !== "" && !(Number.isInteger(Number(form.rewardMaxPerReferrer)) && Number(form.rewardMaxPerReferrer) >= 1)) return "Most rewards per inviter must be a whole number, 1 or more";
    if (form.rewardExpiryDays !== "" && !(Number.isInteger(Number(form.rewardExpiryDays)) && Number(form.rewardExpiryDays) >= 1)) return "Credit expiry must be a whole number of days, 1 or more";
    if (!form.currency) return "Choose the currency";
    return null;
  };
  const askSave = () => {
    const err = formError();
    if (err) {
      toast.error(err);
      return;
    }
    setConfirm(true);
  };

  const doSave = async () => {
    try {
      const body = {
        enabled: form.enabled,
        friendDiscountMode: form.friendDiscountMode,
        friendDiscountValue: form.friendDiscountValue,
        friendMaxDiscount: form.friendDiscountMode === "percent" ? form.friendMaxDiscount : "",
        friendMinOrder: form.friendMinOrder,
        friendValidDays: form.friendValidDays,
        rewardAmount: form.rewardAmount === "" ? 0 : form.rewardAmount,
        rewardMaxPerReferrer: form.rewardMaxPerReferrer,
        rewardExpiryDays: form.rewardExpiryDays,
        currency: form.currency,
        reviewChecks: form.reviewChecks,
        changeNote: form.changeNote.trim() || null,
      };
      const res = await save(body).unwrap();
      setWarnings(res?.data?.warnings || []);
      setForm(toForm(res?.data?.settings));
      setConfirm(false);
      toast.success("Referral settings saved");
    } catch (err) {
      setConfirm(false);
      toast.error(getApiErrorMessage(err, "Could not save the referral settings"));
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div className="min-w-0 space-y-4">
        <fieldset disabled={!canUpdate} className="m-0 min-w-0 space-y-4 border-0 p-0">
        <div className={`${PANEL} space-y-4`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="m-0 text-sm font-semibold text-gray-900">Referrals on or off</h3>
              <p className="m-0 text-xs text-gray-500">Off: codes stop working for new friends. Friends already linked keep their offer.</p>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium">
              <input type="checkbox" checked={form.enabled} onChange={(e) => set("enabled", e.target.checked)} className="h-4 w-4" />
              {form.enabled ? "On" : "Off"}
            </label>
          </div>
        </div>

        <div className={`${PANEL} space-y-3`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="m-0 text-sm font-semibold text-gray-900">Check before a referral counts</h3>
              <p className="m-0 text-xs text-gray-500">On: a referral that matches a ticked check waits in &ldquo;Being checked&rdquo; until an admin approves it; no discount or reward before that. Off: every referral counts straight away.</p>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium">
              <input
                type="checkbox"
                checked={form.reviewChecks.length > 0}
                onChange={(e) => set("reviewChecks", e.target.checked ? [...ALL_REVIEW_CHECKS] : [])}
                className="h-4 w-4"
              />
              {form.reviewChecks.length > 0 ? "Review on" : "Review off"}
            </label>
          </div>
          {form.reviewChecks.length > 0 ? (
            <div className="grid gap-2">
              {REVIEW_CHECKS.map((c) => (
                <label key={c.key} className="flex cursor-pointer items-start gap-2 rounded-lg border border-gray-100 px-3 py-2 text-sm">
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4"
                    checked={form.reviewChecks.includes(c.key)}
                    onChange={(e) => set("reviewChecks", toggleReviewCheck(form.reviewChecks, c.key, e.target.checked))}
                  />
                  <span>
                    <span className="text-gray-900">{c.label}</span>
                    <span className="block text-xs text-gray-500">Checked {c.when}</span>
                  </span>
                </label>
              ))}
            </div>
          ) : (
            <p className="m-0 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">Review is off: a friend on the inviter&rsquo;s own phone, number, email or address gets the offer, and the inviter gets the reward, without an admin check.</p>
          )}
          <p className="m-0 text-xs text-gray-500">Applies to new sign-ups and rewards from now on. Referrals already waiting in &ldquo;Being checked&rdquo; still need Approve or Reject.</p>
        </div>

        <div className={`${PANEL} space-y-4`}>
          <h3 className="m-0 text-sm font-semibold text-gray-900">What the friend gets (first order only)</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Discount type">
              <Select options={MODE_OPTIONS} value={form.friendDiscountMode} onChange={(v) => set("friendDiscountMode", v || "amount")} />
            </Field>
            <Field label={form.friendDiscountMode === "percent" ? "Discount (%) *" : labelWithCurrency("Discount *", sym)}>
              <Input type="number" min="0" step="0.01" value={form.friendDiscountValue} onChange={(e) => set("friendDiscountValue", e.target.value)} placeholder={form.friendDiscountMode === "percent" ? "e.g. 20" : "e.g. 10"} />
            </Field>
            {form.friendDiscountMode === "percent" ? (
              <Field label={labelWithCurrency("Most a friend can save", sym)} hint="Empty = no limit">
                <Input type="number" min="0" step="0.01" value={form.friendMaxDiscount} onChange={(e) => set("friendMaxDiscount", e.target.value)} placeholder="e.g. 15" />
              </Field>
            ) : null}
            <Field label={labelWithCurrency("Smallest order", sym)} hint="Laundry total needed for the offer. Empty or 0 = any order">
              <Input type="number" min="0" step="0.01" value={form.friendMinOrder} onChange={(e) => set("friendMinOrder", e.target.value)} placeholder="e.g. 20" />
            </Field>
            <Field label="Days to use it *" hint="From the day the friend joins (1–365)">
              <Input type="number" min="1" max="365" step="1" value={form.friendValidDays} onChange={(e) => set("friendValidDays", e.target.value)} />
            </Field>
            <Field label="Currency *" hint="Zones in another currency do not get the offer">
              <CurrencySelect value={form.currency} onChange={(v) => set("currency", v)} />
            </Field>
          </div>
          <p className="m-0 rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-900">Friend sees: <strong>{preview || "—"}</strong></p>
        </div>

        <div className={`${PANEL} space-y-4`}>
          <h3 className="m-0 text-sm font-semibold text-gray-900">What the inviter gets</h3>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label={labelWithCurrency("Credit per friend", sym)} hint="Given when the friend's first order is delivered and paid. 0 = no reward">
              <Input type="number" min="0" step="0.01" value={form.rewardAmount} onChange={(e) => set("rewardAmount", e.target.value)} placeholder="e.g. 5" />
            </Field>
            <Field label="Most rewards per inviter" hint="Empty = no limit">
              <Input type="number" min="1" step="1" value={form.rewardMaxPerReferrer} onChange={(e) => set("rewardMaxPerReferrer", e.target.value)} placeholder="e.g. 10" />
            </Field>
            <Field label="Credit expires after (days)" hint="Empty = normal credit expiry">
              <Input type="number" min="1" step="1" value={form.rewardExpiryDays} onChange={(e) => set("rewardExpiryDays", e.target.value)} placeholder="e.g. 90" />
            </Field>
          </div>
          <p className="m-0 text-xs text-gray-500">The platform pays both the friend&rsquo;s discount and the reward; the shop&rsquo;s earning is never reduced. If another offer saves the friend more on the same order, that one is used instead.</p>
        </div>

        <div className={`${PANEL} space-y-3`}>
          <Field label="Note for the history" hint="Why this change (optional)">
            <Textarea rows={2} value={form.changeNote} onChange={(e) => set("changeNote", e.target.value)} placeholder="e.g. Christmas: £15 off for friends" />
          </Field>
          {warnings.length ? (
            <ul className="m-0 list-disc space-y-1 rounded-lg border border-amber-200 bg-amber-50 py-2 pl-8 pr-3 text-sm text-amber-900">
              {warnings.map((w) => <li key={w}>{w}</li>)}
            </ul>
          ) : null}
          {canUpdate ? (
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => { setForm(toForm(current || data?.data?.defaults)); setWarnings([]); }} disabled={saving}>Reset</Button>
              <Button onClick={askSave} disabled={saving}>{saving ? "Saving…" : "Save settings"}</Button>
            </div>
          ) : null}
        </div>
        </fieldset>
      </div>

      <div className="min-w-0">
        <div className={`${PANEL} space-y-3`}>
          <h3 className="m-0 text-sm font-semibold text-gray-900">History</h3>
          {!history.length ? (
            <p className="m-0 text-sm text-gray-500">Not saved yet.</p>
          ) : (
            <ol className="m-0 list-none space-y-3 p-0">
              {(allHistory ? history : history.slice(0, 6)).map((h) => (
                <li key={h.id} className="rounded-lg border border-gray-100 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs text-gray-500">{formatDate(h.createdAt, "DD MMM YYYY, HH:mm")} · {h.by?.name || h.by?.email || "System"}</span>
                    <span className="flex gap-1">
                      {h.isCurrent ? <DirectoryDotPill tone="success">Current</DirectoryDotPill> : null}
                      <DirectoryDotPill tone={h.enabled ? "info" : "neutral"}>{h.enabled ? "On" : "Off"}</DirectoryDotPill>
                    </span>
                  </div>
                  <p className="m-0 mt-1 text-sm text-gray-900">Friend: {h.friendOfferLabel}</p>
                  <p className="m-0 text-sm text-gray-700">Inviter: {h.rewardLabel || "no reward"}{h.rewardMaxPerReferrer ? ` · up to ${h.rewardMaxPerReferrer}` : ""} · {h.friendValidDays} days</p>
                  <p className="m-0 text-xs text-gray-500">{reviewSummary(h.reviewChecks)}</p>
                  {h.changeNote ? <p className="m-0 mt-1 text-xs italic text-gray-500">&ldquo;{h.changeNote}&rdquo;</p> : null}
                </li>
              ))}
            </ol>
          )}
          {history.length > 6 ? (
            <Button size="sm" variant="secondary" onClick={() => setAllHistory((v) => !v)}>
              {allHistory ? "Show fewer" : `Show all ${history.length}`}
            </Button>
          ) : null}
        </div>
      </div>

      <Modal
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Save referral settings?"
        primaryLabel={saving ? "Saving…" : "Save"}
        onPrimary={doSave}
        primaryDisabled={saving}
      >
        <div className="space-y-2 text-sm text-gray-700">
          <p className="m-0">Friend: <strong>{preview}</strong></p>
          <p className="m-0">Inviter: <strong>{Number(form.rewardAmount) > 0 ? `${currencyPrefix(sym)}${Number(form.rewardAmount).toFixed(2).replace(/\.00$/, "")} credit` : "no reward"}</strong></p>
          <p className="m-0">Referrals will be <strong>{form.enabled ? "on" : "off"}</strong>.</p>
          <p className="m-0">Admin check: <strong>{reviewSummary(form.reviewChecks)}</strong>.</p>
          {offerChanges ? (
            <p className="m-0 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-blue-900">The friend&rsquo;s offer changes: new friends get the new one. Friends who already joined keep the offer they joined with.</p>
          ) : null}
        </div>
      </Modal>
    </div>
  );
}

// ─── One referral (view + review) ───────────────────────────────────────────

function ReferralModal({ id, onClose, sym }) {
  const toast = useToaster();
  const { data, isFetching } = useGetReferralByIdQuery(id, { skip: !id });
  const [review, { isLoading: saving }] = useReviewReferralMutation();
  const { canCreate } = useAccess("promotion");
  const [note, setNote] = useState("");
  const r = data?.data;
  useEffect(() => { setNote(""); }, [id]);

  const decide = async (decision) => {
    if (decision === "reject" && note.trim().length < 3) {
      toast.error("Write why it is rejected");
      return;
    }
    try {
      await review({ id, decision, note: note.trim() }).unwrap();
      toast.success(decision === "approve" ? "Approved" : "Rejected");
      setNote("");
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Could not save the review"));
    }
  };

  const reviewWhat = r?.status === "review" ? "referral" : r?.reward?.status === "review" ? "reward" : null;

  return (
    <DirectoryViewModal open={!!id} onClose={onClose} title={r ? `Referral #${r.id}` : "Referral"} size="lg">
      {!r ? (
        <p className="m-0 text-sm text-gray-500">{isFetching ? "Loading…" : "Not found"}</p>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <DirectoryDotPill tone={PROGRESS_TONES[r.progress.key] || "neutral"}>{r.progress.label}</DirectoryDotPill>
            <DirectoryDotPill tone={REWARD_TONES[r.reward.status] || "neutral"}>Reward: {REWARD_LABELS[r.reward.status]}</DirectoryDotPill>
            <span className="text-xs text-gray-500">Code <span className="font-mono">{r.code}</span> · {SOURCE_LABELS[r.source] || r.source} · {formatDate(r.joinedAt, "DD MMM YYYY, HH:mm")}</span>
          </div>

          {r.riskFlags.length ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <strong>Check:</strong> {r.riskFlags.map((f) => f.label).join(" · ")}
            </div>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
            {[["Friend", r.friend], ["Invited by", r.referrer]].map(([label, p]) => (
              <div key={label} className="rounded-lg border border-gray-200 p-3">
                <p className="m-0 text-xs font-bold uppercase tracking-wide text-gray-500">{label}</p>
                <Link to={`/customer-management/details/${p.id}`} className="mt-1 block font-medium text-blue-700 hover:underline">{p.name || `Customer ${p.id}`}</Link>
                <p className="m-0 text-sm text-gray-600">{p.email || "—"}</p>
                <p className="m-0 text-sm text-gray-600">{p.phone || "—"}</p>
                {p.joinedAt ? <p className="m-0 text-xs text-gray-500">Account made {formatDate(p.joinedAt)}</p> : null}
              </div>
            ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-gray-200 p-3">
              <p className="m-0 text-xs font-bold uppercase tracking-wide text-gray-500">First order</p>
              <div className="mt-1 text-sm"><FirstOrderCell order={r.firstOrder} sym={sym} /></div>
            </div>
            <div className="rounded-lg border border-gray-200 p-3">
              <p className="m-0 text-xs font-bold uppercase tracking-wide text-gray-500">Discount</p>
              <p className="m-0 mt-1 text-lg font-semibold tabular-nums">{money(r.discount.given, sym)}</p>
              <p className="m-0 text-xs text-gray-500">
                {r.discount.held > 0
                  ? `${money(r.discount.held, sym)} held on an unpaid order`
                  : r.discount.given > 0
                    ? "Used on the first order"
                    : r.expiresAt ? `Offer ${new Date(r.expiresAt) < new Date() ? "ended" : "ends"} ${formatDate(r.expiresAt)}` : ""}
              </p>
            </div>
            <div className="rounded-lg border border-gray-200 p-3">
              <p className="m-0 text-xs font-bold uppercase tracking-wide text-gray-500">Inviter reward</p>
              <p className="m-0 mt-1 text-lg font-semibold tabular-nums">{money(r.reward.amount, sym)}</p>
              <p className="m-0 text-xs text-gray-500">{r.reward.note || (r.reward.givenAt ? `Given ${formatDate(r.reward.givenAt)}` : REWARD_LABELS[r.reward.status])}</p>
            </div>
          </div>

          {reviewWhat && canCreate ? (
            <div className="space-y-2 rounded-lg border border-blue-200 bg-blue-50 p-3">
              <p className="m-0 text-sm font-semibold text-blue-900">
                {reviewWhat === "referral"
                  ? "Approve this referral? The friend gets the offer (a fresh offer period starts now)."
                  : "Approve the inviter's reward? The credit is added to their account now."}
              </p>
              <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (needed to reject)" />
              <div className="flex justify-end gap-2">
                <Button variant="secondary" onClick={() => decide("reject")} disabled={saving}>Reject</Button>
                <Button onClick={() => decide("approve")} disabled={saving}>{saving ? "Saving…" : "Approve"}</Button>
              </div>
            </div>
          ) : r.review?.note ? (
            <p className="m-0 rounded-lg bg-gray-50 px-3 py-2 text-sm text-gray-600">Review note: &ldquo;{r.review.note}&rdquo; ({formatDate(r.review.at)})</p>
          ) : null}

          <div>
            <h4 className="m-0 mb-2 text-sm font-semibold text-gray-900">History</h4>
            <ol className="m-0 list-none space-y-2 border-l border-gray-200 p-0 pl-4">
              {r.events.map((e) => (
                <li key={e.id} className="text-sm">
                  <span className="font-medium text-gray-900">{EVENT_LABELS[e.action] || e.action}</span>
                  <span className="text-gray-500"> · {formatDate(e.at, "DD MMM YYYY, HH:mm")}{e.actor?.name ? ` · ${e.actor.name}` : e.actorType === "system" ? " · automatic" : ""}</span>
                  {e.details?.note ? <p className="m-0 text-xs italic text-gray-500">&ldquo;{e.details.note}&rdquo;</p> : null}
                  {e.details?.amount != null ? <p className="m-0 text-xs text-gray-500">{money(e.details.amount, sym)}</p> : null}
                  {e.details?.reversed != null ? <p className="m-0 text-xs text-gray-500">{money(e.details.reversed, sym)} taken back{e.details.spent > 0 ? `, ${money(e.details.spent, sym)} was already spent` : ""}</p> : null}
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}
    </DirectoryViewModal>
  );
}

// ─── Page ────────────────────────────────────────────────────────────────────

export default function ReferralsPage() {
  const [params, setParams] = useSearchParams();
  const tab = TABS.some((t) => t.value === params.get("tab")) ? params.get("tab") : "overview";
  const [openId, setOpenId] = useState(params.get("view") ? Number(params.get("view")) : null);
  const [listFilter, setListFilter] = useState({});
  const { data: settingsData } = useGetReferralSettingsQuery();
  const { symbolOf } = useCurrencyUnits();
  const sym = useMemo(() => symbolOf(settingsData?.data?.settings?.currency || "GBP") || "£", [settingsData, symbolOf]);

  const goTo = (value, filter = {}) => {
    setListFilter(filter);
    const next = new URLSearchParams(params);
    next.set("tab", value);
    next.delete("view");
    setParams(next, { replace: true });
  };

  return (
    <>
      <PageHeader
        title="Refer a friend"
        description="Customers share their code. A friend who joins with it gets money off their first order; the inviter gets credit once that order is delivered and paid."
      />
      <ReportTabs tabs={TABS} value={tab} onChange={(t) => goTo(t.value)} />
      {tab === "overview" && <OverviewTab onOpen={setOpenId} onGoTo={goTo} sym={sym} />}
      {tab === "referrals" && <ReferralsTab key={JSON.stringify(listFilter)} initial={listFilter} onOpen={setOpenId} sym={sym} />}
      {tab === "referrers" && <ReferrersTab sym={sym} onShowFriends={(referrerId) => goTo("referrals", { referrerId: String(referrerId) })} />}
      {tab === "settings" && <SettingsTab />}
      <ReferralModal id={openId} onClose={() => setOpenId(null)} sym={sym} />
    </>
  );
}
