import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { GoogleMap, MarkerF, PolylineF } from "@react-google-maps/api";
import { TbCurrentLocation } from "react-icons/tb";
import { MapsUnavailableNotice } from "../../../utilities/GoogleMapsProvider";
import { useGoogleMaps } from "../../../utilities/googleMapsConfig";
import { boundsPoints } from "./liveTrackingGeo";
import {
  JDC_BLUE,
  JDC_NAVY,
  animationMsFor,
  bearingDegrees,
  distanceMeters,
  easeInOut,
  housePinSvg,
  lerpHeading,
  lerpLatLng,
  remainingRoute,
  svgUrl,
  vanSvg,
} from "./trackingArt";
import styles from "./liveTracking.module.css";

const MAP_OPTIONS = {
  mapTypeControl: false,
  streetViewControl: false,
  fullscreenControl: true,
  zoomControl: true,
  cameraControl: false,
  clickableIcons: false,
  styles: [
    { featureType: "poi", elementType: "labels", stylers: [{ visibility: "off" }] },
    { featureType: "transit", elementType: "labels.icon", stylers: [{ visibility: "off" }] },
  ],
};
const DEFAULT_CENTER = { lat: 51.5072, lng: -0.1276 };
const MAP_SIZE = { width: "100%", height: "100%" };
const FIT_PADDING = { top: 76, left: 56, right: 72, bottom: 64 };

const icon = (svg, w, h, x, y) => ({
  url: svgUrl(svg),
  scaledSize: new window.google.maps.Size(w, h),
  anchor: new window.google.maps.Point(x, y),
});

/** Which way to draw the van: the phone's compass, else the road ahead, else as it was. */
function headingFor(fix, from, road) {
  // The server sends 0 when the phone gave no direction.
  if (fix.heading > 0) return fix.heading;
  if (from && distanceMeters(from, fix) >= 5) return bearingDegrees(from, fix);
  if (from) return from.heading;
  const ahead = remainingRoute(road, fix);
  const next = ahead[0] === fix ? ahead.find((p) => distanceMeters(fix, p) >= 5) : null;
  return next ? bearingDegrees(fix, next) : 0;
}

