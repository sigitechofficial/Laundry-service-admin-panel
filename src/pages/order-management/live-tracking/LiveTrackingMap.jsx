import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { GoogleMap, MarkerF, PolylineF } from "@react-google-maps/api";
import { MapsUnavailableNotice } from "../../../utilities/GoogleMapsProvider";
import { useGoogleMaps } from "../../../utilities/googleMapsConfig";
import { MAP_COLORS, boundsPoints, decodePolyline } from "./liveTrackingGeo";

const MAP_OPTIONS = {
  mapTypeControl: false,
  streetViewControl: false,
  fullscreenControl: true,
  zoomControl: true,
  styles: [{ featureType: "poi", elementType: "labels", stylers: [{ visibility: "off" }] }],
};
const DEFAULT_CENTER = { lat: 51.5072, lng: -0.1276 };

const svgIcon = (svg, size, anchor) => ({
  url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`,
  scaledSize: new window.google.maps.Size(size, size),
  anchor: new window.google.maps.Point(anchor, anchor),
});

function driverIcon(stale, selected) {
  const fill = stale ? MAP_COLORS.stale : MAP_COLORS.driver;
  const ring = selected ? "#f5b400" : "#ffffff";
  return svgIcon(
    `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40"><circle cx="20" cy="20" r="17" fill="${fill}" stroke="${ring}" stroke-width="3"/><path d="M9 24v-6l3-5h11l3 5h3v6h-2a3 3 0 0 1-6 0h-6a3 3 0 0 1-6 0zm4-6h9l-2-3h-5z" fill="#fff"/></svg>`,
    40,
    20
  );
}

function destinationIcon(leg, selected) {
  const fill = leg === "delivery" ? MAP_COLORS.delivery : MAP_COLORS.pickup;
  const ring = selected ? "#f5b400" : "#ffffff";
  return svgIcon(
    `<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 36 36"><circle cx="18" cy="18" r="15" fill="${fill}" stroke="${ring}" stroke-width="3"/><path d="M10 18l8-7 8 7h-2v7h-4v-5h-4v5h-4v-7z" fill="#fff"/></svg>`,
    36,
    18
  );
}

/**
 * Driver vans and the houses they are going to. `items` come from /admin/live-tracking.
 * The map fits itself when the set of visible places changes, never on each position update,
 * so the admin can zoom and pan while the vans move.
 * @param {{ items: object[], selectedId?: number|null, onSelect?: (id:number)=>void, height?: number }} props
 */
export default function LiveTrackingMap({ items, selectedId = null, onSelect, height = 420 }) {
  const { isLoaded } = useGoogleMaps();
  const fitKeyRef = useRef("");
  // MarkerF / PolylineF (not Marker / Polyline): the class versions attach to a map instance
  // that React strict mode has already thrown away, so nothing shows in dev.
  const [map, setMap] = useState(null);
  const mapRef = useRef(null);
  mapRef.current = map;

  const fitKey = useMemo(
    () =>
      items
        .map((i) => `${i.bookingId}:${i.location ? "d" : "-"}:${i.destination?.lat != null ? "h" : "-"}`)
        .sort()
        .join("|"),
    [items]
  );

  const itemsRef = useRef(items);
  itemsRef.current = items;

  const fit = useCallback(() => {
    const live = mapRef.current;
    if (!live || !window.google) return;
    const points = itemsRef.current.flatMap(boundsPoints);
    if (points.length === 0) return;
    const bounds = new window.google.maps.LatLngBounds();
    points.forEach((p) => bounds.extend(p));
    if (points.length === 1) {
      live.setCenter(points[0]);
      live.setZoom(15);
    } else {
      live.fitBounds(bounds, 48);
    }
  }, []);

  useEffect(() => {
    if (!map || fitKeyRef.current === fitKey) return;
    fitKeyRef.current = fitKey;
    // The map applies its own center/zoom props just after it is ready: fit once that is done.
    setTimeout(fit, 0);
  }, [map, fitKey, fit]);

  if (!isLoaded) return <MapsUnavailableNotice minHeight={height} />;

  return (
    <GoogleMap
      mapContainerStyle={{ width: "100%", height, borderRadius: 10 }}
      center={DEFAULT_CENTER}
      zoom={10}
      options={MAP_OPTIONS}
      onLoad={setMap}
      onUnmount={() => {
        fitKeyRef.current = "";
        setMap(null);
      }}
    >
      {(map ? items : []).map((item) => {
        const selected = item.bookingId === selectedId;
        const road = selected || items.length === 1 ? decodePolyline(item.route?.encodedPolyline) : [];
        const d = item.destination;
        return (
          <span key={item.bookingId}>
            {road.length > 1 ? (
              <PolylineF
                path={road}
                options={{ strokeColor: MAP_COLORS.pickup, strokeOpacity: 0.85, strokeWeight: 5, clickable: false }}
              />
            ) : null}
            {d && Number.isFinite(d.lat) && Number.isFinite(d.lng) ? (
              <MarkerF
                position={{ lat: d.lat, lng: d.lng }}
                icon={destinationIcon(item.leg, selected)}
                title={`#${item.orderTrackId || item.bookingId} ${item.leg === "delivery" ? "delivery" : "pickup"} address`}
                onClick={() => onSelect?.(item.bookingId)}
                zIndex={selected ? 20 : 5}
              />
            ) : null}
            {item.location ? (
              <MarkerF
                position={{ lat: item.location.lat, lng: item.location.lng }}
                icon={driverIcon(item.location.stale, selected)}
                title={`${item.driver?.name || "Driver"} · #${item.orderTrackId || item.bookingId}`}
                onClick={() => onSelect?.(item.bookingId)}
                zIndex={selected ? 30 : 10}
              />
            ) : null}
          </span>
        );
      })}
    </GoogleMap>
  );
}
