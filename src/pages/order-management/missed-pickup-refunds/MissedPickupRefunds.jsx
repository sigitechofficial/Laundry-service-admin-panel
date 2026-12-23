import { useEffect, useMemo, useState } from "react";
import { Badge, Button, Modal, PageHeader, Select, Table } from "../../../design-system";
import useToaster from "../../../components/ui/Toaster";
import { useAccess } from "../../../utilities/useAccess";
import { getApiErrorMessage } from "../../../store/services/apiErrors";
import {
  useGetAllZonesQuery,
  useGetMissedPickupRefundsQuery,
  useSettleMissedPickupRefundMutation,
} from "../../../store/services/api";
import { DATE_FORMAT, formatDate, formatMoney } from "../../../utilities/formatters";
import {
  DirectoryClearButton,
  DirectoryError,
  DirectorySearch,
  DirectoryTableWrap,
  DirectoryToolSelect,
  DirectoryToolbar,
  DirectoryToolbarEnd,
} from "../../directory-table/directoryTable";
import ListPagination from "../ListPagination";
import { SmallLink } from "../../customer-management/unpaid-fees/unpaidFeesShared";
import { customerPath, orderLabel, orderPath } from "../../customer-management/unpaid-fees/unpaidFees";

/**
 * Orders cancelled after the last missed pickup before the automatic refund existed: the
 * customer's card payment (or hold) was kept. One order at a time, the admin gives back what
 * was paid minus the no-show fee (API: admin/missedPickupRefunds). No bulk refund on purpose.
 */

const SEARCH_DEBOUNCE_MS = 400;
const DEFAULT_PAGE_SIZE = 25;
const SUBTLE = { fontSize: 12.5, color: "var(--ink-2)", lineHeight: 1.4 };

const FEE_STATUS_TEXT = {
  kept: "Fee already kept from the payment",
  separate: "Fee was charged on its own: the whole payment is refunded",
  unknown: "Stripe is checked first: if the fee was charged on its own, the whole payment is refunded",
  none: "No fee (waived)",
};

function money(row, n) {
  return formatMoney(n, row?.currencySymbol || "");
}

function rowLabel(row) {
  return orderLabel(row?.orderTrackId, row?.bookingId) || `#${row?.bookingId}`;
}

function buttonLabel(row) {
  if (row.holdOnly) return "Release hold";
  return `Refund ${money(row, row.refundAmount)}`;
}

function resultText(data, row) {
  const s = data?.settlement || {};
  if (data?.alreadySettled) return "This order was already settled. Nothing more was refunded.";
  if (s.status === "failed") return `The refund did not complete: ${s.error || "unknown error"}. You can try again.`;
  if (Number(s.refundAmount) > 0) {
    const kept = Number(s.feeRetained) > 0 ? ` (${money(row, s.paidAmount)} paid minus the ${money(row, s.feeRetained)} fee)` : "";
    const separate = s.feeTakenSeparately ? " The no-show fee had already been charged on its own, so the whole payment was refunded." : "";
    return `${money(row, s.refundAmount)} refunded to the customer's card${kept}.${separate} The customer has been told.`;
  }
  if (s.holdReleased) return "The hold on the customer's card was released. The customer has been told.";
  return "Settled. There was nothing to refund.";
}

function ConfirmBody({ row }) {
  if (row.holdOnly) {
    return (
      <div style={{ display: "grid", gap: 10, fontSize: 14 }}>
        <p style={{ margin: 0 }}>
          Order <strong>{rowLabel(row)}</strong> for {row.customer?.name || "this customer"} was only authorised
          (a hold of <strong>{money(row, row.holdAmount)}</strong>), never charged.
        </p>
        <p style={{ margin: 0, color: "var(--ink-2)" }}>
          The hold is released on the customer&apos;s card (holds older than 7 days have usually expired
          already). No fee is charged. The customer is told by push and email.
        </p>
      </div>
    );
  }
  return (
    <div style={{ display: "grid", gap: 10, fontSize: 14 }}>
      <p style={{ margin: 0 }}>
        <strong>{money(row, row.refundAmount)}</strong> goes back to the customer&apos;s card for order{" "}
        <strong>{rowLabel(row)}</strong> ({row.customer?.name || "customer"}).
      </p>
      <div style={{ display: "grid", gap: 4, padding: "8px 10px", borderRadius: "var(--r-md)", background: "var(--canvas)" }}>
        <span>Paid by card: {money(row, row.paidAmount)}</span>
        <span>No-show fee kept: {money(row, row.feeKept)}</span>
        <span>
          <strong>Refund: {money(row, row.refundAmount)}</strong>
        </span>
      </div>
      {row.feeStatus === "unknown" ? (
        <p style={{ margin: 0, ...SUBTLE }}>
          The {money(row, row.feeAmount)} fee was charged before fees were recorded. Stripe is checked first: if it
          shows the fee was already charged on its own, the whole {money(row, row.refundIfFeeChargedSeparately)} is
          refunded instead. If Stripe cannot be read, nothing is refunded.
        </p>
      ) : null}
      <p style={{ margin: 0, ...SUBTLE }}>
        This cannot be undone. No new fee is charged. The customer is told by push and email. It can take a few
        working days to reach their statement.
      </p>
    </div>
  );
}

