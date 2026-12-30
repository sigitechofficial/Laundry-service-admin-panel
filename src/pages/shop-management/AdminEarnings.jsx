import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button, PageHeader, Table } from "../../design-system";
import { Delay } from "../../components/shared/Loaders";
import {
  useGetAdminEarningsByShopQuery,
  useGetShopAdminEarningsQuery,
} from "../../store/services/api";
import { getApiErrorMessage } from "../../store/services/apiErrors";
import { formatDate, formatMoney } from "../../utilities/formatters";
import {
  DirectoryDotPill,
  DirectoryIdentity,
  DirectoryMetrics,
  DirectoryMoney,
  DirectorySearch,
  DirectoryTableWrap,
  DirectoryToolbar,
} from "../directory-table/directoryTable";

/**
 * What admin (the platform) earned: per shop (page) and per order (shop tab).
 * Admin earning = platform commission + service fee + card minimum order top-up.
 * Stripe's fee on card payments is paid by the shop; admin's part (orders the shop earned
 * nothing on, older payments) is shown taken off admin's money.
 */

const PERIODS = [
  { value: "today", label: "Today" },
  { value: "last_7_days", label: "Last 7 days" },
  { value: "last_30_days", label: "Last 30 days" },
  { value: "this_week", label: "This week" },
  { value: "this_month", label: "This month" },
  { value: "this_year", label: "This year" },
  { value: "all", label: "All time" },
];

const RAMP_SPLIT = { 1: "100% admin", 2: "50 / 50", 3: "100% shop" };

/** "New shop · order N" badge for a new-shop ramp order. */
export function RampBadge({ step }) {
  const n = Number(step);
  if (![1, 2, 3].includes(n)) return null;
  return (
    <span
      title={`New-shop ramp order ${n} of 3: laundry ${RAMP_SPLIT[n]}`}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 4,
        padding: "2px 8px",
        borderRadius: 999,
        fontSize: 11,
        fontWeight: 600,
        lineHeight: "18px",
        whiteSpace: "nowrap",
        color: "#5b21b6",
        background: "#f3e8ff",
        border: "1px solid #e9d5ff",
      }}
    >
      New shop · order {n} · {RAMP_SPLIT[n]}
    </span>
  );
}

/** Order-number search text, sent to the API 350 ms after typing stops. */
function useOrderSearch() {
  const [text, setText] = useState("");
  const [search, setSearch] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setSearch(text.trim()), 350);
    return () => clearTimeout(t);
  }, [text]);
  return { text, setText, search };
}

function OrderSearchToolbar({ id, text, setText, search, count }) {
  return (
    <DirectoryToolbar>
      <DirectorySearch
        id={id}
        value={text}
        onChange={setText}
        placeholder="Search by order number, e.g. 2253"
      />
      {search ? (
        <span className="jd-lead" style={{ fontSize: 12 }}>
          {count} order{count === 1 ? "" : "s"} matching “{search}” · all dates
        </span>
      ) : null}
    </DirectoryToolbar>
  );
}

function PeriodChips({ period, onChange, busy }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
      {PERIODS.map((item) => (
        <Button
          key={item.value}
          size="sm"
          variant={period === item.value ? "primary" : "secondary"}
          onClick={() => onChange(item.value)}
        >
          {item.label}
        </Button>
      ))}
      {busy ? <span className="jd-lead">Updating…</span> : null}
    </div>
  );
}

function AdminSplit({ row, symbol }) {
  const parts = [
    `Commission ${formatMoney(row.commission, symbol)}`,
    `fee ${formatMoney(row.serviceFee, symbol)}`,
  ];
  if (Number(row.minimumTopUp) > 0) parts.push(`min. top-up ${formatMoney(row.minimumTopUp, symbol)}`);
  return (
    <div>
      <DirectoryMoney>{formatMoney(row.adminTotal, symbol)}</DirectoryMoney>
      <div style={{ fontSize: 11, color: "#6b7280" }}>{parts.join(" + ")}</div>
      {Number(row.stripeFee) > 0 ? (
        <div style={{ fontSize: 11, color: "#6b7280" }}>
          Card fee −{formatMoney(row.stripeFee, symbol)} · keeps{" "}
          <strong>{formatMoney(row.adminNet, symbol)}</strong>
        </div>
      ) : null}
    </div>
  );
}

