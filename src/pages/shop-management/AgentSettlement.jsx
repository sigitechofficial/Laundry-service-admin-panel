import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  Button,
  Field,
  Input,
  Modal,
  Select,
  Table,
  Textarea,
} from "../../design-system";
import { Delay } from "../../components/shared/Loaders";
import useToaster from "../../components/ui/Toaster";
import {
  DATE_TIME_FORMAT,
  formatAmount,
  formatDate,
  formatMoney,
  resolveCurrencySymbol,
} from "../../utilities/formatters";
import { formatPhoneWithCountryCode } from "../../utilities/contactLinks";
import { csvFormat } from "../../utilities/csvExport";
import { useCsvExport } from "../../hooks/useCsvExport";
import {
  DirectoryActions,
  DirectoryActionView,
  DirectoryClearButton,
  DirectoryExportButton,
  DirectoryIdentity,
  DirectoryMetrics,
  DirectoryMoney,
  DirectorySearch,
  DirectoryTableWrap,
  DirectoryToolbar,
  DirectoryToolbarEnd,
  DirectoryToolSelect,
  DirectoryViewModal,
} from "../directory-table/directoryTable";
import ListPagination from "../order-management/ListPagination";
import {
  useGetAgentsCashDueQuery,
  useLazyGetAgentsCashDueQuery,
  useGetPendingRemittancesQuery,
  useGetPendingWithdrawalsQuery,
  useConfirmCashRemittanceMutation,
  useRejectCashRemittanceMutation,
  useApproveWithdrawalMutation,
  useRejectWithdrawalMutation,
  useRecordCashSettlementMutation,
  useRecordAgentPayoutMutation,
  useSyncAgentWalletsMutation,
} from "../../store/services/api";
import { shopSettlementPath } from "../reports/reportUi";
import {
  AlreadySubmittedNotice,
  DisabledReason,
  RealMoneyCheck,
  PayoutDestination,
  RemittanceNotes,
  SettlementFigures,
} from "./settlementActionParts";
import {
  NO_STRIPE_REASON,
  cashStillToRecord,
  figureAfter,
  parseSettlementAmount,
  settlementErrorMessage,
} from "./settlementMoney";
import { useAccess } from "../../utilities/useAccess";

const isSuccess = (res) => res?.status === "1" || res?.status === 1;

function formatAgentMoney(amount, source) {
  return formatAmount(amount, source);
}

const emptyActionModal = {
  open: false,
  type: null,
  shopId: null,
  agentId: null,
  agentName: "",
  shopName: "",
  remittanceId: null,
  withdrawalId: null,
  currency: "",
  cashDue: 0,
  pending: 0,
  payable: 0,
  rowAmount: 0,
  agentNote: "",
  amount: "",
  note: "",
  connectReady: true,
  confirmedReal: false,
};

const SETTLEMENT_TABS = ["cash-due", "remittances", "withdrawals"];

const TAB_ROW = {
  display: "flex",
  flexWrap: "wrap",
  gap: 8,
  alignItems: "center",
  marginBottom: 12,
};

const PAGE_ROW = {
  display: "flex",
  flexWrap: "wrap",
  gap: 12,
  alignItems: "center",
  marginTop: 16,
};

const FORMULA_CARD = {
  padding: 16,
  border: "1px solid #e6e9f0",
  borderRadius: 16,
  background: "#fff",
  boxShadow: "0 1px 2px rgba(16, 21, 31, 0.04)",
  marginBottom: 16,
};

const SEARCH_DEBOUNCE_MS = 400;
const CASH_DUE_DEFAULT_PAGE_SIZE = 20;
const CASH_DUE_DEFAULT_SORT_BY = "cashDueToPlatform";

/** Server `sortBy` allowlist for admin/agents/cash-due. */
const CASH_DUE_SORT_OPTIONS = [
  { value: "cashDueToPlatform", label: "Sort: Cash due" },
  { value: "shopName", label: "Sort: Shop" },
  { value: "agentName", label: "Sort: Agent" },
];

const SORT_DIR_OPTIONS = [
  { value: "desc", label: "High → low / Z → A" },
  { value: "asc", label: "Low → high / A → Z" },
];

/** Table header key → server `sortBy`. Other cash-due columns are not server-sortable. */
const CASH_DUE_TABLE_SORT_TO_API = {
  name: "shopName",
  cashDueLabel: "cashDueToPlatform",
};

/** CSV columns operate on the raw API cash-due row (export mode returns the same shape). */
const CASH_DUE_CSV_COLUMNS = [
  { header: "Shop ID", key: "shopId" },
  { header: "Shop", value: (a) => a?.shopName || "" },
  { header: "Agent / owner", value: (a) => a?.agentName || "" },
  { header: "Owner user ID", key: "agentUserId" },
  { header: "Email", value: (a) => a?.agentEmail || "" },
  {
    header: "Phone",
    value: (a) => formatPhoneWithCountryCode(a?.agentCountryCode, a?.agentPhone),
  },
  { header: "Address", value: (a) => a?.shopAddress || "" },
  { header: "Currency", value: (a) => a?.currency || "" },
  { header: "Cash collected", value: (a) => csvFormat.money(a?.totalCashCollected) },
  { header: "Cash remitted", value: (a) => csvFormat.money(a?.totalCashRemitted) },
  { header: "Pending remittance", value: (a) => csvFormat.money(a?.pendingCashRemittance) },
  { header: "Cash due to platform", value: (a) => csvFormat.money(a?.cashDueToPlatform) },
  { header: "Platform owes agent", value: (a) => csvFormat.money(a?.platformOwesAgent) },
  { header: "Total paid out", value: (a) => csvFormat.money(a?.totalAgentPayouts) },
  { header: "Total withdrawn", value: (a) => csvFormat.money(a?.totalWithdrawn) },
  { header: "Last remitted at", value: (a) => csvFormat.dateTime(a?.lastCashRemittedAt) },
];

/** Client-side rows (already mapped for the table). */
const REMITTANCE_CSV_COLUMNS = [
  { header: "Remittance ID", key: "id" },
  { header: "Shop ID", key: "shopId" },
  { header: "Owner user ID", key: "agentUserId" },
  { header: "Agent", value: (r) => (r.name === "-" ? "" : r.name) },
  { header: "Email", value: (r) => (r.email === "-" ? "" : r.email) },
  { header: "Currency", value: (r) => r.currency || "" },
  { header: "Amount", value: (r) => csvFormat.money(r.amount) },
  { header: "Agent note", value: (r) => r.note || "" },
  { header: "Admin note", value: (r) => r.adminNote || "" },
  { header: "Description", value: (r) => (r.description === "-" ? "" : r.description) },
  { header: "Submitted at", value: (r) => csvFormat.dateTime(r.submittedAtMs || null) },
  { header: "Reviewed at", value: (r) => csvFormat.dateTime(r.reviewedAt || null) },
];

