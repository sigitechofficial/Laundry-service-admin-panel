import { useEffect, useState } from "react";
import { Badge } from "../../../design-system";
import { Button } from "../../../design-system";
import LinphoneCallButton from "../../../components/shared/LinphoneCallButton";
import { formatUserPhone, openTel, openWhatsApp } from "../../../utilities/contactLinks";
import { useGetLiveTrackingQuery } from "../../../store/services/api";
import { OdCard } from "../order-details/OrderDetailsChrome";
import LiveTrackingMap from "./LiveTrackingMap";
import { MAP_COLORS, lastSeenText, legText } from "./liveTrackingGeo";

const TRACKABLE = new Set([3, 4, 12, 13]);

/**
 * "Live tracking" card on the order page, while a driver is assigned for pickup or delivery.
 * The map is open while the driver is on the road; before that it opens with "Show map".
 */
export default function LiveTrackingCard({ bookingId, bookingStatusId }) {
  const trackable = TRACKABLE.has(Number(bookingStatusId));
  const { data, isError } = useGetLiveTrackingQuery(bookingId, {
    skip: !trackable || !bookingId,
    pollingInterval: 10000,
  });
  const [, tick] = useState(0);
  const [mapChoice, setMapChoice] = useState(null);
  useEffect(() => {
    if (!trackable) return undefined;
    const t = setInterval(() => tick((n) => n + 1), 5000);
    return () => clearInterval(t);
  }, [trackable]);

  if (!trackable) return null;
  const item = data?.data?.enabled ? data.data : null;
  const showMap = mapChoice ?? Boolean(item?.started);
  const driverPhone = formatUserPhone(item?.driver);
  const driverTel = String(driverPhone).replace(/[^+\d]/g, "");
  const eta = item?.route?.etaText;
  const distance = item?.route?.distanceText;

  return (
    <OdCard>
      <div style={{ padding: 16, display: "grid", gap: 12 }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", justifyContent: "space-between" }}>
          <h3 style={{ margin: 0, fontSize: 15 }}>Live tracking</h3>
          {item ? (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
              <Badge tone={item.location && !item.location.stale ? "success" : "warning"}>
                {item.location ? `Updated ${lastSeenText(item.location.updatedAt)}` : "No signal yet"}
              </Badge>
              <Button variant="secondary" aria-expanded={showMap} onClick={() => setMapChoice(!showMap)}>
                {showMap ? "Hide map" : "Show map"}
              </Button>
            </div>
          ) : null}
        </div>

        {isError ? (
          <p style={{ margin: 0, color: "#b3261e" }}>Could not load the driver location. It will retry.</p>
        ) : !item ? (
          <p style={{ margin: 0 }}>Loading…</p>
        ) : (
          <>
            <p style={{ margin: 0 }}>
              <strong>{item.driver?.name || "Driver"}</strong> — {legText(item)}
              {item.started && eta ? ` · ${eta}${distance ? ` (${distance})` : ""} away` : ""}
            </p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
              <span>
                Driver number: <strong>{driverPhone || "not on file"}</strong>
              </span>
              {driverTel ? (
                <>
                  <Button variant="secondary" onClick={() => openTel(driverTel)}>
                    Call
                  </Button>
                  <LinphoneCallButton phone={driverTel} />
                  <Button variant="secondary" onClick={() => openWhatsApp(driverTel.replace(/\D/g, ""))}>
                    WhatsApp
                  </Button>
                </>
              ) : null}
            </div>
            {item.destination?.addressLabel ? (
              <p style={{ margin: 0, color: MAP_COLORS.stale }}>
                {item.leg === "delivery" ? "Delivering to" : "Collecting from"}: {item.destination.addressLabel}
              </p>
            ) : null}
            {item.started && !item.location ? (
              <p style={{ margin: 0, color: MAP_COLORS.stale }}>
                The driver has started but their phone has not sent a position yet.
              </p>
            ) : null}
            {showMap ? <LiveTrackingMap items={[item]} selectedId={item.bookingId} height={360} /> : null}
          </>
        )}
      </div>
    </OdCard>
  );
}