function summaryItems(totals, symbol, extra = []) {
  return [
    {
      label: "Admin earned",
      value: formatMoney(totals?.adminTotal, symbol),
      tone: "navy",
      hint: "Commission + service fee + minimum top-up",
    },
    // One card, not two: six cards in a row cut their numbers off.
    ...(totals?.stripeFees != null
      ? [
          {
            label: "Admin keeps",
            value: formatMoney(totals.adminNet, symbol),
            tone: "navy",
            hint:
              `After ${formatMoney(totals.stripeFees, symbol)} card fees paid by admin` +
              (Number(totals.stripeFeesOther) > 0
                ? ` (${formatMoney(totals.stripeFeesOther, symbol)} on cancelled, refunded or open orders)`
                : "") +
              (Number(totals.stripeFeesShop) > 0
                ? `. Shops paid ${formatMoney(totals.stripeFeesShop, symbol)}`
                : ""),
          },
        ]
      : []),
    {
      label: "Customers paid",
      value: formatMoney(totals?.customerPaid, symbol),
      tone: "success",
      hint: `${totals?.orders || 0} collected order${totals?.orders === 1 ? "" : "s"}, after refunds`,
    },
    {
      label: "Shops earned",
      value: formatMoney(totals?.shopNet, symbol),
      tone: "warning",
      hint: "Shop share incl. driver tips, before card fees",
    },
    ...extra,
  ];
}

function MoneyNote() {
  return (
    <p className="jd-lead" style={{ margin: 0, fontSize: 12 }}>
      Admin earned = platform commission + service fee + minimum order top-up (card orders
      whose laundry came to less than the minimum paid at booking). Collected orders only;
      refunds are taken off. A card refund for items returned uncleaned is not taken off
      twice: those items already came off the bill. Card processing fees are read from
      Stripe. The shop pays them, never more than it earned on the order; admin pays the
      rest. Stripe does not give its fee back on a refund.
    </p>
  );
}

/** Order rows: order (+ ramp badge), optional shop, date, status, money split. */
function orderColumns({ symbol, navigate, withShop = false }) {
  return [
    {
      key: "order",
      header: "Order",
      render: (row) => (
        <div style={{ display: "grid", gap: 4, justifyItems: "start" }}>
          <button
            type="button"
            onClick={() => navigate(`/orders/details/${row.id}`)}
            style={{ border: 0, background: "transparent", padding: 0, textAlign: "left", cursor: "pointer" }}
          >
            <DirectoryIdentity name={`#${row.orderTrackId || row.id}`} meta={row.customer || "—"} />
          </button>
          <RampBadge step={row.revenueRampStep} />
        </div>
      ),
    },
    ...(withShop
      ? [
          {
            key: "shop",
            header: "Shop",
            render: (row) =>
              row.businessInfoId ? (
                <button
                  type="button"
                  onClick={() =>
                    navigate(`/shop-management/details/${row.businessInfoId}?tab=adminEarnings`)
                  }
                  style={{ border: 0, background: "transparent", padding: 0, textAlign: "left", cursor: "pointer", color: "#1d4ed8", fontWeight: 600 }}
                >
                  {row.shopName || `Shop address ${row.shopAddressId}`}
                </button>
              ) : (
                row.shopName || "—"
              ),
          },
        ]
      : []),
    {
      key: "date",
      header: "Collection",
      render: (row) => (row.collectionDate ? formatDate(row.collectionDate) : "—"),
    },
    {
      key: "status",
      header: "Status",
      render: (row) => (
        <DirectoryDotPill tone={row.isFullyRefunded ? "danger" : "success"}>
          {row.status || "—"}
        </DirectoryDotPill>
      ),
    },
    { key: "pay", header: "Pay", render: (row) => row.paymentType || "—" },
    {
      key: "customerPaid",
      header: "Customer paid",
      render: (row) => <DirectoryMoney>{formatMoney(row.customerPaid, symbol)}</DirectoryMoney>,
    },
    {
      key: "shopNet",
      header: "Shop earned",
      render: (row) => <DirectoryMoney>{formatMoney(row.shopNet, symbol)}</DirectoryMoney>,
    },
    { key: "admin", header: "Admin earned", render: (row) => <AdminSplit row={row} symbol={symbol} /> },
  ];
}

