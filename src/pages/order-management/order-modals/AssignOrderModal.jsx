import { useEffect, useMemo, useState } from "react";
import { Badge, Button, Input, Modal } from "../../../design-system";
import {
  useGetBookingAssignableShopsQuery,
  useAssignBookingToShopMutation,
  useGetAllZonesQuery,
  useGetZoneByIdQuery,
} from "../../../store/services/api";
import useToaster from "../../../components/ui/Toaster";
import { useAccess } from "../../../utilities/useAccess";
import { isReassignBooking } from "../../../shared/adminAssignGate";
import {
  zonesArrayFromGetZonesResponse,
  unwrapZoneFromApiResponse,
} from "../../../utilities/zonesList";
import { formatDate } from "../../../utilities/formatters";
import { customerShopStat } from "../returningCustomerStat";

function formatTimeHm(value) {
  if (!value) return null;
  const raw = String(value).trim();
  const match = raw.match(/^(\d{1,2}):(\d{2})/);
  if (!match) return raw;
  return `${String(Number(match[1])).padStart(2, "0")}:${match[2]}`;
}

// "Nearby" filter radius (km from the customer's pickup).
const NEARBY_KM = 5;

function formatDistanceKm(km) {
  if (km == null || !Number.isFinite(Number(km))) return null;
  const n = Number(km);
  if (n < 1) return `${Math.round(n * 1000)} m`;
  return `${n.toFixed(n < 10 ? 1 : 0)} km`;
}

function shopHoursLabel(shop) {
  const day = shop?.todayDayOfWeek || null;
  const open = formatTimeHm(shop?.todayOpenTime);
  const close = formatTimeHm(shop?.todayCloseTime);

  if (day && open && close && shop?.todayScheduleActive !== false) {
    return `Today (${day}): ${open} – ${close}`;
  }
  if (day) {
    return `Today (${day}): closed`;
  }
  return "Hours unavailable";
}

function formatPickupLabel(payload, bookingSnapshot) {
  const collectionDate =
    payload?.collectionDate || bookingSnapshot?.collectionDate;
  const timeFrom =
    payload?.collectionTimeFrom || bookingSnapshot?.collectionTimeFrom;
  const timeTo =
    payload?.collectionTimeTo || bookingSnapshot?.collectionTimeTo;

  const datePart = collectionDate
    ? formatDate(collectionDate, "ddd D MMM")
    : null;
  const dateLabel = datePart && datePart !== "—" ? datePart : null;
  const from = formatTimeHm(timeFrom);
  const to = formatTimeHm(timeTo);

  if (dateLabel && from && to) return `${dateLabel}, ${from} – ${to}`;
  if (dateLabel && from) return `${dateLabel}, ${from}`;
  if (from && to) return `${from} – ${to}`;
  return null;
}

/**
 * How full the shop is in this order's pickup / delivery slots (pickups +
 * deliveries vs its limit). Information only: an admin assign always works.
 */
function slotBadge(slot) {
  if (!slot) return null;
  if (!slot.hasRoom) {
    return (
      <Badge tone="warning">
        {slot.limit === 0 ? "Capacity 0" : "Slot full"} · admin can still assign
      </Badge>
    );
  }
  const busiest = (slot.slots || []).reduce((m, x) => (x.used > (m?.used ?? -1) ? x : m), null);
  if (!busiest) return null;
  return <Badge tone="neutral">Slot {busiest.used}/{busiest.limit}</Badge>;
}