const WITHDRAWAL_CSV_COLUMNS = [
  { header: "Withdrawal ID", key: "id" },
  { header: "Shop ID", key: "shopId" },
  { header: "Owner user ID", key: "agentUserId" },
  { header: "Shop / agent", value: (r) => (r.name === "-" ? "" : r.name) },
  { header: "Email", value: (r) => (r.email === "-" ? "" : r.email) },
  { header: "Currency", value: (r) => r.currency || "" },
  { header: "Amount", value: (r) => csvFormat.money(r.amount) },
  { header: "Stripe Connect ready", value: (r) => csvFormat.bool(r.connectReady) },
  { header: "Note", value: (r) => (r.description === "-" ? "" : r.description) },
  { header: "Requested at", value: (r) => csvFormat.dateTime(r.submittedAtMs || null) },
];

function matchesSearch(row, term) {
  if (!term) return true;
  const q = term.toLowerCase();
  return Object.entries(row).some(([key, value]) => {
    if (key === "actions") return false;
    return String(value ?? "")
      .toLowerCase()
      .includes(q);
  });
}

function compareSettlementRows(a, b, sortBy, sortDir) {
  const dir = sortDir === "asc" ? 1 : -1;
  const av = a?.[sortBy];
  const bv = b?.[sortBy];
  if (typeof av === "number" && typeof bv === "number") {
    return (av - bv) * dir;
  }
  return (
    String(av ?? "").localeCompare(String(bv ?? ""), undefined, {
      sensitivity: "base",
      numeric: true,
    }) * dir
  );
}

