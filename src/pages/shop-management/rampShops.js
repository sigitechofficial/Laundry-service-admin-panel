/** New-shop ramp: which list the All Shops page shows, and filtering the ramp list. */

export const SHOP_LIST_VIEWS = [
  { value: "", label: "All shops" },
  { value: "ramp", label: "New-shop ramp: all" },
  { value: "ramp-left", label: "New-shop ramp: orders left" },
  { value: "ramp-done", label: "New-shop ramp: finished" },
];

export const isRampView = (view) => String(view || "").startsWith("ramp");

/** How each ramp order's laundry share is split (as on Runtime checks → New-shop ramp). */
export const RAMP_STEP_SPLIT = {
  1: "100% admin",
  2: "50 / 50",
  3: "100% shop",
};

export function rampNextText(shop) {
  if (shop?.finished) return "Done: zone commission now";
  return `Next: ${RAMP_STEP_SPLIT[(Number(shop?.ordersTaken) || 0) + 1]}`;
}

/**
 * @param {Array} shops from GET admin/revenueRampPolicy/shops
 * @param {{ view?: string, search?: string, zoneId?: string|number }} f
 */
export function filterRampShops(shops, { view = "ramp", search = "", zoneId = "" } = {}) {
  const q = String(search || "").trim().toLowerCase();
  return (shops || []).filter((s) => {
    if (view === "ramp-left" && s.finished) return false;
    if (view === "ramp-done" && !s.finished) return false;
    if (zoneId !== "" && zoneId != null && String(s.zoneId ?? "") !== String(zoneId)) return false;
    if (q) {
      const hay = [s.shopName, s.zoneName, ...(s.orders || []).map((o) => o.orderTrackId)]
        .filter(Boolean).join(" ").toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}
