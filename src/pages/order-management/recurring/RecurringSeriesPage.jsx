import { Link, useParams } from "react-router-dom";
import { Badge, PageHeader, Table } from "../../../design-system";
import { Delay } from "../../../components/shared/Loaders";
import ActionLink from "../../../components/shared/ActionLink";
import useToaster from "../../../components/ui/Toaster";
import { useAccess } from "../../../utilities/useAccess";
import {
  useGetOrderRecurringSeriesQuery,
  useSetOrderRecurringTipMutation,
} from "../../../store/services/api";
import { formatBookingWindow, formatDate } from "../../../utilities/formatters";
import RecurringTipEditor from "../order-details/RecurringTipEditor";

const CARD = {
  padding: 16,
  border: "1px solid var(--line, #e6e9f0)",
  borderRadius: 16,
  background: "var(--surface, #fff)",
};
const LABEL = { fontSize: 12, fontWeight: 700, letterSpacing: 0.4, color: "var(--muted)" };

function ServiceBadges({ services }) {
  if (!services?.length) return <span style={{ color: "var(--muted)" }}>—</span>;
  return (
    <span style={{ display: "inline-flex", flexWrap: "wrap", gap: 6 }}>
      {services.map((s) => (
        <Badge key={s.id} tone="brand">{s.name}</Badge>
      ))}
    </span>
  );
}

function statusLabel(status) {
  if (status === "paused") return { text: "Paused", tone: "warning" };
  if (status === "cancelled") return { text: "Off", tone: "danger" };
  return { text: "Active", tone: "success" };
}

/**
 * One recurring series: the order that started it (placed date and time, first
 * pickup), what it picks up, its tip, and every order created from it.
 * Reached from an order's Recurring card or the customer's Recurring tab.
 */
export default function RecurringSeriesPage() {
  const { orderId } = useParams();
  const { success, error: showError } = useToaster();
  const { canCreate } = useAccess("orderManagement");
  const { data, isLoading, isError } = useGetOrderRecurringSeriesQuery(orderId, { skip: !orderId });
  const [setTip, { isLoading: savingTip }] = useSetOrderRecurringTipMutation();
  const series = data?.data?.series || null;

  if (isLoading) return <Delay size="32px" />;
  if (isError || !series) {
    return (
      <div style={{ display: "grid", gap: 16 }}>
        <PageHeader title="Recurring series" description="This order is not part of a recurring series." />
        <Link to={`/orders/details/${orderId}`}>Back to order #{orderId}</Link>
      </div>
    );
  }

  const start = series.startedFrom;
  const st = statusLabel(series.plan?.status);
  const latest = series.orders[series.orders.length - 1];

  const saveTip = async (amount) => {
    try {
      const res = await setTip({ orderId: latest?.id || orderId, amount }).unwrap();
      success(res?.message || "Tip updated");
      return res?.message || true;
    } catch (err) {
      showError(err?.data?.message || "Could not change the tip");
      return false;
    }
  };

  const columns = [
    { key: "n", header: "#", render: (row) => row.n },
    {
      key: "order",
      header: "Order",
      render: (o) => (
        <span style={{ display: "inline-flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
          <Link to={`/orders/details/${o.id}`}>#{o.orderTrackId || o.id}</Link>
          {o.isStart ? <Badge tone="brand">Start</Badge> : null}
          {o.isRecurringAutoCreated ? <Badge>Auto-created</Badge> : null}
        </span>
      ),
    },
    {
      key: "placed",
      header: "Placed",
      render: (o) => (o.placedAt ? formatDate(o.placedAt, "DD MMM YYYY, HH:mm") : "—"),
    },
    {
      key: "pickup",
      header: "Pickup",
      render: (o) => formatBookingWindow(o.collectionDate, o.collectionTimeFrom, o.collectionTimeTo),
    },
    {
      key: "delivery",
      header: "Delivery",
      render: (o) => formatBookingWindow(o.deliveryDate, o.deliveryTimeFrom, o.deliveryTimeTo),
    },
    { key: "services", header: "Services", render: (o) => <ServiceBadges services={o.services} /> },
    {
      key: "status",
      header: "Status",
      render: (o) => <Badge>{o.bookingStatusName || `Status ${o.bookingStatusId}`}</Badge>,
    },
  ];
  const rows = series.orders.map((o, i) => ({ ...o, n: i + 1 }));

  return (
    <div style={{ display: "grid", gap: 16, gridTemplateColumns: "minmax(0, 1fr)" }}>
      <PageHeader
        title="Recurring series"
        description={`${series.plan?.frequency || "Recurring"} · ${series.orderCount} order${series.orderCount === 1 ? "" : "s"} so far`}
      />

      {start ? (
        <div
          style={{
            ...CARD,
            background: "var(--accent-tint)",
            borderLeft: "4px solid var(--accent)",
            display: "grid",
            gap: 6,
          }}
        >
          <div style={{ ...LABEL, color: "var(--accent)" }}>STARTED FROM</div>
          <div style={{ fontSize: 18, fontWeight: 800 }}>
            <ActionLink to={`/orders/details/${start.id}`} title="Open this order">
              Order #{start.orderTrackId || start.id}
            </ActionLink>
          </div>
          <div style={{ fontSize: 14, color: "var(--ink-2)" }}>
            Placed {start.placedAt ? formatDate(start.placedAt, "DD MMM YYYY, HH:mm") : "—"}
            {" · "}First pickup{" "}
            {formatBookingWindow(start.collectionDate, start.collectionTimeFrom, start.collectionTimeTo)}
          </div>
        </div>
      ) : null}

      <div
        style={{
          display: "grid",
          gap: 16,
          gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 260px), 1fr))",
        }}
      >
        <div style={{ ...CARD, display: "grid", gap: 6 }}>
          <div style={LABEL}>CUSTOMER</div>
          {series.customer ? (
            <Link to={`/customer-management/details/${series.customer.id}`} style={{ fontWeight: 700 }}>
              {series.customer.name || `Customer #${series.customer.id}`}
            </Link>
          ) : (
            "—"
          )}
        </div>
        <div style={{ ...CARD, display: "grid", gap: 6 }}>
          <div style={LABEL}>PLAN</div>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
            <strong>{series.plan?.frequency || "Recurring"}</strong>
            <Badge tone={st.tone}>{st.text}</Badge>
          </div>
          <span style={{ fontSize: 13, color: "var(--muted)" }}>
            Next run: {series.plan?.nextRunAt ? formatDate(series.plan.nextRunAt, "DD MMM YYYY HH:mm") : "—"}
          </span>
        </div>
        <div style={{ ...CARD, display: "grid", gap: 6 }}>
          <div style={LABEL}>SERVICES EACH TIME</div>
          <ServiceBadges services={series.services} />
        </div>
      </div>

      <div style={CARD}>
        <RecurringTipEditor
          amount={series.tipAmount}
          setBy={series.tipSetBy}
          disabled={!canCreate || series.plan?.status === "cancelled"}
          busy={savingTip}
          onSave={saveTip}
        />
      </div>

      <div style={{ ...CARD, padding: 0, overflow: "hidden" }}>
        <div style={{ padding: "14px 16px", fontWeight: 700 }}>
          Orders in this series ({series.orderCount})
        </div>
        <div style={{ overflowX: "auto" }}>
          <Table columns={columns} rows={rows} rowKey={(r) => r.id} embedded />
        </div>
      </div>
    </div>
  );
}