export default function AgentSettlement() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { success, error: showError } = useToaster();
  // `?tab=remittances` lets the shop detail page link straight to Pending remittances.
  const [tab, setTab] = useState(() => {
    const requested = searchParams.get("tab");
    return SETTLEMENT_TABS.includes(requested) ? requested : "cash-due";
  });
  const [searchTerm, setSearchTerm] = useState("");
  // Client-side sort for the remittance / withdrawal tabs (small, already-loaded pages).
  const [sortBy, setSortBy] = useState("submittedAtMs");
  const [sortDir, setSortDir] = useState("desc");
  // Server-side search / sort / paging for the cash-due tab.
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [cashSortBy, setCashSortBy] = useState(CASH_DUE_DEFAULT_SORT_BY);
  const [cashSortDir, setCashSortDir] = useState("desc");
  const [cashPage, setCashPage] = useState(1);
  const [cashPageSize, setCashPageSizeState] = useState(CASH_DUE_DEFAULT_PAGE_SIZE);
  const [remittancePage, setRemittancePage] = useState(1);
  const [withdrawalPage, setWithdrawalPage] = useState(1);
  const [actionModal, setActionModal] = useState(emptyActionModal);
  const [viewRow, setViewRow] = useState(null);
  const actingRef = useRef(false);

  useEffect(() => {
    const handle = window.setTimeout(() => {
      setDebouncedSearch(searchTerm.trim());
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(handle);
  }, [searchTerm]);

  // Any cash-due filter / sort / page-size change restarts from page 1.
  useEffect(() => {
    setCashPage(1);
  }, [debouncedSearch, cashSortBy, cashSortDir, cashPageSize]);

  const setCashPageSize = useCallback((size) => {
    setCashPageSizeState(size);
    setCashPage(1);
  }, []);

  /** Filter + sort params shared by the paged cash-due query and its CSV export. */
  const cashDueFilterParams = useMemo(
    () => ({
      search: debouncedSearch || undefined,
      sortBy: cashSortBy,
      sortDir: cashSortDir,
    }),
    [debouncedSearch, cashSortBy, cashSortDir]
  );

  const cashDueParams = useMemo(
    () => ({ ...cashDueFilterParams, page: cashPage, limit: cashPageSize }),
    [cashDueFilterParams, cashPage, cashPageSize]
  );

  const {
    data: cashDueResponse,
    isLoading: cashDueLoading,
    isFetching: cashDueFetching,
    isError: cashDueError,
    refetch: refetchCashDue,
    // Not skipped on the other tabs: the totals cards above every tab come from this list,
    // so confirming a remittance or approving a withdrawal must refresh them too.
  } = useGetAgentsCashDueQuery(cashDueParams);
  const [fetchCashDueForExport] = useLazyGetAgentsCashDueQuery();

  const {
    data: remittanceResponse,
    isLoading: remittanceLoading,
    isError: remittanceError,
    refetch: refetchRemittances,
  } = useGetPendingRemittancesQuery(
    { page: remittancePage, limit: 20 },
    { skip: tab !== "remittances" }
  );

  const {
    data: withdrawalResponse,
    isLoading: withdrawalLoading,
    isError: withdrawalError,
    refetch: refetchWithdrawals,
  } = useGetPendingWithdrawalsQuery(
    { page: withdrawalPage, limit: 20 },
    { skip: tab !== "withdrawals" }
  );

  const [confirmRemittance, { isLoading: confirming }] =
    useConfirmCashRemittanceMutation();
  const [rejectRemittance, { isLoading: rejecting }] =
    useRejectCashRemittanceMutation();
  const [approveWithdrawal, { isLoading: approvingWithdrawal }] =
    useApproveWithdrawalMutation();
  const [rejectWithdrawal, { isLoading: rejectingWithdrawal }] =
    useRejectWithdrawalMutation();
  const [recordCashSettlement, { isLoading: recordingCash }] =
    useRecordCashSettlementMutation();
  const [recordPayout, { isLoading: recordingPayout }] =
    useRecordAgentPayoutMutation();
  const [syncAgentWallets, { isLoading: syncingWallets }] =
    useSyncAgentWalletsMutation();
  const { canCreate, canUpdate } = useAccess("shopManagement");

  const isActing =
    confirming ||
    rejecting ||
    approvingWithdrawal ||
    rejectingWithdrawal ||
    recordingCash ||
    recordingPayout ||
    syncingWallets;

  const cashDueAgents = useMemo(
    () => cashDueResponse?.data?.agents || [],
    [cashDueResponse?.data?.agents]
  );
  const cashDuePagination = cashDueResponse?.data?.pagination || {};
  const cashDueTotalRows =
    Number(cashDuePagination.totalRecords ?? cashDuePagination.total ?? cashDueAgents.length) || 0;
  const remittances = useMemo(
    () => remittanceResponse?.data?.remittances || [],
    [remittanceResponse?.data?.remittances]
  );
  const remittancePagination = remittanceResponse?.data?.pagination || {};
  const withdrawals = useMemo(
    () => withdrawalResponse?.data?.withdrawals || [],
    [withdrawalResponse?.data?.withdrawals]
  );
  const withdrawalPagination = withdrawalResponse?.data?.pagination || {};

  const summary = useMemo(() => {
    const symbols = new Set(
      cashDueAgents.map((agent) => resolveCurrencySymbol(agent))
    );
    const currencySymbol = symbols.size === 1 ? [...symbols][0] : "";
    // Prefer server totals (whole filtered set); fall back to page sums for older APIs.
    const serverSummary = cashDueResponse?.data?.summary;
    if (serverSummary && typeof serverSummary === "object") {
      return {
        totalCashDue: Number(serverSummary.totalCashDue || 0),
        totalPending: Number(serverSummary.totalPending || 0),
        totalPayable: Number(serverSummary.totalPayable || 0),
        totalRemitted: Number(serverSummary.totalRemitted || 0),
        totalReleased: Number(serverSummary.totalReleased || 0),
        currencySymbol,
        fromServer: true,
      };
    }
    const totalCashDue = cashDueAgents.reduce(
      (sum, row) => sum + Number(row.cashDueToPlatform || 0),
      0
    );
    const totalPending = cashDueAgents.reduce(
      (sum, row) => sum + Number(row.pendingCashRemittance || 0),
      0
    );
    const totalPayable = cashDueAgents.reduce(
      (sum, row) => sum + Number(row.platformOwesAgent || 0),
      0
    );
    const totalRemitted = cashDueAgents.reduce(
      (sum, row) => sum + Number(row.totalCashRemitted || 0),
      0
    );
    const totalReleased = cashDueAgents.reduce(
      (sum, row) => sum + Number(row.totalAgentPayouts || 0),
      0
    );
    return {
      totalCashDue,
      totalPending,
      totalPayable,
      totalRemitted,
      totalReleased,
      currencySymbol,
      fromServer: false,
    };
  }, [cashDueAgents, cashDueResponse?.data?.summary]);

  const cashDueTableData = useMemo(
    () =>
      cashDueAgents.map((agent, index) => ({
        id: agent.shopId,
        shopId: agent.shopId,
        agentUserId: agent.agentUserId,
        rowKey: `cash-${agent.shopId ?? agent.agentUserId ?? "unknown"}-${index}`,
        sl: (cashPage - 1) * cashPageSize + index + 1,
        phone: formatPhoneWithCountryCode(agent.agentCountryCode, agent.agentPhone),
        name: agent.shopName || agent.agentName || "-",
        email: agent.agentEmail || "-",
        shopName: agent.shopName || "-",
        shopAddress: agent.shopAddress || "-",
        currency: agent.currency,
        cashDue: Number(agent.cashDueToPlatform || 0),
        cashDueLabel: formatAgentMoney(agent.cashDueToPlatform, agent),
        pendingRemittance: Number(agent.pendingCashRemittance || 0),
        pendingLabel: formatAgentMoney(agent.pendingCashRemittance, agent),
        platformOwes: Number(agent.platformOwesAgent || 0),
        platformOwesLabel: formatAgentMoney(agent.platformOwesAgent, agent),
        connectReady: Boolean(agent.connectAccountConnected),
        totalCashCollected: formatAgentMoney(agent.totalCashCollected, agent),
        totalCashCollectedRaw: Number(agent.totalCashCollected || 0),
        totalCashRemitted: formatAgentMoney(agent.totalCashRemitted, agent),
        totalCashRemittedRaw: Number(agent.totalCashRemitted || 0),
        totalPaidOut: formatAgentMoney(agent.totalAgentPayouts, agent),
        totalPaidOutRaw: Number(agent.totalAgentPayouts || 0),
        totalWithdrawn: formatAgentMoney(agent.totalWithdrawn, agent),
        lastCashRemittedAt: agent.lastCashRemittedAt
          ? formatDate(agent.lastCashRemittedAt, DATE_TIME_FORMAT)
          : "—",
        lastCashRemittedAtMs: agent.lastCashRemittedAt
          ? new Date(agent.lastCashRemittedAt).getTime() || 0
          : 0,
      })),
    [cashDueAgents, cashPage, cashPageSize]
  );

  const remittanceTableData = useMemo(
    () =>
      remittances.map((row, index) => ({
        id: row.id,
        rowKey: `remittance-${row.id ?? "unknown"}-${index}`,
        sl: (remittancePage - 1) * 20 + index + 1,
        shopId: row.shopId,
        agentUserId: row.agentUserId,
        name: row.agentName || "-",
        email: row.agentEmail || "-",
        currency: row.currency,
        amount: Number(row.amount || 0),
        amountLabel: formatAgentMoney(row.amount, row),
        description: row.description || "-",
        note: row.note || "",
        adminNote: row.adminNote || "",
        reviewedAt: row.reviewedAt || null,
        submittedAt: formatDate(row.createdAt, DATE_TIME_FORMAT),
        submittedAtMs: row.createdAt ? new Date(row.createdAt).getTime() || 0 : 0,
      })),
    [remittances, remittancePage]
  );

  const withdrawalTableData = useMemo(
    () =>
      withdrawals.map((row, index) => ({
        id: row.id,
        rowKey: `withdrawal-${row.id ?? "unknown"}-${index}`,
        sl: (withdrawalPage - 1) * 20 + index + 1,
        shopId: row.shopId,
        agentUserId: row.agentUserId,
        name: row.shopName || row.agentName || "-",
        email: row.agentEmail || "-",
        currency: row.currency,
        amount: Number(row.amount || 0),
        amountLabel: formatAgentMoney(row.amount, row),
        description: row.description || "-",
        connectReady: Boolean(row.isConnectAccountConnected),
        submittedAt: formatDate(row.createdAt, DATE_TIME_FORMAT),
        submittedAtMs: row.createdAt ? new Date(row.createdAt).getTime() || 0 : 0,
      })),
    [withdrawals, withdrawalPage]
  );

  // Cash-due search / sort / paging are server-side; rows arrive already shaped.
  const visibleCashDue = cashDueTableData;

  const visibleRemittances = useMemo(() => {
    const filtered = remittanceTableData.filter((row) =>
      matchesSearch(row, searchTerm)
    );
    return [...filtered].sort((a, b) =>
      compareSettlementRows(a, b, sortBy, sortDir)
    );
  }, [remittanceTableData, searchTerm, sortBy, sortDir]);

  const visibleWithdrawals = useMemo(() => {
    const filtered = withdrawalTableData.filter((row) =>
      matchesSearch(row, searchTerm)
    );
    return [...filtered].sort((a, b) =>
      compareSettlementRows(a, b, sortBy, sortDir)
    );
  }, [withdrawalTableData, searchTerm, sortBy, sortDir]);

  const handleSort = useCallback((key) => {
    setSortBy((prev) => {
      if (prev === key) {
        setSortDir((dir) => (dir === "asc" ? "desc" : "asc"));
        return prev;
      }
      setSortDir(key === "name" || key === "email" ? "asc" : "desc");
      return key;
    });
  }, []);

  /** Cash-due header clicks map to the server allowlist; unknown keys are ignored. */
  const handleCashDueSort = useCallback(
    (key) => {
      const apiKey = CASH_DUE_TABLE_SORT_TO_API[key];
      if (!apiKey) return;
      if (apiKey === cashSortBy) {
        setCashSortDir((dir) => (dir === "asc" ? "desc" : "asc"));
      } else {
        setCashSortBy(apiKey);
        setCashSortDir(apiKey === "cashDueToPlatform" ? "desc" : "asc");
      }
    },
    [cashSortBy]
  );

  const cashDueTableSortKey = useMemo(
    () =>
      Object.keys(CASH_DUE_TABLE_SORT_TO_API).find(
        (key) => CASH_DUE_TABLE_SORT_TO_API[key] === cashSortBy
      ) || null,
    [cashSortBy]
  );

  const switchTab = useCallback((nextTab) => {
    setTab(nextTab);
    setSearchTerm("");
    setDebouncedSearch("");
    if (nextTab === "cash-due") {
      setCashPage(1);
    } else {
      setSortBy("submittedAtMs");
      setSortDir("desc");
    }
  }, []);

  const clearCashDueFilters = useCallback(() => {
    setSearchTerm("");
    setDebouncedSearch("");
    setCashSortBy(CASH_DUE_DEFAULT_SORT_BY);
    setCashSortDir("desc");
    setCashPage(1);
  }, []);

  const fetchAllCashDueForExport = useCallback(async () => {
    // `false` → never serve the export from a cached page response.
    const res = await fetchCashDueForExport(
      { ...cashDueFilterParams, export: true },
      false
    ).unwrap();
    return {
      rows: res?.data?.agents || [],
      pagination: res?.data?.pagination || null,
    };
  }, [fetchCashDueForExport, cashDueFilterParams]);

  const cashDueCsvFilters = useMemo(
    () => ({ search: debouncedSearch, sort: cashSortBy !== CASH_DUE_DEFAULT_SORT_BY ? cashSortBy : "" }),
    [debouncedSearch, cashSortBy]
  );

  const cashDueCsv = useCsvExport({
    filenameBase: "agent-cash-settlement",
    columns: CASH_DUE_CSV_COLUMNS,
    fetchAll: fetchAllCashDueForExport,
    filenameFilters: cashDueCsvFilters,
  });

  const remittanceCsvFilters = useMemo(
    () => ({ search: searchTerm.trim(), page: remittancePage > 1 ? remittancePage : "" }),
    [searchTerm, remittancePage]
  );
  const remittanceCsv = useCsvExport({
    filenameBase: "pending-remittances",
    columns: REMITTANCE_CSV_COLUMNS,
    rows: visibleRemittances,
    filenameFilters: remittanceCsvFilters,
  });

  const withdrawalCsvFilters = useMemo(
    () => ({ search: searchTerm.trim(), page: withdrawalPage > 1 ? withdrawalPage : "" }),
    [searchTerm, withdrawalPage]
  );
  const withdrawalCsv = useCsvExport({
    filenameBase: "withdrawal-requests",
    columns: WITHDRAWAL_CSV_COLUMNS,
    rows: visibleWithdrawals,
    filenameFilters: withdrawalCsvFilters,
  });

  const openActionModal = useCallback((type, row) => {
    const cashDue = Number(row.cashDue || 0);
    const pending = Number(row.pendingRemittance || 0);
    const payable = Number(row.platformOwes || 0);
    // Record cash pre-fills only what the shop has not already submitted itself.
    const prefill =
      type === "cash-settlement"
        ? cashStillToRecord(cashDue, pending)
        : type === "payout"
          ? payable
          : 0;

    setActionModal({
      open: true,
      type,
      shopId: row.shopId || null,
      agentId: row.agentUserId || null,
      agentName: row.name,
      shopName: row.shopName && row.shopName !== "-" ? row.shopName : row.name,
      remittanceId: type.includes("remittance") ? row.id : null,
      withdrawalId: type.includes("withdrawal") ? row.id : null,
      currency: row.currency,
      cashDue,
      pending,
      payable,
      rowAmount: Number(row.amount || 0),
      agentNote: row.note || "",
      amount: prefill > 0 ? String(prefill.toFixed(2)) : "",
      note: "",
      connectReady: row.connectReady !== false,
      confirmedReal: false,
    });
  }, []);

  const closeActionModal = useCallback(() => {
    setActionModal(emptyActionModal);
  }, []);

  const handleSubmitAction = useCallback(async () => {
    if (actingRef.current || isActing) return;

    const isCash = actionModal.type === "cash-settlement";
    const isPayout = actionModal.type === "payout";
    const sendsRealMoney = isPayout || actionModal.type === "approve-withdrawal";

    // Everything still due is already submitted by the shop: send the admin to
    // Pending remittances instead of recording the same cash a second time.
    if (
      isCash &&
      cashStillToRecord(actionModal.cashDue, actionModal.pending) <= 0 &&
      actionModal.pending > 0
    ) {
      closeActionModal();
      switchTab("remittances");
      return;
    }

    const parsedAmount = parseSettlementAmount(actionModal.amount);
    if ((isCash || isPayout) && parsedAmount == null) {
      showError("Enter a valid amount");
      return;
    }
    if (sendsRealMoney && (!actionModal.connectReady || !actionModal.confirmedReal)) {
      showError(
        actionModal.connectReady
          ? "Tick the confirmation first — this sends real money now."
          : NO_STRIPE_REASON
      );
      return;
    }
    if (
      (actionModal.type === "reject-remittance" || actionModal.type === "reject-withdrawal") &&
      !actionModal.note?.trim()
    ) {
      showError("A reason is required to reject");
      return;
    }

    actingRef.current = true;
    try {
      let res;

      if (actionModal.type === "confirm-remittance") {
        res = await confirmRemittance({
          remittanceId: actionModal.remittanceId,
          body: { note: actionModal.note?.trim() || undefined },
        }).unwrap();
      } else if (actionModal.type === "reject-remittance") {
        res = await rejectRemittance({
          remittanceId: actionModal.remittanceId,
          body: { note: actionModal.note.trim() },
        }).unwrap();
      } else if (actionModal.type === "approve-withdrawal") {
        if (!actionModal.withdrawalId) {
          showError("Missing withdrawal id");
          return;
        }
        res = await approveWithdrawal({
          withdrawalId: actionModal.withdrawalId,
          body: { note: actionModal.note?.trim() || undefined },
        }).unwrap();
      } else if (actionModal.type === "reject-withdrawal") {
        if (!actionModal.withdrawalId) {
          showError("Missing withdrawal id");
          return;
        }
        res = await rejectWithdrawal({
          withdrawalId: actionModal.withdrawalId,
          body: { note: actionModal.note.trim() },
        }).unwrap();
      } else if (isCash) {
        if (!actionModal.shopId) {
          showError("This row has no shop id");
          return;
        }
        res = await recordCashSettlement({
          shopId: actionModal.shopId,
          body: {
            amount: parsedAmount,
            note: actionModal.note?.trim() || undefined,
          },
        }).unwrap();
      } else if (isPayout) {
        if (!actionModal.shopId) {
          showError("This row has no shop id");
          return;
        }
        res = await recordPayout({
          shopId: actionModal.shopId,
          body: {
            amount: parsedAmount,
            note: actionModal.note?.trim() || undefined,
          },
        }).unwrap();
      }

      if (isSuccess(res)) {
        success(res?.message || "Action completed");
        closeActionModal();
      } else {
        showError(res?.message || "Action failed");
      }
    } catch (err) {
      showError(settlementErrorMessage(err, "Action failed"));
    } finally {
      actingRef.current = false;
    }
  }, [
    actionModal,
    approveWithdrawal,
    closeActionModal,
    confirmRemittance,
    isActing,
    recordCashSettlement,
    recordPayout,
    rejectRemittance,
    rejectWithdrawal,
    showError,
    success,
    switchTab,
  ]);

  const handleSyncWallets = useCallback(async () => {
    if (actingRef.current || syncingWallets) return;
    actingRef.current = true;
    try {
      const res = await syncAgentWallets({ limit: 500 }).unwrap();
      if (isSuccess(res)) {
        const stats = res?.data || {};
        success(
          `Sync done: ${stats.credited || 0} credited, ${stats.cashRecorded || 0} cash recorded (${stats.processed || 0} processed)`
        );
        refetchCashDue();
      } else {
        showError(res?.message || "Wallet sync failed");
      }
    } catch (err) {
      showError(err?.data?.message || "Wallet sync failed");
    } finally {
      actingRef.current = false;
    }
  }, [refetchCashDue, showError, success, syncAgentWallets, syncingWallets]);

  const cashDueColumns = useMemo(
    () => [
      {
        key: "name",
        header: "Agent",
        sortable: true,
        render: (row) => (
          <DirectoryIdentity
            name={row.shopName && row.shopName !== "-" ? row.shopName : row.name}
            email={row.email}
            id={row.shopId}
            meta={[
              row.shopName &&
              row.shopName !== "-" &&
              row.name &&
              row.name !== row.shopName
                ? row.name
                : null,
              row.agentUserId ? `Owner #${row.agentUserId}` : null,
              row.phone || null,
              row.shopAddress,
            ]
              .filter(Boolean)
              .join(" · ")}
          />
        ),
      },
      {
        key: "cashDueLabel",
        header: "Cash due",
        align: "right",
        sortable: true,
        render: (row) => <DirectoryMoney>{row.cashDueLabel}</DirectoryMoney>,
      },
      // Server sort allowlist is cashDueToPlatform | shopName | agentName; the
      // remaining money columns are display-only so a header click never lies.
      {
        key: "totalCashCollected",
        header: "Cash collected",
        align: "right",
        render: (row) => <DirectoryMoney>{row.totalCashCollected}</DirectoryMoney>,
      },
      {
        key: "totalCashRemitted",
        header: "Cash already sent",
        align: "right",
        render: (row) => <DirectoryMoney>{row.totalCashRemitted}</DirectoryMoney>,
      },
      {
        key: "platformOwesLabel",
        header: "Still payable",
        align: "right",
        render: (row) => <DirectoryMoney>{row.platformOwesLabel}</DirectoryMoney>,
      },
      {
        key: "totalPaidOut",
        header: "Already released",
        align: "right",
        render: (row) => <DirectoryMoney>{row.totalPaidOut}</DirectoryMoney>,
      },
      {
        key: "lastCashRemittedAt",
        header: "Last cash sent",
        render: (row) => row.lastCashRemittedAt,
      },
      {
        key: "actions",
        header: "Actions",
        render: (row) => (
          <DirectoryActions>
            <DirectoryActionView
              disabled={!shopSettlementPath(row.shopId)}
              onClick={() => {
                const path = shopSettlementPath(row.shopId);
                if (path) navigate(path);
              }}
            />
            {canCreate ? (
              <Button
                size="sm"
                disabled={!row.shopId || row.cashDue <= 0 || isActing}
                onClick={() => openActionModal("cash-settlement", row)}
              >
                Record
              </Button>
            ) : null}
            {canCreate ? (
              <DisabledReason reason={row.connectReady ? null : NO_STRIPE_REASON}>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!row.shopId || row.platformOwes <= 0 || isActing || !row.connectReady}
                  aria-label={row.connectReady ? undefined : `Pay to Connect — ${NO_STRIPE_REASON}`}
                  onClick={() => openActionModal("payout", row)}
                >
                  Pay to Connect
                </Button>
              </DisabledReason>
            ) : null}
          </DirectoryActions>
        ),
      },
    ],
    [canCreate, isActing, navigate, openActionModal]
  );

  const remittanceColumns = useMemo(
    () => [
      {
        key: "name",
        header: "Agent",
        sortable: true,
        sortKey: "name",
        render: (row) => (
          <DirectoryIdentity
            name={row.name}
            email={row.email}
            id={row.shopId}
            meta={row.agentUserId ? `Owner #${row.agentUserId}` : null}
          />
        ),
      },
      {
        key: "amountLabel",
        header: "Amount",
        sortable: true,
        sortKey: "amount",
        render: (row) => <DirectoryMoney>{row.amountLabel}</DirectoryMoney>,
      },
      {
        key: "notes",
        header: "Notes",
        render: (row) => (
          <RemittanceNotes
            row={{ ...row, description: row.description === "-" ? "" : row.description }}
            formatReviewed={(value) => formatDate(value, DATE_TIME_FORMAT)}
          />
        ),
      },
      {
        key: "submittedAt",
        header: "Submitted",
        sortable: true,
        sortKey: "submittedAtMs",
        render: (row) => row.submittedAt,
      },
      {
        key: "actions",
        header: "Actions",
        render: (row) => (
          <DirectoryActions>
            <DirectoryActionView onClick={() => setViewRow({ kind: "remit", ...row })} />
            {canUpdate ? (
              <>
                <Button
                  size="sm"
                  disabled={isActing}
                  onClick={() => openActionModal("confirm-remittance", row)}
                >
                  Confirm
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  disabled={isActing}
                  onClick={() => openActionModal("reject-remittance", row)}
                >
                  Reject
                </Button>
              </>
            ) : null}
          </DirectoryActions>
        ),
      },
    ],
    [canUpdate, isActing, openActionModal]
  );

  const withdrawalColumns = useMemo(
    () => [
      {
        key: "name",
        header: "Shop / agent",
        sortable: true,
        sortKey: "name",
        render: (row) => (
          <DirectoryIdentity
            name={row.name}
            email={row.email}
            id={row.shopId}
            meta={[
              row.agentUserId ? `Owner #${row.agentUserId}` : null,
              row.connectReady ? "Stripe ready" : "Connect onboarding needed",
            ]
              .filter(Boolean)
              .join(" · ")}
          />
        ),
      },
      {
        key: "amountLabel",
        header: "Amount",
        sortable: true,
        sortKey: "amount",
        render: (row) => <DirectoryMoney>{row.amountLabel}</DirectoryMoney>,
      },
      {
        key: "submittedAt",
        header: "Requested",
        sortable: true,
        sortKey: "submittedAtMs",
        render: (row) => row.submittedAt,
      },
      {
        key: "actions",
        header: "Actions",
        render: (row) => (
          <DirectoryActions>
            <DirectoryActionView
              onClick={() => setViewRow({ kind: "withdrawal", ...row })}
            />
            {row.shopId ? (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  const path = shopSettlementPath(row.shopId);
                  if (path) navigate(path);
                }}
              >
                Details
              </Button>
            ) : null}
            {canUpdate ? (
              <>
                <Button
                  size="sm"
                  disabled={isActing || !row.connectReady}
                  title={
                    row.connectReady
                      ? "Approve and transfer to Stripe Connect"
                      : "Complete Stripe Connect onboarding on the shop settlement page first"
                  }
                  onClick={() => openActionModal("approve-withdrawal", row)}
                >
                  Approve
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  disabled={isActing}
                  onClick={() => openActionModal("reject-withdrawal", row)}
                >
                  Reject
                </Button>
              </>
            ) : null}
          </DirectoryActions>
        ),
      },
    ],
    [canUpdate, isActing, navigate, openActionModal]
  );

  const modalTitle = useMemo(() => {
    switch (actionModal.type) {
      case "cash-settlement":
        return "Record Cash Settlement";
      case "payout":
        return "Pay agent via Stripe Connect";
      case "confirm-remittance":
        return "Confirm Cash Remittance";
      case "reject-remittance":
        return "Reject Cash Remittance";
      case "approve-withdrawal":
        return "Approve Withdrawal";
      case "reject-withdrawal":
        return "Reject Withdrawal";
      default:
        return "Action";
    }
  }, [actionModal.type]);

  const modalMoney = (amount) => formatAgentMoney(amount, actionModal);
  const isCashModal = actionModal.type === "cash-settlement";
  const isPayoutModal = actionModal.type === "payout";
  const isRemittanceModal =
    actionModal.type === "confirm-remittance" || actionModal.type === "reject-remittance";
  const isWithdrawalModal =
    actionModal.type === "approve-withdrawal" || actionModal.type === "reject-withdrawal";
  const modalSendsRealMoney = isPayoutModal || actionModal.type === "approve-withdrawal";
  const modalNeedsReason =
    actionModal.type === "reject-remittance" || actionModal.type === "reject-withdrawal";
  const modalCashToRecord = cashStillToRecord(actionModal.cashDue, actionModal.pending);
  const cashAlreadySubmitted =
    isCashModal && modalCashToRecord <= 0 && actionModal.pending > 0;
  const showAmountField = (isCashModal && !cashAlreadySubmitted) || isPayoutModal;
  const modalAmount = parseSettlementAmount(actionModal.amount);
  const modalMaxAmount = isCashModal ? modalCashToRecord : actionModal.payable;
  const modalAmountTooHigh =
    showAmountField && modalAmount != null && modalAmount > modalMaxAmount + 0.005;
  const modalAmountLabel = modalAmount != null ? modalMoney(modalAmount) : "";

  const modalPrimaryLabel = isActing
    ? modalSendsRealMoney
      ? "Sending…"
      : "Saving…"
    : isCashModal
      ? cashAlreadySubmitted
        ? "Open Pending remittances"
        : modalAmountLabel
          ? `Record ${modalAmountLabel} cash received`
          : "Record cash received"
      : isPayoutModal
        ? modalAmountLabel
          ? `Send ${modalAmountLabel} to Stripe Connect`
          : "Send to Stripe Connect"
        : actionModal.type === "confirm-remittance"
          ? `Confirm ${modalMoney(actionModal.rowAmount)} remittance`
          : actionModal.type === "reject-remittance"
            ? "Reject remittance"
            : actionModal.type === "approve-withdrawal"
              ? `Approve & send ${modalMoney(actionModal.rowAmount)} to Stripe Connect`
              : actionModal.type === "reject-withdrawal"
                ? "Reject withdrawal"
                : "Save";

  const modalPrimaryDisabled =
    isActing ||
    (showAmountField && (modalAmount == null || modalAmountTooHigh)) ||
    (modalSendsRealMoney && (!actionModal.connectReady || !actionModal.confirmedReal)) ||
    (modalNeedsReason && !actionModal.note?.trim());

  const modalDescription = isCashModal
    ? "Cash the shop handed over to you. Recording it lowers the cash still due."
    : isPayoutModal
      ? "Sends card earnings to the shop's Stripe Connect account immediately."
      : actionModal.type === "confirm-remittance"
        ? "The shop says it handed over this cash. Confirm only once you have received it."
        : actionModal.type === "reject-remittance"
          ? "The amount goes back into the shop's cash still due."
          : actionModal.type === "approve-withdrawal"
            ? "Transfers this amount to the shop's Stripe Connect account immediately."
            : actionModal.type === "reject-withdrawal"
              ? "Releases the reserved amount back to the shop's wallet."
              : undefined;

  const modalFigures = isCashModal
    ? [
        { label: "Shop", value: actionModal.shopName || "—" },
        {
          label: "Cash still due",
          value: modalMoney(actionModal.cashDue),
          tone: "warning",
          hint:
            actionModal.pending > 0
              ? `${modalMoney(actionModal.pending)} of this is already submitted by the shop and waiting in Pending remittances`
              : null,
        },
        actionModal.pending > 0 && !cashAlreadySubmitted
          ? { label: "You can record now", value: modalMoney(modalCashToRecord) }
          : null,
        cashAlreadySubmitted
          ? null
          : {
              label: "After this: cash still due",
              value:
                modalAmount != null
                  ? modalMoney(figureAfter(actionModal.cashDue, modalAmount))
                  : "—",
              strong: true,
            },
      ]
    : isPayoutModal
      ? [
          { label: "Shop", value: actionModal.shopName || "—" },
          {
            label: "Still payable",
            value: modalMoney(actionModal.payable),
            tone: "success",
            hint: "Card earnings not yet sent to Stripe Connect",
          },
          {
            label: "After this: still payable",
            value:
              modalAmount != null
                ? modalMoney(figureAfter(actionModal.payable, modalAmount))
                : "—",
            strong: true,
          },
        ]
      : isRemittanceModal
        ? [
            {
              label: "Shop / agent",
              value: actionModal.agentName || "—",
              hint: actionModal.shopId ? `Shop #${actionModal.shopId}` : null,
            },
            { label: "Remittance amount", value: modalMoney(actionModal.rowAmount), strong: true },
            actionModal.agentNote
              ? { label: "Agent note", value: actionModal.agentNote }
              : null,
          ]
        : isWithdrawalModal
          ? [
              {
                label: "Shop / agent",
                value: actionModal.agentName || "—",
                hint: actionModal.shopId ? `Shop #${actionModal.shopId}` : null,
              },
              { label: "Withdrawal amount", value: modalMoney(actionModal.rowAmount), strong: true },
              {
                label: "Stripe Connect",
                value: actionModal.connectReady ? "Connected" : "Not connected",
              },
            ]
          : [];

  const remittanceTotalPages = Math.max(
    1,
    Math.ceil((remittancePagination.total || 0) / 20)
  );
  const withdrawalTotalPages = Math.max(
    1,
    Math.ceil((withdrawalPagination.total || 0) / 20)
  );

  // Cash-due totals are summed from the rows on screen; the endpoint has no
  // aggregate block, so label them honestly instead of implying a grand total.
  const summaryHint = summary.fromServer
    ? cashDueTotalRows
      ? `All ${cashDueTotalRows} matching shops`
      : undefined
    : cashDueTotalRows > cashDueAgents.length
      ? `Page ${cashPage} · ${cashDueAgents.length} of ${cashDueTotalRows} shops`
      : undefined;

  const tabError =
    tab === "cash-due"
      ? cashDueError
      : tab === "remittances"
        ? remittanceError
        : withdrawalError;
  const tabLoading =
    tab === "cash-due"
      ? cashDueLoading
      : tab === "remittances"
        ? remittanceLoading
        : withdrawalLoading;

  return (
    <div>
      <DirectoryMetrics
        items={[
          {
            label: "Still to collect",
            value: formatMoney(summary.totalCashDue, summary.currencySymbol),
            tone: "warning",
            hint: summaryHint,
          },
          {
            label: "Already collected from agents",
            value: formatMoney(summary.totalRemitted, summary.currencySymbol),
            tone: "navy",
            hint: summaryHint,
          },
          {
            label: "Still payable",
            value: formatMoney(summary.totalPayable, summary.currencySymbol),
            tone: "success",
            hint: summaryHint,
          },
          {
            label: "Already sent to Stripe Connect",
            value: formatMoney(summary.totalReleased, summary.currencySymbol),
            tone: "success",
            hint: summaryHint,
          },
        ]}
      />

      <div style={FORMULA_CARD} title="Cash settlement formula">
        <p style={{ margin: "0 0 8px", fontWeight: 700, fontSize: 13, textTransform: "uppercase", letterSpacing: "0.03em", color: "#5c6673" }}>
          How the two rails work
        </p>
        <p style={{ margin: "0 0 8px", fontSize: 14, color: "#333", fontWeight: 600 }}>
          Still to collect = cash collected − refunds − commission credited − cash already sent
        </p>
        <p style={{ margin: 0, fontSize: 12, color: "#8a94a6", lineHeight: 1.5 }}>
          After you tap Record, <strong>Still to collect</strong> can become zero. That is expected —
          the money moved into <strong>Already collected from agents</strong>. Open the agent for
          the full split (tips, refunds, clawbacks, payouts). Pending remittances from the agent
          app sit in the other tab ({formatMoney(summary.totalPending, summary.currencySymbol)}).
          Extra tips after delivery increase payable, not cash due.
        </p>
      </div>

      <div style={{ ...TAB_ROW, justifyContent: "space-between" }}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Button
            size="sm"
            variant={tab === "cash-due" ? "primary" : "secondary"}
            onClick={() => switchTab("cash-due")}
          >
            Agent settlements
          </Button>
          <Button
            size="sm"
            variant={tab === "remittances" ? "primary" : "secondary"}
            onClick={() => switchTab("remittances")}
          >
            Pending remittances
            {remittancePagination.total
              ? ` (${remittancePagination.total})`
              : ""}
          </Button>
          <Button
            size="sm"
            variant={tab === "withdrawals" ? "primary" : "secondary"}
            onClick={() => switchTab("withdrawals")}
          >
            Withdrawal requests
            {withdrawalPagination.total
              ? ` (${withdrawalPagination.total})`
              : ""}
          </Button>
        </div>
        {canCreate && tab === "cash-due" ? (
          <Button
            variant="secondary"
            size="sm"
            disabled={syncingWallets}
            onClick={handleSyncWallets}
          >
            {syncingWallets ? "Syncing…" : "Sync from paid bookings"}
          </Button>
        ) : null}
      </div>

      <p className="jd-lead" style={{ margin: "0 0 16px" }}>
        {tab === "cash-due"
          ? "Live due can be zero after you record cash — remitted and released columns keep the lifetime trail. Open a shop for statement, payouts, and Connect."
          : tab === "remittances"
            ? "Agent-submitted cash remittances awaiting your confirmation."
            : "Agent withdrawal requests. Approve transfers money to their Stripe Connect payout account; reject releases the reserved balance."}
      </p>

      {tabError ? (
        <div style={{ textAlign: "center", padding: 28 }}>
          <p className="jd-lead" style={{ margin: "0 0 12px" }}>
            {tab === "cash-due"
              ? "Could not load agent settlements."
              : tab === "remittances"
                ? "Could not load pending remittances."
                : "Could not load withdrawal requests."}
          </p>
          <Button
            variant="secondary"
            onClick={() =>
              tab === "cash-due"
                ? refetchCashDue()
                : tab === "remittances"
                  ? refetchRemittances()
                  : refetchWithdrawals()
            }
          >
            Retry
          </Button>
        </div>
      ) : tabLoading ? (
        <Delay />
      ) : tab === "cash-due" ? (
        <DirectoryTableWrap
          toolbar={
            <DirectoryToolbar>
              <DirectorySearch
                id="cash-due-search"
                value={searchTerm}
                onChange={setSearchTerm}
                placeholder="Search shop, owner, email, phone, address or ID…"
              />
              <DirectoryToolSelect>
                <Select
                  aria-label="Sort cash-due list by"
                  value={cashSortBy}
                  onChange={(value) => setCashSortBy(value || CASH_DUE_DEFAULT_SORT_BY)}
                  options={CASH_DUE_SORT_OPTIONS}
                />
              </DirectoryToolSelect>
              <DirectoryToolSelect>
                <Select
                  aria-label="Sort direction"
                  value={cashSortDir}
                  onChange={(value) => setCashSortDir(value === "asc" ? "asc" : "desc")}
                  options={SORT_DIR_OPTIONS}
                />
              </DirectoryToolSelect>
              <DirectoryToolbarEnd>
                {searchTerm || cashSortBy !== CASH_DUE_DEFAULT_SORT_BY || cashSortDir !== "desc" ? (
                  <DirectoryClearButton onClick={clearCashDueFilters} />
                ) : null}
                {cashDueFetching ? (
                  <span className="jd-field__hint">Refreshing…</span>
                ) : null}
                <DirectoryExportButton
                  onClick={cashDueCsv.run}
                  loading={cashDueCsv.isExporting}
                  count={cashDueTotalRows}
                />
              </DirectoryToolbarEnd>
            </DirectoryToolbar>
          }
          footer={
            <ListPagination
              page={cashPage}
              pageSize={cashPageSize}
              totalRows={cashDueTotalRows}
              onPageChange={setCashPage}
              onPageSizeChange={setCashPageSize}
              noun="shops"
            />
          }
        >
          <Table
            columns={cashDueColumns}
            rows={visibleCashDue}
            rowKey={(row) => row.rowKey}
            empty={
              debouncedSearch
                ? "No shops match this search"
                : "No agents with settlement activity yet"
            }
            sortBy={cashDueTableSortKey}
            sortDir={cashSortDir}
            onSort={handleCashDueSort}
          />
        </DirectoryTableWrap>
      ) : tab === "remittances" ? (
        <DirectoryTableWrap
          toolbar={
            <DirectoryToolbar>
              <DirectorySearch
                id="remittance-search"
                value={searchTerm}
                onChange={setSearchTerm}
                placeholder="Search name, email…"
              />
              <DirectoryToolbarEnd>
                <DirectoryExportButton
                  onClick={remittanceCsv.run}
                  loading={remittanceCsv.isExporting}
                  count={visibleRemittances.length}
                  title="Download CSV of the rows currently loaded on this page"
                />
              </DirectoryToolbarEnd>
            </DirectoryToolbar>
          }
          footer={
            <div style={PAGE_ROW}>
              <p className="jd-lead" style={{ margin: 0 }}>
                Page {remittancePage} of {remittanceTotalPages} (
                {remittancePagination.total || 0} total)
              </p>
              <Button
                variant="secondary"
                size="sm"
                disabled={remittancePage <= 1}
                onClick={() => setRemittancePage((p) => Math.max(1, p - 1))}
              >
                Previous
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={remittancePage >= remittanceTotalPages}
                onClick={() => setRemittancePage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          }
        >
          <Table
            columns={remittanceColumns}
            rows={visibleRemittances}
            rowKey={(row) => row.rowKey}
            empty="No pending remittances"
            sortBy={sortBy}
            sortDir={sortDir}
            onSort={handleSort}
          />
        </DirectoryTableWrap>
      ) : (
        <DirectoryTableWrap
          toolbar={
            <DirectoryToolbar>
              <DirectorySearch
                id="withdrawal-search"
                value={searchTerm}
                onChange={setSearchTerm}
                placeholder="Search shop, agent, email…"
              />
              <DirectoryToolbarEnd>
                <DirectoryExportButton
                  onClick={withdrawalCsv.run}
                  loading={withdrawalCsv.isExporting}
                  count={visibleWithdrawals.length}
                  title="Download CSV of the rows currently loaded on this page"
                />
              </DirectoryToolbarEnd>
            </DirectoryToolbar>
          }
          footer={
            <div style={PAGE_ROW}>
              <p className="jd-lead" style={{ margin: 0 }}>
                Page {withdrawalPage} of {withdrawalTotalPages} (
                {withdrawalPagination.total || 0} total)
              </p>
              <Button
                variant="secondary"
                size="sm"
                disabled={withdrawalPage <= 1}
                onClick={() => setWithdrawalPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={withdrawalPage >= withdrawalTotalPages}
                onClick={() => setWithdrawalPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          }
        >
          <Table
            columns={withdrawalColumns}
            rows={visibleWithdrawals}
            rowKey={(row) => row.rowKey}
            empty="No pending withdrawal requests"
            sortBy={sortBy}
            sortDir={sortDir}
            onSort={handleSort}
          />
        </DirectoryTableWrap>
      )}

      <Modal
        open={actionModal.open}
        title={modalTitle}
        description={modalDescription}
        onClose={closeActionModal}
        onPrimary={handleSubmitAction}
        primaryLabel={modalPrimaryLabel}
        secondaryLabel="Cancel"
        secondaryDisabled={isActing}
        closeOnBackdrop={!isActing}
        danger={modalNeedsReason}
        primaryDisabled={modalPrimaryDisabled}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <SettlementFigures rows={modalFigures} />
          {cashAlreadySubmitted ? (
            <AlreadySubmittedNotice>
              {modalMoney(actionModal.pending)} is already submitted by the shop — confirm it in
              Pending remittances.
            </AlreadySubmittedNotice>
          ) : null}
          {showAmountField ? (
            <Field
              label="Amount"
              htmlFor="settlement-amount"
              error={
                modalAmountTooHigh
                  ? `More than the ${modalMoney(modalMaxAmount)} ${
                      isCashModal ? "you can record now" : "still payable"
                    }`
                  : undefined
              }
            >
              <Input
                id="settlement-amount"
                type="number"
                min={0}
                step="0.01"
                value={actionModal.amount}
                disabled={isActing}
                onChange={(e) =>
                  setActionModal((prev) => ({ ...prev, amount: e.target.value }))
                }
              />
            </Field>
          ) : null}
          {modalSendsRealMoney && !actionModal.connectReady ? (
            <AlreadySubmittedNotice>{NO_STRIPE_REASON}.</AlreadySubmittedNotice>
          ) : null}
          {cashAlreadySubmitted ? null : (
            <Field
              label={modalNeedsReason ? "Rejection reason (required)" : "Note (optional)"}
              htmlFor="settlement-note"
            >
              <Textarea
                id="settlement-note"
                rows={3}
                value={actionModal.note}
                disabled={isActing}
                onChange={(e) =>
                  setActionModal((prev) => ({ ...prev, note: e.target.value }))
                }
                placeholder={
                  modalNeedsReason
                    ? "Reason for rejection"
                    : actionModal.type === "approve-withdrawal"
                      ? "Optional approval note"
                      : "Optional note"
                }
              />
            </Field>
          )}
          {modalSendsRealMoney && actionModal.connectReady ? (
            <PayoutDestination shopId={actionModal.shopId} />
          ) : null}
          {modalSendsRealMoney && actionModal.connectReady ? (
            <RealMoneyCheck
              id="settlement-real-money"
              checked={actionModal.confirmedReal}
              disabled={isActing}
              onChange={(checked) =>
                setActionModal((prev) => ({ ...prev, confirmedReal: checked }))
              }
            />
          ) : null}
        </div>
      </Modal>

      <DirectoryViewModal
        open={Boolean(viewRow)}
        title={viewRow?.name || "Settlement"}
        onClose={() => setViewRow(null)}
        fields={[
          { label: "Shop", value: viewRow?.shopId ? `#${viewRow.shopId}` : "—" },
          { label: "Owner", value: viewRow?.agentUserId ? `#${viewRow.agentUserId}` : "—" },
          { label: "Agent", value: viewRow?.name },
          { label: "Email", value: viewRow?.email },
          { label: "Amount", value: viewRow?.amountLabel },
          ...(viewRow?.kind === "remit"
            ? [
                { label: "Agent note", value: viewRow?.note || "—" },
                { label: "Admin note", value: viewRow?.adminNote || "—" },
                { label: "Description", value: viewRow?.description },
                viewRow?.reviewedAt
                  ? {
                      label: "Reviewed",
                      value: formatDate(viewRow.reviewedAt, DATE_TIME_FORMAT),
                    }
                  : null,
              ]
            : [{ label: "Note", value: viewRow?.description }]),
          {
            label: viewRow?.kind === "withdrawal" ? "Requested" : "Submitted",
            value: viewRow?.submittedAt,
          },
          viewRow?.kind === "withdrawal"
            ? {
                label: "Stripe Connect",
                value: viewRow?.connectReady ? "Ready" : "Onboarding needed",
              }
            : null,
        ].filter(Boolean)}
      />
    </div>
  );
}
