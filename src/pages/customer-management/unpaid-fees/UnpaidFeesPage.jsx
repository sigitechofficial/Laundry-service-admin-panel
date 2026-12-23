import { useCallback, useEffect, useMemo, useState } from "react";
import { Button, Modal, PageHeader, Select, Table } from "../../../design-system";
import useToaster from "../../../components/ui/Toaster";
import { getApiErrorMessage } from "../../../store/services/apiErrors";
import {
  useBackfillOutstandingFeesMutation,
  useGetOutstandingFeesQuery,
  useLazyGetOutstandingFeesQuery,
} from "../../../store/services/api";
import { useCsvExport } from "../../../hooks/useCsvExport";
import { csvFormat } from "../../../utilities/csvExport";
import { DATE_FORMAT, formatDate } from "../../../utilities/formatters";
import {
  DirectoryClearButton,
  DirectoryError,
  DirectoryExportButton,
  DirectoryMetrics,
  DirectorySearch,
  DirectoryTableWrap,
  DirectoryToolSelect,
  DirectoryToolbar,
  DirectoryToolbarEnd,
} from "../../directory-table/directoryTable";
import ListPagination from "../../order-management/ListPagination";
import {
  CollectedWhere,
  FeeHistoryModal,
  FeeShares,
  FeeStatusBadges,
  SmallLink,
  WaiveFeeModal,
} from "./unpaidFeesShared";
import {
  FEE_STATUS_OPTIONS,
  FEE_TYPE_OPTIONS,
  customerContact,
  customerPath,
  feeReasonText,
  feeStatusMeta,
  feeTypeLabel,
  orderLabel,
  orderPath,
  shopSettlementPath,
  useFeeMoney,
} from "./unpaidFees";
import { useAccess } from "../../../utilities/useAccess";

const SEARCH_DEBOUNCE_MS = 400;
const DEFAULT_PAGE_SIZE = 25;

const CSV_COLUMNS = [
  { header: "Fee ID", key: "id" },
  { header: "Recorded at", value: (f) => csvFormat.dateTime(f?.createdAt) },
  { header: "Customer", value: (f) => f?.customer?.name || "" },
  { header: "Customer ID", value: (f) => f?.customer?.id ?? "" },
  { header: "Customer email", value: (f) => f?.customer?.email || "" },
  { header: "Customer phone", value: (f) => (f?.customer?.phone ? customerContact(f.customer) : "") },
  { header: "Fee type", value: (f) => feeTypeLabel(f) },
  { header: "Reason", value: (f) => f?.reason || "" },
  { header: "Amount", value: (f) => csvFormat.money(f?.amount) },
  { header: "Currency", value: (f) => f?.currency || "" },
  { header: "From order", value: (f) => f?.sourceOrderTrackId || f?.sourceBookingId || "" },
  { header: "Shop owed", value: (f) => f?.sourceShopName || "" },
  { header: "Status", value: (f) => feeStatusMeta(f?.status).label },
  { header: "Charged at the time", value: (f) => (f?.chargedAtTheTime ? "Yes" : "No") },
  { header: "Shop share", value: (f) => csvFormat.money(f?.shopShareAmount) },
  { header: "Platform share", value: (f) => csvFormat.money(f?.platformShareAmount) },
  { header: "Collected via", value: (f) => f?.collectedVia || "" },
  { header: "Collected on order", value: (f) => f?.collectedOrderTrackId || f?.collectedBookingId || "" },
  { header: "Collected by shop", value: (f) => f?.collectedShopName || "" },
  { header: "Collected at", value: (f) => csvFormat.dateTime(f?.collectedAt) },
  { header: "Waived at", value: (f) => csvFormat.dateTime(f?.waivedAt) },
  { header: "Waive reason", value: (f) => f?.waiveReason || "" },
  { header: "Money flow", value: (f) => f?.moneyFlow || "" },
];

function sumByStatus(totals, status, money) {
  const list = (Array.isArray(totals) ? totals : []).filter((t) => t?.status === status);
  if (!list.length) return { value: money(0, ""), count: 0 };
  return {
    value: list.map((t) => money(t.amount, t.currency)).join(" · "),
    count: list.reduce((n, t) => n + (Number(t.count) || 0), 0),
  };
}