/** Shop Management → Admin earnings: one row per shop. */
export function AdminEarningsPage() {
  const navigate = useNavigate();
  const [period, setPeriod] = useState("this_month");
  const { text, setText, search } = useOrderSearch();
  const { data, isLoading, isFetching, error } = useGetAdminEarningsByShopQuery({
    period,
    search: search || undefined,
  });
  const payload = data?.data;
  const symbol = payload?.currencySymbol || "£";

  const columns = [
    {
      key: "shop",
      header: "Shop",
      render: (row) => (
        <div style={{ display: "grid", gap: 4 }}>
          <div style={{ minWidth: 160 }}>
            <div style={{ fontWeight: 600, color: "#111827" }}>
              {row.shopName || `Shop address ${row.shopAddressId}`}
            </div>
            <div style={{ fontSize: 12, color: "#6b7280" }}>{row.zoneName || "—"}</div>
          </div>
          {row.onRamp ? (
            <span style={{ fontSize: 11, color: "#5b21b6" }}>
              New-shop ramp: {row.rampOrdersTaken} of 3 orders used
            </span>
          ) : null}
        </div>
      ),
    },
    { key: "orders", header: "Orders", render: (row) => row.orders },
    {
      key: "customerPaid",
      header: "Customers paid",
      render: (row) => <DirectoryMoney>{formatMoney(row.customerPaid, symbol)}</DirectoryMoney>,
    },
    {
      key: "shopNet",
      header: "Shop earned",
      render: (row) => <DirectoryMoney>{formatMoney(row.shopNet, symbol)}</DirectoryMoney>,
    },
    { key: "admin", header: "Admin earned", render: (row) => <AdminSplit row={row} symbol={symbol} /> },
    {
      key: "ramp",
      header: "Ramp orders",
      render: (row) =>
        row.rampOrders > 0 ? (
          <DirectoryDotPill tone="neutral">{row.rampOrders} in range</DirectoryDotPill>
        ) : (
          "—"
        ),
    },
    {
      key: "open",
      header: "",
      render: (row) =>
        row.businessInfoId ? (
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              navigate(`/shop-management/details/${row.businessInfoId}?tab=adminEarnings`)
            }
          >
            Orders
          </Button>
        ) : null,
    },
  ];

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <PageHeader
        title="Admin earnings"
        description="What admin earned from each shop: commission, service fee and minimum top-up"
      />
      <PeriodChips period={period} onChange={setPeriod} busy={isFetching && !isLoading} />
      {isLoading ? (
        <Delay />
      ) : error ? (
        <p className="jd-lead">{getApiErrorMessage(error, "Could not load admin earnings.")}</p>
      ) : (
        <>
          <DirectoryMetrics
            items={summaryItems(payload?.totals, symbol, [
              {
                label: "New-shop ramp orders",
                value: String(payload?.totals?.rampOrders || 0),
                tone: "neutral",
                hint: "1st order 100% admin, 2nd 50/50, 3rd 100% shop",
              },
            ])}
          />
          <MoneyNote />
          <DirectoryTableWrap
            toolbar={
              <OrderSearchToolbar
                id="admin-earnings-search"
                text={text}
                setText={setText}
                search={search}
                count={payload?.orders?.length || 0}
              />
            }
          >
            {search ? (
              <Table
                columns={orderColumns({ symbol, navigate, withShop: true })}
                rows={payload?.orders || []}
                rowKey={(row) => row.id}
                empty={`No collected order matches “${search}”.`}
              />
            ) : (
              <Table
                columns={columns}
                rows={payload?.shops || []}
                rowKey={(row) => row.shopAddressId}
                empty="No collected orders in this range."
              />
            )}
          </DirectoryTableWrap>
        </>
      )}
    </div>
  );
}

/** Shop detail → Admin earnings tab: one row per order. */
export function ShopAdminEarningsTab({ shopId, fallbackSymbol }) {
  const navigate = useNavigate();
  const [period, setPeriod] = useState("all");
  const [page, setPage] = useState(1);
  const { text, setText, search } = useOrderSearch();
  useEffect(() => setPage(1), [search]);
  const { data, isLoading, isFetching, error } = useGetShopAdminEarningsQuery(
    { shopId, period, page, limit: 20, search: search || undefined },
    { skip: !shopId }
  );
  const payload = data?.data;
  const symbol = payload?.currencySymbol || fallbackSymbol || "£";
  const pagination = payload?.pagination;

  const columns = orderColumns({ symbol, navigate });

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <PeriodChips
        period={period}
        onChange={(value) => {
          setPeriod(value);
          setPage(1);
        }}
        busy={isFetching && !isLoading}
      />
      {isLoading ? (
        <Delay />
      ) : error ? (
        <p className="jd-lead">{getApiErrorMessage(error, "Could not load admin earnings.")}</p>
      ) : (
        <>
          <DirectoryMetrics items={summaryItems(payload?.totals, symbol)} />
          <MoneyNote />
          <DirectoryTableWrap
            toolbar={
              <OrderSearchToolbar
                id="shop-admin-earnings-search"
                text={text}
                setText={setText}
                search={search}
                count={pagination?.total ?? payload?.orders?.length ?? 0}
              />
            }
            footer={
              pagination && pagination.totalPages > 1 ? (
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <span className="jd-lead">
                    Page {pagination.page} of {pagination.totalPages} ({pagination.total} orders)
                  </span>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={!pagination.hasPrevPage}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={!pagination.hasNextPage}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Next
                  </Button>
                </div>
              ) : null
            }
          >
            <Table
              columns={columns}
              rows={payload?.orders || []}
              rowKey={(row) => row.id}
              empty={
                search
                  ? `No collected order matches “${search}”.`
                  : "No collected orders in this range."
              }
            />
          </DirectoryTableWrap>
        </>
      )}
    </div>
  );
}

export default AdminEarningsPage;
