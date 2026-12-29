import { useMemo, useState, useEffect } from "react";
import { Button, PageHeader, Table } from "../../../design-system";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useGetSpecificDriverDetailQuery } from "../../../store/services/api";
import { Delay } from "../../../components/shared/Loaders";
import { DATE_TIME_FORMAT, formatAmount, formatDate, resolveCurrencySymbol } from "../../../utilities/formatters";
import {
  DirectoryActions,
  DirectoryActionView,
  DirectoryDotPill,
  DirectoryIdentity,
  DirectoryMetric,
  DirectoryMetrics,
  DirectoryMoney,
  DirectorySearch,
  DirectoryTableWrap,
  DirectoryToolbar,
} from "../../directory-table/directoryTable";
import { directoryStatusTone, joinMeta } from "../../directory-table/directoryTableUtils";
import { BlockUserButton, AnonymizeDeleteModal } from "../../user-management/UserBlockActions";
import { isAccountBlocked } from "../../../utilities/accountBlocked";
import { useAccess } from "../../../utilities/useAccess";
import { isEmployeePermissionSession } from "../../../utilities/authStorage";
import DriverHoursPanel from "../../driver-hours/DriverHoursPanel";
import shopCss from "../../shop-management/ShopDetail.module.css";

const COMPLETED_STATUS = 17;
const CLOSED_STATUSES = new Set([17, 19, 23]);

const PANEL = {
  padding: "18px 22px",
  border: "1px solid var(--line)",
  borderRadius: "var(--r-xl)",
  background: "var(--surface)",
  boxShadow: "var(--e-1)",
};

function matchesSearch(row, term) {
  if (!term) return true;
  const q = term.toLowerCase();
  return Object.values(row).some((value) => String(value ?? "").toLowerCase().includes(q));
}

