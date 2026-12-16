// Geometry, ETA and marker pictures of the live tracking map: the same van, house pin and
// rules as the customer app, the driver app and the website. Keep them in step.

const EARTH_RADIUS_M = 6371000;
const rad = (deg) => (deg * Math.PI) / 180;

export const JDC_NAVY = "#031443";
export const JDC_BLUE = "#0278FE";

/**
 * { lat, lng } from a server's value, or null when there is no real place in it: an address
 * without a position comes as nulls, which Number() would turn into 0,0 in the Atlantic.
 */
export function validPoint(raw) {
  if (raw?.lat == null || raw?.lng == null || raw.lat === "" || raw.lng === "") return null;
  const lat = Number(raw.lat);
  const lng = Number(raw.lng);
  if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180) || (lat === 0 && lng === 0)) return null;
  return { lat, lng };
}

/** Great-circle distance in metres. */
export function distanceMeters(a, b) {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Compass bearing from a to b, 0-360. */
export function bearingDegrees(a, b) {
  const phi1 = rad(a.lat);
  const phi2 = rad(b.lat);
  const dLng = rad(b.lng - a.lng);
  const y = Math.sin(dLng) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLng);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export const lerpLatLng = (a, b, t) => ({
  lat: a.lat + (b.lat - a.lat) * t,
  lng: a.lng + (b.lng - a.lng) * t,
});

/** Heading t of the way from a to b along the shorter turn. */
export function lerpHeading(a, b, t) {
  const delta = ((((b - a) % 360) + 540) % 360) - 180;
  return (a + delta * t + 360) % 360;
}

export function easeInOut(t) {
  const x = Math.min(1, Math.max(0, t));
  return x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2;
}

/** How long the van takes between two fixes: about the time between updates. */
export const animationMsFor = (sinceLastFixMs) =>
  Math.min(3500, Math.max(600, sinceLastFixMs));

/**
 * The part of route still ahead of position. The whole route when position is more than
 * maxOffRouteM from it (the driver left it; a new one is coming).
 */
export function remainingRoute(route, position, maxOffRouteM = 150) {
  if (route.length < 2 || !position) return route;
  let best = 0;
  let bestDist = Infinity;
  route.forEach((point, i) => {
    const d = distanceMeters(point, position);
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  });
  if (bestDist > maxOffRouteM) return route;
  // Skip the closest point when the driver is already past it: the line never points back.
  let next = best;
  if (best + 1 < route.length) {
    const toNext = distanceMeters(position, route[best + 1]);
    if (toNext < distanceMeters(route[best], route[best + 1])) next = best + 1;
  }
  return [position, ...route.slice(next)];
}

export function pathLengthMeters(path) {
  let total = 0;
  for (let i = 1; i < path.length; i++) total += distanceMeters(path[i - 1], path[i]);
  return total;
}

/** The driver app's ETA scaled by how much of its route is left. */
export function scaledEtaSeconds({ routeEtaSeconds, routeMeters, remainingMeters }) {
  if (routeEtaSeconds <= 0 || routeMeters <= 0) return routeEtaSeconds;
  const share = Math.min(1, Math.max(0, remainingMeters / routeMeters));
  return Math.round(routeEtaSeconds * share);
}

export function etaTextFor(seconds) {
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/** UK units: "2.4 miles", "1 mile", under 0.1 mile in yards. */
export function distanceTextFor(meters) {
  const miles = meters / 1609.344;
  if (miles < 0.1) return `${Math.max(10, Math.round((meters * 1.0936) / 10) * 10)} yards`;
  const shown = miles.toFixed(1);
  return shown === "1.0" ? "1 mile" : `${shown} miles`;
}

/** Van seen from above, nose up, turned to heading. 68x68 so no corner is cut off. */
export function vanSvg(heading = 0) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="68" height="68" viewBox="-42.5 -42.5 85 85">
<defs><filter id="s" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.2"/></filter>
<clipPath id="r"><rect x="12.5" y="28" width="19" height="34.5" rx="5"/></clipPath></defs>
<g transform="rotate(${heading}) translate(-22 -36)">
<rect x="9" y="8.5" width="26" height="60" rx="10" fill="#000" opacity=".28" filter="url(#s)"/>
<rect x="9" y="6" width="26" height="60" rx="10" fill="#fff" stroke="${JDC_NAVY}" stroke-width="1.4"/>
<rect x="5.5" y="19" width="4" height="4.5" rx="1.6" fill="${JDC_NAVY}"/>
<rect x="34.5" y="19" width="4" height="4.5" rx="1.6" fill="${JDC_NAVY}"/>
<rect x="12" y="7.2" width="5" height="2.2" rx="1.1" fill="#FFD66B"/>
<rect x="27" y="7.2" width="5" height="2.2" rx="1.1" fill="#FFD66B"/>
<path d="M12.5 20Q22 13.5 31.5 20L30.5 25H13.5Z" fill="${JDC_NAVY}" opacity=".9"/>
<g clip-path="url(#r)"><rect x="12.5" y="28" width="19" height="34.5" fill="${JDC_NAVY}"/><rect x="20.2" y="28" width="3.6" height="34.5" fill="${JDC_BLUE}"/></g>
<circle cx="22" cy="45" r="7.4" fill="#fff"/>
<g fill="none" stroke="${JDC_NAVY}" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">
<path d="M20.4 41.8A1.6 1.6 0 1 1 22.73 43.23"/><path d="M22 43.6L26.6 47.6H17.4Z"/></g>
</g></svg>`;
}

/** Navy teardrop with a blue house; its tip is at (20, 49) of 40x52. */
export function housePinSvg() {
  const pin = "M20 49C16 38 4 27 4 18A16 16 0 0 1 36 18C36 27 24 38 20 49Z";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="52" viewBox="0 0 40 52">
<defs><filter id="s" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="1.9"/></filter></defs>
<path d="${pin}" transform="translate(0 1.5)" fill="#000" opacity=".25" filter="url(#s)"/>
<path d="${pin}" fill="${JDC_NAVY}"/><circle cx="20" cy="18" r="11" fill="#fff"/>
<path d="M20 11.5L26.5 17.5H24.6V23.5H21.6V19.8H18.4V23.5H15.4V17.5H13.5Z" fill="${JDC_BLUE}"/></svg>`;
}

export const svgUrl = (svg) =>
  `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
