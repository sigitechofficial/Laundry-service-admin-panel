import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Badge, PageHeader } from "../../../design-system";
import { useGetLiveTrackingListQuery, useGetLiveTrackingQuery } from "../../../store/services/api";
import LiveTrackingMap from "./LiveTrackingMap";
import { formatUserPhone } from "../../../utilities/contactLinks";
import { lastSeenText, legText } from "./liveTrackingGeo";

/** Every driver heading to a pickup or a delivery, on one map. Refreshes every 10 s. */
export default function LiveTrackingPage() {
  const { data, isError, isFetching } = useGetLiveTrackingListQuery(undefined, { pollingInterval: 10000 });
  const [selectedId, setSelectedId] = useState(null);
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 5000);
    return () => clearInterval(t);
  }, []);

  const listItems = useMemo(() => data?.data?.items ?? [], [data]);
  // The list leaves out the road line; the selected order brings its own.
  const { data: detail } = useGetLiveTrackingQuery(selectedId, { skip: !selectedId, pollingInterval: 10000 });
  const items = useMemo(
    () =>
      listItems.map((i) =>
        i.bookingId === selectedId && detail?.data?.bookingId === selectedId ? { ...i, ...detail.data } : i
      ),
    [listItems, detail, selectedId]
  );
  const truncated = Boolean(data?.data?.truncated);
  const selected = items.find((i) => i.bookingId === selectedId) || null;
  const moving = items.filter((i) => i.started).length;

  return (
    <div style={{ display: "grid", gap: 20, minWidth: 0 }}>
      <PageHeader
        title="Live map"
        description="Drivers on their way to collect or deliver an order, and the address they are going to. Updates every 10 seconds. A van appears once the driver starts the trip and their phone sends a position."
      />

      {isError ? <p style={{ color: "#b3261e", margin: 0 }}>Could not load live tracking. It will retry.</p> : null}

      <div style={{ display: "grid", gap: 16, gridTemplateColumns: "minmax(260px, 340px) minmax(0, 1fr)", alignItems: "start" }}>
        <div style={{ display: "grid", gap: 8, maxHeight: 640, overflow: "auto" }}>
          <p style={{ margin: 0 }}>
            {items.length} order{items.length === 1 ? "" : "s"} · {moving} on the road
            {isFetching ? " · refreshing…" : ""}
          </p>
          {truncated ? <p style={{ margin: 0 }}>Showing the newest 200 orders.</p> : null}
          {items.length === 0 && !isError ? <p style={{ margin: 0 }}>No driver is on a pickup or delivery right now.</p> : null}
          {items.map((item) => (
            <button
              key={item.bookingId}
              type="button"
              onClick={() => setSelectedId(item.bookingId === selectedId ? null : item.bookingId)}
              style={{
                textAlign: "left",
                padding: 12,
                borderRadius: 10,
                border: `2px solid ${item.bookingId === selectedId ? "#f5b400" : "#e3e6ea"}`,
                background: "#fff",
                cursor: "pointer",
                display: "grid",
                gap: 4,
              }}
            >
              <span style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                <strong>#{item.orderTrackId || item.bookingId}</strong>
                <Badge tone={item.location && !item.location.stale ? "success" : item.started ? "warning" : "neutral"}>
                  {item.location ? lastSeenText(item.location.updatedAt) : item.started ? "no signal" : "not started"}
                </Badge>
              </span>
              <span>
                {item.driver?.name || "Driver"}
                {formatUserPhone(item.driver) ? ` · ${formatUserPhone(item.driver)}` : ""}
              </span>
              <span style={{ fontSize: 13, color: "#5f6670" }}>{legText(item)}</span>
              {item.destination?.addressLabel ? (
                <span style={{ fontSize: 13, color: "#5f6670" }}>{item.destination.addressLabel}</span>
              ) : null}
            </button>
          ))}
        </div>

        <div style={{ display: "grid", gap: 8, minWidth: 0 }}>
          <LiveTrackingMap items={items} selectedId={selectedId} onSelect={setSelectedId} height={640} />
          {selected ? (
            <p style={{ margin: 0 }}>
              <Link to={`/orders/details/${selected.bookingId}`}>Open order #{selected.orderTrackId || selected.bookingId}</Link>
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