export default function DriverDetails() {
  const navigate = useNavigate();
  const { id } = useParams();
  const [searchTerm, setSearchTerm] = useState("");
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get("tab") === "orders" ? "orders" : "hours";
  const setTab = (tab) =>
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (tab === "hours") next.delete("tab");
      else next.set("tab", tab);
      return next;
    }, { replace: true });
  const [anonymizeModal, setAnonymizeModal] = useState(false);
  const [isBlocked, setIsBlocked] = useState(false);
  const { canDelete } = useAccess("driverManagement");
  // Block/unblock is not open to staff accounts on the server.
  const isStaff = isEmployeePermissionSession();

  const { data, isLoading, isError, refetch } = useGetSpecificDriverDetailQuery(id, { skip: !id });

  const driverInfo = data?.data?.userInformation;
  const driverDetails = driverInfo?.driverInZone;
  const shopInfo = driverInfo?.laundaryDriver;
  const addressInfo = shopInfo?.addressDb;

  useEffect(() => {
    if (driverDetails?.status !== undefined) {
      setIsBlocked(isAccountBlocked(driverDetails.status));
    }
  }, [driverDetails?.status]);
  const bookings = useMemo(
    () => data?.data?.driverBookings || [],
    [data?.data?.driverBookings]
  );

  const rows = useMemo(
    () =>
      (bookings || []).map((booking, index) => ({
        id: booking?.id,
        sl: index + 1,
        legs: [
          Number(booking?.driverId) === Number(id) ? "Pickup" : null,
          Number(booking?.deliveryDriverId) === Number(id) ? "Delivery" : null,
        ].filter(Boolean),
        orderId: booking?.id,
        orderDateTime: formatDate(booking?.createdAt, DATE_TIME_FORMAT),
        serviceType: booking?.serviceType || "—",
        totalItems: booking?.totalItems || 0,
        pickupDateTime: formatDate(booking?.collectionDate, DATE_TIME_FORMAT),
        deliveryDateTime: formatDate(booking?.deliveryDate, DATE_TIME_FORMAT),
        currencySymbol: resolveCurrencySymbol(
          booking?.billingDetail ?? booking?.paymentSummary ?? booking?.zone ?? booking
        ),
        onHold: booking?.OnHoldConfirmations?.length || 0,
        pickupDriver: `${booking?.driver?.firstName || ""} ${booking?.driver?.lastName || ""}`.trim() || "—",
        deliveryDriver: `${booking?.deliveryDriver?.firstName || booking?.driver?.firstName || ""} ${
          booking?.deliveryDriver?.lastName || booking?.driver?.lastName || ""
        }`.trim() || "—",
        shopName: booking?.laundryShop?.name || booking?.laundryShop?.shopName || "—",
        cost: booking?.orderAmount,
        status: booking?.bookingStatus?.title || "—",
      })),
    [bookings, id]
  );

  const orderStats = useMemo(() => {
    const me = Number(id);
    return bookings.reduce(
      (acc, b) => {
        const statusId = Number(b?.bookingStatusId);
        acc.total += 1;
        if (Number(b?.driverId) === me) acc.pickups += 1;
        if (Number(b?.deliveryDriverId) === me) acc.deliveries += 1;
        if (statusId === COMPLETED_STATUS) acc.completed += 1;
        else if (!CLOSED_STATUSES.has(statusId)) acc.open += 1;
        return acc;
      },
      { total: 0, pickups: 0, deliveries: 0, completed: 0, open: 0 }
    );
  }, [bookings, id]);

  const visibleRows = useMemo(
    () => rows.filter((row) => matchesSearch(row, searchTerm)),
    [rows, searchTerm]
  );

  const columns = [
    {
      key: "orderId",
      header: "Order",
      render: (row) => (
        <DirectoryIdentity
          name={`#${row.orderId}`}
          meta={joinMeta(row.legs.join(" + ") || null, row.shopName, row.serviceType)}
          title="Open order"
          onClick={row.id ? () => navigate(`/orders/details/${row.id}`) : undefined}
        />
      ),
    },
    {
      key: "orderDateTime",
      header: "When",
      render: (row) => (
        <DirectoryIdentity
          name={row.orderDateTime}
          meta={joinMeta(
            row.pickupDateTime !== "—" ? `Pickup ${row.pickupDateTime}` : null,
            row.deliveryDateTime !== "—" ? `Delivery ${row.deliveryDateTime}` : null
          )}
        />
      ),
    },
    {
      key: "pickupDriver",
      header: "Drivers",
      render: (row) => (
        <DirectoryIdentity
          name={row.pickupDriver}
          meta={row.deliveryDriver !== row.pickupDriver ? row.deliveryDriver : undefined}
        />
      ),
    },
    {
      key: "totalItems",
      header: "Items",
      render: (row) => (
        <DirectoryMetric
          value={row.totalItems}
          hint={row.onHold ? `${row.onHold} on hold` : undefined}
        />
      ),
    },
    {
      key: "cost",
      header: "Total",
      render: (row) => (
        <DirectoryMoney>
          {formatAmount(row.cost, row)}
        </DirectoryMoney>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (row) => (
        <DirectoryDotPill tone={directoryStatusTone(row.status)}>{row.status}</DirectoryDotPill>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      render: (row) => (
        <DirectoryActions>
          <DirectoryActionView
            onClick={() => row.id && navigate(`/orders/details/${row.id}`)}
          />
        </DirectoryActions>
      ),
    },
  ];

  if (isLoading) return <Delay />;

  if (isError) {
    return (
      <div>
        <PageHeader
          title="Driver details"
          actions={
            <Button variant="secondary" onClick={() => navigate("/driver-management")}>
              Back
            </Button>
          }
        />
        <p role="alert" style={{ color: "var(--danger)" }}>
          Couldn’t load this driver. The details API failed. Try again or go back to the list.
        </p>
      </div>
    );
  }

  const fullName = `${driverDetails?.firstName || ""} ${driverDetails?.lastName || ""}`.trim() || "Driver";
  const address = addressInfo
    ? `${addressInfo?.streetAddress || ""} ${addressInfo?.district || ""}, ${addressInfo?.province || ""}`.trim()
    : "";

  const facts = [
    { label: "Email", value: driverDetails?.email },
    {
      label: "Phone",
      value: driverDetails?.phoneNum ? `${driverDetails?.countryCode || ""} ${driverDetails.phoneNum}`.trim() : null,
    },
    { label: "Shop", value: shopInfo?.shopName },
    { label: "Shop address", value: address && address !== "," ? address : null },
    { label: "Role", value: driverDetails?.role?.name },
  ].filter((f) => f.value);

  const TABS = [
    { value: "hours", label: "Hours & trips" },
    { value: "orders", label: "Orders", count: orderStats.total },
  ];

  return (
    <div>
      <PageHeader
        title={fullName}
        description={joinMeta(`Driver ID #${driverDetails?.id || id}`, shopInfo?.shopName, driverDetails?.role?.name)}
        actions={
          <>
            <Button variant="secondary" onClick={() => navigate("/driver-management")}>
              Back
            </Button>
            {shopInfo ? (
              <Button variant="secondary" onClick={() => navigate(`/shop-management/employees/${driverDetails?.id || id}`)}>
                Full employee page
              </Button>
            ) : null}
            {isStaff ? null : (
              <BlockUserButton
                userId={driverDetails?.id || id}
                userType="driver"
                isBlocked={isBlocked}
                onSuccess={(blocked) => { setIsBlocked(blocked); refetch(); }}
              />
            )}
            {canDelete ? (
              <Button variant="danger" onClick={() => setAnonymizeModal(true)}>Delete & anonymize</Button>
            ) : null}
          </>
        }
      />

      {facts.length ? (
        <dl
          style={{
            ...PANEL,
            margin: "0 0 20px",
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))",
            gap: "14px 28px",
          }}
        >
          {facts.map((f) => (
            <div key={f.label} style={{ minWidth: 0 }}>
              <dt style={{ fontSize: 11, fontWeight: 600, letterSpacing: "0.06em", textTransform: "uppercase", color: "var(--muted)" }}>
                {f.label}
              </dt>
              <dd style={{ margin: "4px 0 0", fontWeight: 500, overflowWrap: "break-word" }}>{f.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      <DirectoryMetrics
        items={[
          { label: "Orders", value: orderStats.total, tone: "brand", hint: orderStats.open ? `${orderStats.open} still open` : "none open" },
          { label: "Pickups", value: orderStats.pickups, tone: "navy", hint: "collections done or assigned" },
          { label: "Deliveries", value: orderStats.deliveries, tone: "success", hint: "drop-offs done or assigned" },
          { label: "Completed", value: orderStats.completed, tone: "neutral", hint: "orders finished" },
        ]}
      />

      <nav className={shopCss.tabs} role="tablist" aria-label="Driver sections">
        {TABS.map((tab) => {
          const active = activeTab === tab.value;
          return (
            <button
              key={tab.value}
              type="button"
              role="tab"
              aria-selected={active}
              className={`${shopCss.tab} ${active ? shopCss.tabActive : ""}`.trim()}
              onClick={() => setTab(tab.value)}
            >
              {tab.label}
              {tab.count != null ? <span className={shopCss.tabCount}>{tab.count}</span> : null}
            </button>
          );
        })}
      </nav>

      {activeTab === "hours" ? (
        <DriverHoursPanel key={driverDetails?.id || id} driverId={Number(driverDetails?.id || id)} />
      ) : (
        <DirectoryTableWrap
          toolbar={
            <DirectoryToolbar>
              <DirectorySearch
                id="driver-orders-search"
                value={searchTerm}
                onChange={setSearchTerm}
                placeholder="Search by order ID, shop, status..."
              />
            </DirectoryToolbar>
          }
        >
          <Table
            columns={columns}
            rows={visibleRows}
            rowKey={(row) => row.id}
            empty="No bookings found for this driver"
          />
        </DirectoryTableWrap>
      )}

      <AnonymizeDeleteModal
        open={anonymizeModal}
        onClose={() => setAnonymizeModal(false)}
        userId={driverDetails?.id || id}
        userType="driver"
        onSuccess={() => navigate("/driver-management")}
      />
    </div>
  );
}