export default function MissedPickupRefunds() {
  const { success, error: showError } = useToaster();
  const { canCreate } = useAccess("orderManagement");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [zoneId, setZoneId] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [confirmRow, setConfirmRow] = useState(null);
  const [result, setResult] = useState(null);

  useEffect(() => {
    const t = window.setTimeout(() => setSearch(searchInput.trim()), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(t);
  }, [searchInput]);
  useEffect(() => {
    setPage(1);
  }, [search, zoneId, pageSize]);

  const { data: zonesRes } = useGetAllZonesQuery();
  const zoneOptions = useMemo(() => {
    const raw = zonesRes?.data;
    const zones = Array.isArray(raw) ? raw : raw?.zones ?? raw?.data ?? [];
    return (Array.isArray(zones) ? zones : [])
      .map((z) => ({ value: String(z.id ?? z.zoneId ?? ""), label: z.name ?? z.zoneName ?? `Zone ${z.id}` }))
      .filter((o) => o.value);
  }, [zonesRes?.data]);

  const { data, isFetching, isError, refetch } = useGetMissedPickupRefundsQuery({
    search,
    zoneId: zoneId || undefined,
    page,
    limit: pageSize,
  });
  const [settle, { isLoading: settling }] = useSettleMissedPickupRefundMutation();

  const payload = data?.data || {};
  const rows = Array.isArray(payload.rows) ? payload.rows : [];
  const totalRows = Number(payload.pagination?.total ?? rows.length) || 0;
  const hasFilters = Boolean(searchInput.trim() || zoneId);

  const runSettle = async () => {
    const row = confirmRow;
    if (!row) return;
    try {
      const res = await settle(row.bookingId).unwrap();
      const failed = res?.data?.settlement?.status === "failed";
      const text = resultText(res?.data, row);
      setResult({ row, text, failed });
      if (failed) showError(text);
      else success(res?.message || "Done");
    } catch (err) {
      const text = getApiErrorMessage(err, "The refund could not be made.");
      setResult({ row, text, failed: true });
      showError(text);
    } finally {
      setConfirmRow(null);
    }
  };

  const columns = [
    {
      key: "order",
      header: "Order",
      render: (r) => (
        <div style={{ display: "grid", gap: 2, whiteSpace: "nowrap" }}>
          <SmallLink to={orderPath(r.bookingId)}>{rowLabel(r)}</SmallLink>
          <span style={SUBTLE}>{r.zone?.name || "—"}</span>
        </div>
      ),
    },
    {
      key: "customer",
      header: "Customer",
      render: (r) => (
        <SmallLink to={customerPath(r.customer?.id)}>{r.customer?.name || `Customer #${r.customer?.id ?? "?"}`}</SmallLink>
      ),
    },
    {
      key: "cancelled",
      header: "Cancelled",
      render: (r) => (
        <div style={{ display: "grid", gap: 2, whiteSpace: "nowrap" }}>
          <span style={{ fontWeight: 600 }}>{formatDate(r.cancelledAt, DATE_FORMAT)}</span>
          <span style={SUBTLE}>
            {formatDate(r.cancelledAt, "HH:mm")} · {r.pickupAttempts} missed pickups
          </span>
        </div>
      ),
    },
    {
      key: "paid",
      header: "Paid",
      render: (r) =>
        r.holdOnly ? (
          <div style={{ display: "grid", gap: 4, justifyItems: "start" }}>
            <Badge tone="neutral">Hold only</Badge>
            <span style={SUBTLE}>{money(r, r.holdAmount)} authorised</span>
          </div>
        ) : (
          <strong>{money(r, r.paidAmount)}</strong>
        ),
    },
    {
      key: "fee",
      header: "No-show fee",
      width: 220,
      render: (r) => (
        <div style={{ display: "grid", gap: 2, minWidth: 160 }}>
          <span style={{ fontWeight: 600 }}>{money(r, r.feeAmount)}</span>
          {!r.holdOnly && FEE_STATUS_TEXT[r.feeStatus] ? (
            <span style={{ ...SUBTLE, whiteSpace: "normal" }}>{FEE_STATUS_TEXT[r.feeStatus]}</span>
          ) : null}
        </div>
      ),
    },
    {
      key: "refund",
      header: "Refund",
      render: (r) => (
        <div style={{ display: "grid", gap: 2 }}>
          <strong>{r.holdOnly ? "Release hold" : money(r, r.refundAmount)}</strong>
          <span style={SUBTLE}>{r.currency}</span>
        </div>
      ),
    },
    {
      key: "actions",
      header: "Action",
      render: (r) => (
        <div style={{ display: "grid", gap: 4, justifyItems: "start" }}>
          {canCreate ? (
            <Button
              size="sm"
              onClick={() => {
                setResult(null);
                setConfirmRow(r);
              }}
              disabled={settling || r.lastAttempt?.status === "processing"}
            >
              {r.lastAttempt?.status === "processing" ? "In progress…" : buttonLabel(r)}
            </Button>
          ) : (
            <span style={SUBTLE}>{r.lastAttempt?.status === "processing" ? "In progress…" : "View only"}</span>
          )}
          {r.lastAttempt?.status === "failed" ? (
            <span style={{ fontSize: 12, color: "var(--danger-700)", maxWidth: 220, whiteSpace: "normal" }} title={r.lastAttempt.error || ""}>
              Last try failed{r.lastAttempt.error ? `: ${r.lastAttempt.error}` : ""}
            </span>
          ) : null}
        </div>
      ),
    },
  ];

  const toolbar = (
    <DirectoryToolbar>
      <DirectorySearch
        id="missed-pickup-refunds-search"
        value={searchInput}
        onChange={setSearchInput}
        placeholder="Search order ID…"
      />
      {zoneOptions.length > 1 ? (
        <DirectoryToolSelect>
          <Select aria-label="Zone" value={zoneId} onChange={setZoneId} options={zoneOptions} placeholder="All zones" />
        </DirectoryToolSelect>
      ) : null}
      <DirectoryToolbarEnd>
        {hasFilters ? (
          <DirectoryClearButton
            onClick={() => {
              setSearchInput("");
              setSearch("");
              setZoneId("");
            }}
          />
        ) : null}
        {isFetching ? <span className="jd-field__hint">Refreshing…</span> : null}
      </DirectoryToolbarEnd>
    </DirectoryToolbar>
  );

  return (
    <div style={{ display: "grid", gap: 20, minWidth: 0 }}>
      <PageHeader
        title="Missed pickup refunds"
        description="Orders cancelled after the last missed pickup before automatic refunds existed: the customer's card payment was kept. Refund each one: the customer gets back what they paid minus the no-show fee of the missed pickup (never less than zero), or the card hold is released. Each refund is recorded with who made it. New cancellations are refunded automatically and do not appear here."
      />

      {payload.notInstalled ? (
        <DirectoryError>Missed pickup refunds are not set up on this server yet (the database table is missing).</DirectoryError>
      ) : null}
      {isError ? <DirectoryError onRetry={refetch}>Could not load the orders.</DirectoryError> : null}

      {result ? (
        <div
          role="status"
          style={{
            padding: "10px 12px",
            borderRadius: "var(--r-md)",
            border: "1px solid var(--line)",
            background: result.failed ? "var(--danger-bg)" : "var(--surface)",
            color: result.failed ? "var(--danger-700)" : "var(--ink)",
            fontSize: 14,
          }}
        >
          <strong>{rowLabel(result.row)}:</strong> {result.text}
        </div>
      ) : null}

      <DirectoryTableWrap
        toolbar={toolbar}
        footer={
          <ListPagination
            page={page}
            pageSize={pageSize}
            totalRows={totalRows}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            noun="orders"
          />
        }
      >
        <Table
          columns={columns}
          rows={rows}
          rowKey={(r) => r.bookingId}
          stickyRight
          empty={
            isFetching
              ? "Loading…"
              : hasFilters
                ? "No orders match these filters."
                : "Nothing to refund. Every order cancelled after missed pickups has been settled."
          }
        />
      </DirectoryTableWrap>

      <Modal
        open={Boolean(confirmRow)}
        onClose={() => (settling ? null : setConfirmRow(null))}
        title={confirmRow?.holdOnly ? "Release the card hold?" : `Refund ${confirmRow ? money(confirmRow, confirmRow.refundAmount) : ""}?`}
        size="md"
        primaryLabel={settling ? "Working…" : confirmRow ? buttonLabel(confirmRow) : "Confirm"}
        onPrimary={runSettle}
        primaryDisabled={settling}
        secondaryDisabled={settling}
        closeOnBackdrop={!settling}
      >
        {confirmRow ? <ConfirmBody row={confirmRow} /> : null}
      </Modal>
    </div>
  );
}
