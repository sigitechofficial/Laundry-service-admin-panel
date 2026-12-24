import { useEffect, useMemo, useState } from "react";
import { TbAlertTriangle, TbBrandWhatsapp, TbInfoCircle, TbMap2, TbMapOff, TbPhone } from "react-icons/tb";
import { Button } from "../../../design-system";
import LinphoneCallButton from "../../../components/shared/LinphoneCallButton";
import { formatUserPhone, openTel, openWhatsApp } from "../../../utilities/contactLinks";
import { useGetLiveTrackingQuery } from "../../../store/services/api";
import { OdCard } from "../order-details/OrderDetailsChrome";
import LiveTrackingMap from "./LiveTrackingMap";
import { decodePolyline, durationText, initialsOf, lastSeenText, legText, roundNote, signalOf, tidyAddress } from "./liveTrackingGeo";
import { distanceTextFor, housePinSvg, pathLengthMeters, remainingRoute, scaledEtaSeconds, svgUrl, vanSvg } from "./trackingArt";
import styles from "./liveTracking.module.css";

const TRACKABLE = new Set([3, 4, 12, 13]);
const NO_ROAD = [];
const VAN_PICTURE = svgUrl(vanSvg(90));
const HOUSE_PICTURE = svgUrl(housePinSvg());

/** Time and distance left: the driver app's own figures, scaled to the road still ahead. */
function leftToGo(item, road) {
  const route = item?.route;
  if (!item?.started || !route) return { eta: "", distance: "", seconds: 0 };
  const total = Number(route.distanceMeters) || pathLengthMeters(road);
  const seconds = Number(route.etaSeconds) || 0;
  if (!(seconds > 0 && total > 0 && item.location && road.length > 1)) {
    return { eta: route.etaText || "", distance: route.distanceText || "", seconds };
  }
  const left = pathLengthMeters(remainingRoute(road, item.location));
  const secondsLeft = scaledEtaSeconds({ routeEtaSeconds: seconds, routeMeters: total, remainingMeters: left });
  return { eta: durationText(secondsLeft), distance: distanceTextFor(left), seconds: secondsLeft };
}

/** "14:20", with the day when it is not today. UK time, as the rest of the order page. */
function arrivalText(seconds, from) {
  const at = new Date(from + seconds * 1000);
  const fmt = (o) => new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", ...o });
  const day = fmt({ day: "numeric", month: "short" });
  const time = fmt({ hour: "2-digit", minute: "2-digit" }).format(at);
  return day.format(at) === day.format(new Date()) ? time : `${day.format(at)}, ${time}`;
}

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

  const item = data?.data?.enabled ? data.data : null;
  const encoded = item?.route?.encodedPolyline;
  const road = useMemo(() => (encoded ? decodePolyline(encoded) : NO_ROAD), [encoded]);

  if (!trackable) return null;
  const showMap = mapChoice ?? Boolean(item?.started);
  const delivery = item?.leg === "delivery";
  const signal = signalOf(item);
  const seen = item?.location ? lastSeenText(item.location.updatedAt) : "";
  const note = roundNote(item);

  return (
    <OdCard className={styles.card}>
      <div className={styles.head}>
        <div className={styles.headText}>
          <h3 className={styles.title}>Live tracking</h3>
          {item ? <p className={styles.subtitle}>{legText(item)}</p> : null}
        </div>
        {item ? (
          <div className={styles.headActions}>
            <span className={`${styles.signal} ${styles[signal]}`}>
              <span className={styles.dot} aria-hidden />
              {signal === "live" ? `Live · ${seen}` : signal === "stale" ? `Last seen ${seen}` : "No signal yet"}
            </span>
            <Button variant="secondary" size="sm" aria-expanded={showMap} onClick={() => setMapChoice(!showMap)}>
              {showMap ? <TbMapOff size={16} aria-hidden /> : <TbMap2 size={16} aria-hidden />}
              {showMap ? "Hide map" : "Show map"}
            </Button>
          </div>
        ) : null}
      </div>

      {item ? (
        <>
          {isError ? <p className={styles.notice}><TbAlertTriangle size={18} aria-hidden />Could not refresh the driver location. It will retry.</p> : null}
          {note ? (
            <p className={`${styles.notice} ${styles.info}`}>
              <TbInfoCircle size={18} aria-hidden />
              {note}
            </p>
          ) : null}
          {item.started && signal === "stale" ? (
            <p className={styles.notice}>
              <TbAlertTriangle size={18} aria-hidden />
              {`The driver's phone last sent its position ${seen}. The place, time and distance shown are from then.`}
            </p>
          ) : null}
          {/* Another stop first explains an empty position; otherwise it is the phone. */}
          {item.started && signal === "waiting" && !note ? (
            <p className={styles.notice}>
              <TbAlertTriangle size={18} aria-hidden />
              The driver has started, but their phone has not sent a position yet.
            </p>
          ) : null}
          <div className={`${styles.body} ${showMap ? styles.withMap : ""}`}>
            {showMap ? (
              <div className={styles.map}>
                <LiveTrackingMap item={item} road={road} />
              </div>
            ) : null}
            <div className={styles.panel}>
              <Driver driver={item.driver} />
              <Progress item={item} road={road} delivery={delivery} seen={seen} signal={signal} />
            </div>
          </div>
        </>
      ) : (
        <p className={styles.empty}>
          {isError ? "Could not load the driver location. It will retry." : "Loading the driver location…"}
        </p>
      )}
    </OdCard>
  );
}