/** Glides the van from its last place to each new position instead of jumping there. */
function useGlide(fix, road) {
  const [shown, setShown] = useState(null);
  const shownRef = useRef(null);
  const lastAtRef = useRef(null);
  const roadRef = useRef(road);
  roadRef.current = road;
  const { lat, lng, heading, updatedAt } = fix || {};

  useEffect(() => {
    const put = (next) => {
      shownRef.current = next;
      setShown(next);
    };
    if (lat == null || lng == null) {
      put(null);
      return undefined;
    }
    const to = { lat, lng, heading };
    const from = shownRef.current;
    const now = performance.now();
    const sinceLast = lastAtRef.current == null ? 1000 : now - lastAtRef.current;
    lastAtRef.current = now;
    const end = { lat, lng, heading: headingFor(to, from, roadRef.current) };
    const moved = from ? distanceMeters(from, to) : Infinity;
    if (!from || moved > 1500 || moved < 0.5) {
      put(end);
      return undefined;
    }
    const duration = animationMsFor(sinceLast);
    let frame = requestAnimationFrame(function step(time) {
      const t = Math.min(1, Math.max(0, (time - now) / duration));
      const eased = easeInOut(t);
      put({
        ...lerpLatLng(from, end, eased),
        heading: lerpHeading(from.heading, end.heading, Math.min(1, eased * 1.6)),
      });
      if (t < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [lat, lng, heading, updatedAt]);

  return shown;
}

/**
 * The driver's van, the house it is going to and the road left between them, drawn as in the
 * customer and driver apps. The map fits itself when a place appears and when the van is about
 * to leave it, but not after the admin has moved the map; "Show driver and address" fits it again.
 * @param {{ item: object, road: {lat:number,lng:number}[] }} props
 */
export default function LiveTrackingMap({ item, road }) {
  const { isLoaded } = useGoogleMaps();
  // MarkerF / PolylineF (not Marker / Polyline): the class versions attach to a map instance
  // that React strict mode has already thrown away, so nothing shows in dev.
  const [map, setMap] = useState(null);
  const movedByHandRef = useRef(false);
  const van = useGlide(item.location, road);
  const ahead = useMemo(() => remainingRoute(road, van), [road, van]);
  const delivery = item.leg === "delivery";

  const itemRef = useRef(item);
  itemRef.current = item;
  const fit = useCallback(() => {
    if (!map) return;
    const points = boundsPoints(itemRef.current);
    if (!points.length) return;
    if (points.length === 1 || distanceMeters(points[0], points[1]) < 120) {
      map.setCenter(points[0]);
      map.setZoom(16);
      return;
    }
    const bounds = new window.google.maps.LatLngBounds();
    points.forEach((p) => bounds.extend(p));
    map.fitBounds(bounds, FIT_PADDING);
  }, [map]);

  // A place appeared or went. The map applies its own center/zoom just after it is ready: wait.
  const places = `${Boolean(item.location)}:${item.destination?.lat ?? ""}:${item.destination?.lng ?? ""}`;
  useEffect(() => {
    if (!map) return undefined;
    movedByHandRef.current = false;
    const t = setTimeout(fit, 0);
    return () => clearTimeout(t);
  }, [map, places, fit]);

  // Keep the van in sight, unless the admin is looking at something else.
  const { lat, lng } = item.location || {};
  useEffect(() => {
    if (!map || lat == null || movedByHandRef.current) return;
    const bounds = map.getBounds();
    if (bounds && !bounds.contains({ lat, lng })) fit();
  }, [map, lat, lng, fit]);

  // Whole steps of 3 degrees: smooth to look at, without a new picture every frame.
  const heading = van ? (Math.round(van.heading / 3) * 3) % 360 : 0;
  const vanIcon = useMemo(() => (map ? icon(vanSvg(heading), 68, 68, 34, 34) : undefined), [map, heading]);
  const houseIcon = useMemo(() => (map ? icon(housePinSvg(), 40, 52, 20, 49) : undefined), [map]);

  if (!isLoaded) return <MapsUnavailableNotice minHeight={360} />;

  const d = item.destination;
  return (
    <>
      <GoogleMap
        mapContainerStyle={MAP_SIZE}
        center={DEFAULT_CENTER}
        zoom={10}
        options={MAP_OPTIONS}
        onLoad={setMap}
        onUnmount={() => setMap(null)}
        onDragStart={() => {
          movedByHandRef.current = true;
        }}
      >
        {map && ahead.length > 1 ? (
          <>
            <PolylineF path={ahead} options={{ strokeColor: JDC_NAVY, strokeWeight: 9, zIndex: 1, clickable: false }} />
            <PolylineF path={ahead} options={{ strokeColor: JDC_BLUE, strokeWeight: 6, zIndex: 2, clickable: false }} />
          </>
        ) : null}
        {map && Number.isFinite(d?.lat) && Number.isFinite(d?.lng) ? (
          <MarkerF
            position={{ lat: d.lat, lng: d.lng }}
            icon={houseIcon}
            title={delivery ? "Delivery address" : "Collection address"}
            zIndex={5}
          />
        ) : null}
        {map && van ? (
          <MarkerF
            position={{ lat: van.lat, lng: van.lng }}
            icon={vanIcon}
            title={item.driver?.name || "Driver"}
            zIndex={10}
          />
        ) : null}
      </GoogleMap>
      {map ? (
        <button
          type="button"
          className={styles.recenter}
          onClick={() => {
            movedByHandRef.current = false;
            fit();
          }}
          title="Show driver and address"
          aria-label="Show driver and address"
        >
          <TbCurrentLocation size={20} aria-hidden />
        </button>
      ) : null}
    </>
  );
}
