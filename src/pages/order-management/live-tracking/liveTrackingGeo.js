/** Helpers for the admin live-tracking map (no Google Maps dependency, so they are testable). */

/** Google "encoded polyline" (precision 5) → [{ lat, lng }]. */
export function decodePolyline(encoded) {
  if (typeof encoded !== "string" || !encoded) return [];
  const points = [];
  let index = 0;
  let lat = 0;
  let lng = 0;
  while (index < encoded.length) {
    for (const axis of ["lat", "lng"]) {
      let result = 0;
      let shift = 0;
      let byte;
      do {
        if (index >= encoded.length) return points;
        byte = encoded.charCodeAt(index++) - 63;
        result |= (byte & 0x1f) << shift;
        shift += 5;
      } while (byte >= 0x20);
      const delta = result & 1 ? ~(result >> 1) : result >> 1;
      if (axis === "lat") lat += delta;
      else lng += delta;
    }
    points.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }
  return points;
}

/** "just now", "35 s ago", "4 min ago", "2 h ago", or "no signal yet". */
export function lastSeenText(updatedAt, now = Date.now()) {
  if (!updatedAt) return "no signal yet";
  const sec = Math.max(0, Math.round((now - updatedAt) / 1000));
  if (sec < 10) return "just now";
  if (sec < 60) return `${sec} s ago`;
  if (sec < 3600) return `${Math.round(sec / 60)} min ago`;
  return `${Math.round(sec / 3600)} h ago`;
}

/** Places the map should fit: driver fix and destination that have coordinates. */
export function boundsPoints(item) {
  const out = [];
  if (item?.location && Number.isFinite(item.location.lat) && Number.isFinite(item.location.lng)) {
    out.push({ lat: item.location.lat, lng: item.location.lng });
  }
  const d = item?.destination;
  if (d && Number.isFinite(d.lat) && Number.isFinite(d.lng)) out.push({ lat: d.lat, lng: d.lng });
  return out;
}

/** Short status words for a tracked order. */
export function legText(item) {
  if (!item) return "";
  const delivery = item.leg === "delivery";
  if (!item.started) return delivery ? "Delivery driver assigned, not started yet" : "Pickup driver assigned, not started yet";
  return delivery ? "On the way to deliver" : "On the way to collect";
}

export const MAP_COLORS = { driver: "#0b1f3a", pickup: "#1a73e8", delivery: "#188038", stale: "#8a8f98" };
