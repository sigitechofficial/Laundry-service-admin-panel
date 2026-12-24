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

/** How long it takes, for any length: "8 min", "1 h 20 min", "4 days". */
export function durationText(seconds) {
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `${minutes} min`;
  if (minutes >= 48 * 60) return `${Math.round(minutes / 1440)} days`;
  const m = minutes % 60;
  return m ? `${Math.floor(minutes / 60)} h ${m} min` : `${minutes / 60} h`;
}

/** Addresses saved with the town and postcode twice read once. */
export function tidyAddress(label) {
  const seen = new Set();
  return String(label || "")
    .split(",")
    .map((part) => part.trim())
    .filter((part) => {
      const key = part.toLowerCase();
      if (!part || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .join(", ");
}

/** The state the badge shows: live | stale (an old position) | waiting (none yet). */
export function signalOf(item) {
  if (!item?.location) return "waiting";
  return item.location.stale ? "stale" : "live";
}

export const initialsOf = (name) =>
  String(name || "Driver")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");

const stopsText = (n) => `${n} ${n === 1 ? "stop" : "stops"}`;

/**
 * Why a started trip's position comes from elsewhere, or what its customer is told while the
 * driver has other stops first (backend utils/driverRound.js). Null when there is nothing to add.
 * item.location.viaOrderTrackId: the driver is heading to that order first; their position is
 * read from it. item.location.viaBookingId alone: a copy the server gave this customer to watch.
 */
export function roundNote(item) {
  if (!item?.started) return null;
  const round = item.round;
  const told = round?.state === "waiting"
    ? `The customer is told ${stopsText(Math.max(1, Number(round.stopsBefore) || 1))} before theirs${round.window ? `, expected ${round.window}` : ""}${round.seesDriver ? ", and can watch the van" : ", without the van"}.`
    : "";
  const via = item.location?.viaOrderTrackId;
  if (via) {
    return `The driver is heading to another stop first (order ${via}). The position shown is from that trip.${told ? ` ${told}` : ""}`;
  }
  if (told) return `The driver has other stops first. ${told}`;
  if (round?.state === "next") return "This is the driver's next stop; they have not set off to it yet.";
  return null;
}