function Driver({ driver }) {
  const phone = formatUserPhone(driver);
  const tel = String(phone || "").replace(/[^+\d]/g, "");
  return (
    <section className={styles.block} aria-label="Driver">
      <div className={styles.driver}>
        <span className={styles.avatar} aria-hidden>
          {initialsOf(driver?.name)}
        </span>
        <div className={styles.driverText}>
          <p className={styles.driverName}>{driver?.name || "Driver"}</p>
          <p className={styles.driverPhone}>{phone || "No phone number on file"}</p>
        </div>
      </div>
      {tel ? (
        <div className={styles.contact}>
          <Button variant="secondary" size="sm" onClick={() => openTel(tel)}>
            <TbPhone size={16} aria-hidden />
            Call
          </Button>
          <Button variant="secondary" size="sm" onClick={() => openWhatsApp(tel.replace(/\D/g, ""))}>
            <TbBrandWhatsapp size={17} aria-hidden />
            WhatsApp
          </Button>
          <LinphoneCallButton phone={tel} />
        </div>
      ) : null}
    </section>
  );
}

function Progress({ item, road, delivery, seen, signal }) {
  const { eta, distance, seconds } = leftToGo(item, road);
  // A postcode never breaks over two lines.
  const address = tidyAddress(item.destination?.addressLabel).replace(/([A-Z]{1,2}\d[A-Z\d]?) (\d[A-Z]{2})\b/g, "$1\u00a0$2");
  return (
    <section className={styles.block} aria-label="Trip">
      {eta || distance ? (
        <dl className={styles.figures}>
          {eta ? (
            <div>
              <dt>Time left</dt>
              <dd>{eta}</dd>
            </div>
          ) : null}
          {distance ? (
            <div>
              <dt>Distance left</dt>
              <dd>{distance}</dd>
            </div>
          ) : null}
          {seconds > 0 && signal === "live" ? (
            <div>
              <dt>Arrives about</dt>
              <dd>{arrivalText(seconds, Date.now())}</dd>
            </div>
          ) : null}
        </dl>
      ) : null}
      <ol className={styles.trip}>
        <li>
          <img src={VAN_PICTURE} alt="" className={styles.van} />
          <div>
            <p className={styles.label}>Driver</p>
            <p className={styles.value}>
              {item.location ? `Position updated ${seen}` : item.started ? "Waiting for a position" : "Not started yet"}
            </p>
          </div>
        </li>
        <li>
          <img src={HOUSE_PICTURE} alt="" className={styles.house} />
          <div>
            <p className={styles.label}>{delivery ? "Delivering to" : "Collecting from"}</p>
            <p className={styles.value}>{address || "Address not on file"}</p>
          </div>
        </li>
      </ol>
    </section>
  );
}