export default function AssignOrderModal({
  open,
  bookingId,
  bookingSnapshot,
  onClose,
  onSuccess,
}) {
  const { canUpdate } = useAccess("orderManagement");
  const toast = useToaster();
  const [selectedShopId, setSelectedShopId] = useState(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [returningOnly, setReturningOnly] = useState(false);
  const [shopFilter, setShopFilter] = useState("all"); // all | nearby | open

  const { data, isLoading, isError, error } =
    useGetBookingAssignableShopsQuery(bookingId, {
      skip: !open || !bookingId,
      refetchOnMountOrArgChange: true,
    });

  const [assignShop, { isLoading: isAssigning }] =
    useAssignBookingToShopMutation();

  const payload = data?.data ?? data ?? {};
  const zoneId = payload?.zoneId ?? bookingSnapshot?.zoneId ?? null;

  const { data: zonesRes } = useGetAllZonesQuery(undefined, {
    skip: !open,
  });
  const { data: zoneByIdRes } = useGetZoneByIdQuery(zoneId, {
    skip: !open || zoneId == null || zoneId === "",
  });

  const zoneLabel = useMemo(() => {
    const fromPayload =
      payload?.zoneName ||
      bookingSnapshot?.zone?.name ||
      bookingSnapshot?.zoneName ||
      null;
    if (fromPayload && String(fromPayload).trim()) {
      return String(fromPayload).trim();
    }

    const zones = zonesArrayFromGetZonesResponse(zonesRes);
    const fromList = zones.find(
      (z) => String(z?.id ?? z?.zoneId) === String(zoneId)
    );
    const listName = fromList?.name ?? fromList?.zoneName;
    if (listName && String(listName).trim()) {
      return String(listName).trim();
    }

    const byId = unwrapZoneFromApiResponse(zoneByIdRes);
    const byIdName = byId?.name ?? byId?.zoneName;
    if (byIdName && String(byIdName).trim()) {
      return String(byIdName).trim();
    }

    return null;
  }, [
    payload?.zoneName,
    bookingSnapshot?.zone?.name,
    bookingSnapshot?.zoneName,
    zonesRes,
    zoneByIdRes,
    zoneId,
  ]);

  // Hard filter: only shops that belong to this order's zone.
  const shops = useMemo(() => {
    const list = Array.isArray(payload?.shops) ? payload.shops : [];
    if (zoneId == null) return list;
    return list.filter(
      (shop) =>
        shop?.zoneId == null || Number(shop.zoneId) === Number(zoneId)
    );
  }, [payload?.shops, zoneId]);
  const hasShopList = shops.length > 0;
  const blockingError = isError && !hasShopList;
  const refreshWarning =
    isError && hasShopList
      ? error?.data?.message ||
        "Could not refresh shop list. Showing last loaded shops."
      : null;
  const isReassign = isReassignBooking({
    ...bookingSnapshot,
    bookingStatusId:
      payload?.bookingStatusId ?? bookingSnapshot?.bookingStatusId,
  });
  const pickupLabel = formatPickupLabel(payload, bookingSnapshot);
  const orderRef = payload?.orderTrackId || bookingId;
  const zoneDisplay =
    zoneLabel && zoneId != null
      ? `${zoneLabel} (#${zoneId})`
      : zoneLabel
        ? zoneLabel
        : zoneId != null
          ? `Zone #${zoneId}`
          : "Unknown zone";

  const returningShopCount = useMemo(
    () =>
      shops.filter(
        (shop) => !shop.isCurrentShop && shop.isReturningCustomerAtShop
      ).length,
    [shops]
  );

  // Cross-zone order history — every shop this customer has ever ordered
  // from, not just candidates in this zone. Lets the admin see the whole
  // track record (including shops outside this booking's zone) before picking.
  const customerShopHistory = Array.isArray(payload?.customerShopHistory)
    ? payload.customerShopHistory
    : [];
  const zoneShopIds = useMemo(
    () => new Set(shops.map((s) => Number(s.laundryShopId))),
    [shops]
  );

  // The shop that currently holds this order is always pinned to the very top
  // (rendered separately below), regardless of search/filter, so the admin can
  // see "who has it now" — and whether the customer is returning there — before
  // choosing a different shop.
  const currentShop = useMemo(
    () => shops.find((s) => s.isCurrentShop) || null,
    [shops]
  );

  const requiredServiceNames = (payload?.requiredServices || [])
    .map((sv) => sv.name)
    .filter(Boolean)
    .join(", ");
  const eligibleCount = shops.filter(
    (sh) =>
      !sh.isCurrentShop &&
      sh.offersAllServices !== false &&
      sh.ownerApproved !== false
  ).length;

  const isNearby = (shop) =>
    shop.distanceKm != null && Number(shop.distanceKm) <= NEARBY_KM;

  // Counts for the filter chips (candidates only — the current shop is pinned).
  const { nearbyCount, openCount } = useMemo(() => {
    const candidates = shops.filter((s) => !s.isCurrentShop);
    return {
      nearbyCount: candidates.filter(isNearby).length,
      openCount: candidates.filter((s) => s.isOpenNow).length,
    };
  }, [shops]);

  // The server already sends shops nearest-first; filtering keeps that order.
  const filteredShops = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return shops.filter((shop) => {
      if (shop.isCurrentShop) return false; // pinned separately at the top
      if (shopFilter === "nearby" && !isNearby(shop)) return false;
      if (shopFilter === "open" && !shop.isOpenNow) return false;
      if (returningOnly && !shop.isReturningCustomerAtShop) return false;
      if (!q) return true;
      const name = String(shop.shopName || "").toLowerCase();
      const id = String(shop.laundryShopId || "");
      return name.includes(q) || id.includes(q);
    });
  }, [shops, searchQuery, returningOnly, shopFilter]);

  useEffect(() => {
    if (!open) {
      setSelectedShopId(null);
      setSearchQuery("");
      setReturningOnly(false);
      setShopFilter("all");
    }
  }, [open]);

  useEffect(() => {
    if (
      selectedShopId &&
      !filteredShops.some((s) => s.laundryShopId === selectedShopId)
    ) {
      setSelectedShopId(null);
    }
  }, [filteredShops, selectedShopId]);

  const handleAssign = async () => {
    const target = shops.find((s) => s.laundryShopId === selectedShopId);
    if (
      target?.customerExcludedFromShop &&
      !window.confirm(
        `This customer is excluded from ${target.shopName} (bad experience). Assign anyway?`
      )
    ) {
      return;
    }
    if (!selectedShopId) {
      toast.error("Select a shop first.");
      return;
    }
    try {
      await assignShop({
        bookingId,
        laundryShopId: selectedShopId,
      }).unwrap();
      toast.success(
        isReassign ? "Order reassigned to shop." : "Order assigned to shop."
      );
      onSuccess?.();
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || "Failed to assign order.");
    }
  };

  const errorMessage =
    error?.data?.message ||
    "Could not load shops. Order may be out for pickup, completed, or invoice finalized.";

  const selectedShop = shops.find((s) => s.laundryShopId === selectedShopId);

  // Shared row renderer so the pinned "current shop" and every candidate in the
  // list render identically (same returning-customer badge + order counts).
  const renderShopRow = (shop) => {
    const selected = selectedShopId === shop.laundryShopId;
    // A shop that doesn't offer every service on the order can't take it
    // (the server refuses it too); older servers don't send the flag.
    const lacksServices = shop.offersAllServices === false;
    // New shop still in Onboarding requests (or rejected / blocked): the
    // server lists it but refuses the order.
    const notApproved = shop.ownerApproved === false;
    const disabled = shop.isCurrentShop || lacksServices || notApproved;
    const stat = customerShopStat({
      completed: shop.customerOrdersAtShop,
      total: shop.customerTotalOrdersAtShop,
      isReturning: shop.isReturningCustomerAtShop,
    });
    return (
      <button
        key={shop.laundryShopId}
        type="button"
        disabled={disabled}
        onClick={() => !disabled && setSelectedShopId(shop.laundryShopId)}
        style={{
          display: "flex",
          alignItems: "flex-start",
          gap: 10,
          padding: 12,
          borderRadius: "var(--r-lg)",
          border: selected ? "2px solid var(--accent)" : "1px solid var(--line)",
          background: selected ? "var(--accent-tint)" : "var(--surface)",
          cursor: disabled ? "not-allowed" : "pointer",
          opacity: disabled ? 0.7 : 1,
          textAlign: "left",
          width: "100%",
        }}
      >
        <input
          type="radio"
          checked={selected}
          disabled={disabled}
          readOnly
          tabIndex={-1}
          style={{ marginTop: 3 }}
        />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
            }}
          >
            <div style={{ fontSize: 15, fontWeight: 700, lineHeight: 1.3 }}>
              {shop.shopName || `Shop #${shop.laundryShopId}`}
              {shop.isCurrentShop ? " (current)" : ""}
            </div>
            <span style={{ display: "inline-flex", gap: 6 }}>
              {notApproved ? (
                <Badge tone="warning">
                  {/pending|approval/i.test(shop.ownerBlockReason || "")
                    ? "Awaiting approval"
                    : "Not approved"}
                </Badge>
              ) : null}
              {shop.customerExcludedFromShop ? <Badge tone="danger">Customer excluded</Badge> : null}
              {slotBadge(shop.slotCapacity)}
              <Badge tone={shop.isOpenNow ? "success" : "neutral"}>
                {shop.isOpenNow ? "Open" : "Closed"}
              </Badge>
            </span>
          </div>
          <div style={{ fontSize: 12.5, color: "var(--ink-2)", marginTop: 4, fontWeight: 600 }}>
            {formatDistanceKm(shop.distanceKm)
              ? `${formatDistanceKm(shop.distanceKm)} from pickup`
              : "Distance unavailable"}
            {shop.zoneName || zoneLabel ? ` · Zone: ${shop.zoneName || zoneLabel}` : ""}
          </div>
          <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 2 }}>
            {shopHoursLabel(shop)}
          </div>
          {notApproved || lacksServices ? (
            <div
              style={{
                fontSize: 12.5,
                color: "var(--danger-700)",
                marginTop: 4,
                fontWeight: 600,
              }}
            >
              {shop.cannotAssignReason ||
                `Doesn't offer ${(shop.missingServices || []).map((m) => m.name).join(", ")}`}
            </div>
          ) : null}
          {stat ? (
            <div style={{ marginTop: 6 }}>
              <Badge tone={stat.tone}>
                {stat.isReturning ? "Returning customer · " : ""}
                {stat.count} here
              </Badge>
            </div>
          ) : null}
        </div>
      </button>
    );
  };

  return (
    <Modal
      open={open && canUpdate}
      onClose={onClose}
      title={isReassign ? "Reassign shop" : "Assign shop"}
      size="md"
      secondaryLabel="Cancel"
      secondaryDisabled={isAssigning}
      primaryLabel={
        isAssigning
          ? isReassign
            ? "Reassigning…"
            : "Assigning…"
          : isReassign
            ? "Reassign shop"
            : "Assign shop"
      }
      onPrimary={handleAssign}
      primaryDisabled={
        isAssigning || !selectedShopId || (isLoading && !hasShopList)
      }
    >
      {isLoading && !hasShopList ? (
        <p style={{ margin: 0, textAlign: "center", color: "var(--muted)", padding: "28px 0" }}>
          Loading shops…
        </p>
      ) : null}

      {blockingError ? (
        <p style={{ margin: 0, color: "var(--danger)", padding: "12px 0" }}>
          {errorMessage}
        </p>
      ) : null}

      {refreshWarning ? (
        <div
          style={{
            marginBottom: 12,
            padding: "10px 12px",
            borderRadius: "var(--r-md)",
            background: "var(--warning-bg)",
            color: "var(--warning-700)",
            fontSize: 13,
          }}
        >
          {refreshWarning}
        </div>
      ) : null}

      {(!isLoading || hasShopList) && !blockingError ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {isReassign ? (
            <div
              style={{
                padding: "10px 12px",
                borderRadius: "var(--r-md)",
                background: "var(--warning-bg)",
                color: "var(--warning-700)",
                fontSize: 13,
              }}
            >
              Reassign only before the driver goes out for pickup. Card
              payments already collected stay on the order.
            </div>
          ) : null}

          <div
            style={{
              padding: 14,
              borderRadius: "var(--r-lg)",
              background: "var(--canvas)",
              border: "1px solid var(--line)",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: 16,
                flexWrap: "wrap",
              }}
            >
              <div>
                <div style={{ fontSize: 11, color: "var(--muted)", fontWeight: 600, letterSpacing: 0.4 }}>
                  ORDER
                </div>
                <div style={{ fontSize: 15, fontWeight: 700 }}>#{orderRef}</div>
                {pickupLabel ? (
                  <div style={{ fontSize: 13, color: "var(--ink-2)", marginTop: 2 }}>
                    Pickup {pickupLabel}
                  </div>
                ) : null}
              </div>
              <div>
                <div style={{ fontSize: 11, color: "var(--muted)", fontWeight: 600, letterSpacing: 0.4 }}>
                  ZONE
                </div>
                <div style={{ fontSize: 15, fontWeight: 700 }}>{zoneDisplay}</div>
                <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>
                  {shops.length} shop{shops.length === 1 ? "" : "s"} in this zone
                </div>
              </div>
            </div>
          </div>

          {payload?.currentLaundryShopId ? (
            <p style={{ margin: 0, fontSize: 13, color: "var(--ink-2)" }}>
              Currently assigned to shop #{payload.currentLaundryShopId}. Pick
              a different shop to reassign.
            </p>
          ) : null}

          <div
            style={{
              padding: 12,
              borderRadius: "var(--r-lg)",
              border: "1px solid var(--line)",
              background: "var(--surface)",
            }}
          >
            <div
              style={{
                fontSize: 11,
                color: "var(--muted)",
                fontWeight: 600,
                letterSpacing: 0.4,
                marginBottom: customerShopHistory.length ? 8 : 0,
              }}
            >
              CUSTOMER ORDER HISTORY
            </div>
            {customerShopHistory.length === 0 ? (
              <p style={{ margin: 0, fontSize: 13, color: "var(--muted)" }}>
                First-time customer — no prior orders at any shop yet.
              </p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {customerShopHistory.map((h) => {
                  const stat = customerShopStat({
                    completed: h.completedOrders,
                    total: h.totalOrders,
                    isReturning: h.isReturning,
                  });
                  return (
                    <div
                      key={h.shopId}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                        fontSize: 13,
                      }}
                    >
                      <span
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                          minWidth: 0,
                        }}
                      >
                        <strong>{h.shopName}</strong>
                        {h.isReturning ? (
                          <Badge tone="brand">Returning</Badge>
                        ) : null}
                        {!zoneShopIds.has(Number(h.shopId)) ? (
                          <span style={{ color: "var(--muted)" }}> · other zone</span>
                        ) : null}
                      </span>
                      <span
                        style={{ color: "var(--ink-2)", whiteSpace: "nowrap" }}
                      >
                        {stat ? stat.count : `${h.completedOrders} completed`}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {hasShopList ? (
            <div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {[
                  { key: "all", label: "All", count: shops.filter((s) => !s.isCurrentShop).length },
                  { key: "nearby", label: `Nearby (≤ ${NEARBY_KM} km)`, count: nearbyCount },
                  { key: "open", label: "Open now", count: openCount },
                ].map((f) => (
                  <Button
                    key={f.key}
                    size="sm"
                    variant={shopFilter === f.key ? "primary" : "secondary"}
                    onClick={() => setShopFilter(f.key)}
                    aria-pressed={shopFilter === f.key}
                  >
                    {f.label} ({f.count})
                  </Button>
                ))}
              </div>
              <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 6 }}>
                {payload?.pickupHasCoords === false
                  ? "Pickup location has no coordinates — distances unavailable."
                  : "Sorted nearest to the customer's pickup location first."}
              </div>
              {requiredServiceNames ? (
                <div style={{ fontSize: 12.5, color: "var(--ink-2)", marginTop: 4 }}>
                  Order services: <strong>{requiredServiceNames}</strong>. Only shops
                  offering all of them can take this order.
                  {eligibleCount === 0 ? (
                    <span style={{ color: "var(--danger-700)", fontWeight: 600 }}>
                      {" "}No shop in this zone offers all of them.
                    </span>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}

          {hasShopList ? (
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search shop name…"
              aria-label="Search shop name"
            />
          ) : null}

          {hasShopList ? (
            <label
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                fontSize: 13,
                color: "var(--ink-2)",
                cursor: returningShopCount ? "pointer" : "not-allowed",
                opacity: returningShopCount ? 1 : 0.55,
              }}
            >
              <input
                type="checkbox"
                checked={returningOnly}
                disabled={!returningShopCount}
                onChange={(e) => setReturningOnly(e.target.checked)}
              />
              Returning customers only
              {returningShopCount ? ` (${returningShopCount})` : ""}
            </label>
          ) : null}

          {shops.length === 0 ? (
            <div
              style={{
                padding: "10px 12px",
                borderRadius: "var(--r-md)",
                background: "var(--info-bg)",
                color: "var(--info-600)",
                fontSize: 13,
              }}
            >
              No active shops in this zone.
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {/* Pinned: the shop currently handling this order, always on top. */}
              {currentShop ? (
                <div>
                  <div
                    style={{
                      fontSize: 11,
                      color: "var(--muted)",
                      fontWeight: 600,
                      letterSpacing: 0.4,
                      marginBottom: 6,
                    }}
                  >
                    CURRENTLY ASSIGNED
                  </div>
                  {renderShopRow(currentShop)}
                </div>
              ) : null}

              <div>
                {currentShop ? (
                  <div
                    style={{
                      fontSize: 11,
                      color: "var(--muted)",
                      fontWeight: 600,
                      letterSpacing: 0.4,
                      marginBottom: 6,
                    }}
                  >
                    REASSIGN TO
                  </div>
                ) : null}
                {filteredShops.length === 0 ? (
                  <p style={{ margin: 0, color: "var(--muted)" }}>
                    {returningOnly
                      ? "No other shops where this customer is a returning customer."
                      : searchQuery.trim()
                        ? `No other shops match “${searchQuery.trim()}”.`
                        : shopFilter === "nearby"
                          ? `No shops within ${NEARBY_KM} km of the pickup.`
                          : shopFilter === "open"
                            ? "No shops are open right now."
                            : "No other shops in this zone to reassign to."}
                  </p>
                ) : (
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: 8,
                      maxHeight: 340,
                      overflowY: "auto",
                    }}
                  >
                    {filteredShops.map((shop) => renderShopRow(shop))}
                  </div>
                )}
              </div>
            </div>
          )}

          {selectedShop ? (
            <p style={{ margin: 0, fontSize: 13, color: "var(--ink-2)" }}>
              Selected: <strong>{selectedShop.shopName}</strong>
            </p>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}