const SUBTLE = { fontSize: 12.5, color: "var(--ink-2)", lineHeight: 1.4 };
const CLAMP_2 = { display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" };

const countHint = (n) => `${n} ${n === 1 ? "fee" : "fees"}`;

export default function UnpaidFeesPage() {
  const { canCreate } = useAccess("customerManagement", { allZones: true });
  const money = useFeeMoney();
  const { success, error: showError } = useToaster();
  const [status, setStatus] = useState("");
  const [feeType, setFeeType] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [historyFee, setHistoryFee] = useState(null);
  const [waiveFee, setWaiveFee] = useState(null);
  const [backfillOpen, setBackfillOpen] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => setSearch(searchInput.trim()), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    setPage(1);
  }, [status, feeType, search, pageSize]);

  const filterParams = useMemo(() => ({ status, feeType, search }), [status, feeType, search]);
  const { data, isFetching, isError, refetch } = useGetOutstandingFeesQuery({
    ...filterParams,
    page,
    limit: pageSize,
  });
  const [fetchForExport] = useLazyGetOutstandingFeesQuery();
  const [backfill, { isLoading: backfilling }] = useBackfillOutstandingFeesMutation();

  const payload = data?.data || {};
  const rows = Array.isArray(payload.rows) ? payload.rows : [];
  const totalRows = Number(payload.pagination?.total ?? rows.length) || 0;
  const notInstalled = Boolean(payload.notInstalled);
  const hasFilters = Boolean(status || feeType || searchInput.trim());

  const open = sumByStatus(payload.totals, "open", money);
  const collected = sumByStatus(payload.totals, "collected", money);
  const waived = sumByStatus(payload.totals, "waived", money);

  const fetchAll = useCallback(async () => {
    const res = await fetchForExport({ ...filterParams, export: true, page: 1, limit: 5000 }, false).unwrap();
    return { rows: res?.data?.rows || [], pagination: res?.data?.pagination || null };
  }, [fetchForExport, filterParams]);

  const csvFilters = useMemo(() => ({ status, type: feeType, search }), [status, feeType, search]);
  const csv = useCsvExport({
    filenameBase: "unpaid-fees",
    columns: CSV_COLUMNS,
    fetchAll,
    filenameFilters: csvFilters,
  });

  const runBackfill = async () => {
    try {
      const res = await backfill().unwrap();
      const c = res?.data || {};
      const total = (Number(c.cancellation) || 0) + (Number(c.no_show) || 0) + (Number(c.reschedule) || 0);
      success(
        total
          ? `Recorded ${total} older unpaid ${total === 1 ? "fee" : "fees"} (cancellation ${c.cancellation || 0}, no-show ${c.no_show || 0}, reschedule ${c.reschedule || 0})`
          : "No older unpaid fees to record"
      );
      setBackfillOpen(false);
    } catch (err) {
      showError(getApiErrorMessage(err, "Could not record older unpaid fees"));
    }
  };

  const columns = [
    {
      key: "date",
      header: "Date",
      render: (f) => (
        <div style={{ display: "grid", gap: 2, whiteSpace: "nowrap" }}>
          <span style={{ fontWeight: 600 }}>{formatDate(f.createdAt, DATE_FORMAT)}</span>
          <span style={SUBTLE}>{formatDate(f.createdAt, "HH:mm")}</span>
        </div>
      ),
    },
    {
      key: "customer",
      header: "Customer",
      render: (f) => {
        const contact = customerContact(f.customer);
        return (
          <div style={{ display: "grid", gap: 2, whiteSpace: "nowrap" }}>
            <SmallLink to={customerPath(f.customer?.id)}>{f.customer?.name || `Customer #${f.customer?.id ?? "?"}`}</SmallLink>
            {contact ? <span style={SUBTLE}>{contact}</span> : null}
          </div>
        );
      },
    },
    {
      key: "kind",
      header: "Fee type",
      width: 250,
      render: (f) => {
        const reason = feeReasonText(f);
        return (
          <div style={{ display: "grid", gap: 2, minWidth: 200 }}>
            <span style={{ fontWeight: 600 }}>{feeTypeLabel(f)}</span>
            {reason ? (
              <span style={{ ...SUBTLE, ...CLAMP_2 }} title={f.reason}>
                {reason}
              </span>
            ) : null}
          </div>
        );
      },
    },
    {
      key: "amount",
      header: "Amount",
      render: (f) => (
        <div>
          <strong>{money(f.amount, f.currency)}</strong>
          <FeeShares fee={f} />
        </div>
      ),
    },
    {
      key: "source",
      header: "Order / shop",
      render: (f) => (
        <div style={{ display: "grid", gap: 2, whiteSpace: "nowrap" }}>
          <SmallLink to={orderPath(f.sourceBookingId)}>{orderLabel(f.sourceOrderTrackId, f.sourceBookingId) || "—"}</SmallLink>
          <span style={{ fontSize: 12.5 }}>
            {f.sourceShopName ? (
              <SmallLink to={shopSettlementPath(f.sourceShopId)}>{f.sourceShopName}</SmallLink>
            ) : (
              <span style={{ color: "var(--ink-2)" }} title="No shop had this order, so the platform keeps the fee">Platform keeps it</span>
            )}
          </span>
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (f) => (
        <div style={{ display: "grid", gap: 4, justifyItems: "start" }}>
          <FeeStatusBadges fee={f} />
          {f.status === "waived" && f.waiveReason ? (
            <span style={{ ...SUBTLE, ...CLAMP_2, width: 120, whiteSpace: "normal" }} title={f.waiveReason}>
              {f.waiveReason}
            </span>
          ) : null}
        </div>
      ),
    },
    {
      key: "settled",
      header: "Collected",
      render: (f) => (
        <div style={{ minWidth: 130, fontSize: 13.5 }}>
          <CollectedWhere fee={f} />
        </div>
      ),
    },
    {
      key: "flow",
      header: "Money flow",
      width: 210,
      render: (f) => (
        <span style={{ ...SUBTLE, ...CLAMP_2, minWidth: 170 }} title={f.moneyFlow || ""}>
          {f.moneyFlow || "—"}
        </span>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      render: (f) => (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <Button size="sm" variant="secondary" onClick={() => setHistoryFee(f)}>
            History
          </Button>
          {canCreate && f.status === "open" ? (
            <Button size="sm" variant="ghost" onClick={() => setWaiveFee(f)}>
              Waive
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  const toolbar = (
    <DirectoryToolbar>
      <DirectorySearch
        id="unpaid-fees-search"
        value={searchInput}
        onChange={setSearchInput}
        placeholder="Search order ID or customer ID…"
      />
      <DirectoryToolSelect>
        <Select aria-label="Status" value={status} onChange={setStatus} options={FEE_STATUS_OPTIONS} placeholder="All statuses" />
      </DirectoryToolSelect>
      <DirectoryToolSelect>
        <Select aria-label="Fee type" value={feeType} onChange={setFeeType} options={FEE_TYPE_OPTIONS} placeholder="All fee types" />
      </DirectoryToolSelect>
      <DirectoryToolbarEnd>
        {hasFilters ? (
          <DirectoryClearButton
            onClick={() => {
              setStatus("");
              setFeeType("");
              setSearchInput("");
              setSearch("");
            }}
          />
        ) : null}
        {isFetching ? <span className="jd-field__hint">Refreshing…</span> : null}
        <DirectoryExportButton onClick={csv.run} loading={csv.isExporting} count={totalRows} />
      </DirectoryToolbarEnd>
    </DirectoryToolbar>
  );

  return (
    <div style={{ display: "grid", gap: 20, minWidth: 0 }}>
      <PageHeader
        title="Customer Fees"
        description="Cancellation, no-show, reschedule and storage fees. Fees charged to the card when they happened are listed as collected. Fees the customer did not pay at the time (cash order, no card or card declined) stay unpaid until they are added to the customer's next bill. Each fee belongs to the shop of the original order, less any platform share."
        actions={
          canCreate ? (
            <Button variant="secondary" size="sm" onClick={() => setBackfillOpen(true)}>
              Record older unpaid fees
            </Button>
          ) : null
        }
      />

      {notInstalled ? (
        <DirectoryError>Customer fees are not set up on this server yet (the database table is missing).</DirectoryError>
      ) : null}
      {isError ? <DirectoryError onRetry={refetch}>Could not load customer fees.</DirectoryError> : null}

      <DirectoryMetrics
        items={[
          { label: "Still unpaid", value: open.value, hint: countHint(open.count), tone: "warning" },
          { label: "Collected", value: collected.value, hint: countHint(collected.count), tone: "success" },
          { label: "Waived", value: waived.value, hint: countHint(waived.count), tone: "neutral" },
        ]}
      />

      <DirectoryTableWrap
        toolbar={toolbar}
        footer={
          <ListPagination
            page={page}
            pageSize={pageSize}
            totalRows={totalRows}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            noun="fees"
          />
        }
      >
        <Table
          columns={columns}
          rows={rows}
          rowKey={(f) => f.id}
          stickyRight
          empty={isFetching ? "Loading customer fees…" : hasFilters ? "No fees match these filters." : "No customer fees yet."}
        />
      </DirectoryTableWrap>

      <FeeHistoryModal fee={historyFee} onClose={() => setHistoryFee(null)} />
      <WaiveFeeModal fee={waiveFee} onClose={() => setWaiveFee(null)} />

      <Modal
        open={backfillOpen}
        onClose={() => setBackfillOpen(false)}
        title="Record older unpaid fees"
        size="md"
        primaryLabel={backfilling ? "Recording…" : "Record fees"}
        onPrimary={runBackfill}
        primaryDisabled={backfilling}
      >
        <p style={{ margin: 0, fontSize: 14, color: "var(--ink-2)" }}>
          Looks through orders from before this feature for cancellation, no-show and reschedule fees
          the customer never paid, and adds them here as unpaid fees. They are then added to each
          customer&apos;s next bill. Fees already recorded are skipped, so it is safe to run more than
          once. Platform admins only.
        </p>
      </Modal>
    </div>
  );
}
