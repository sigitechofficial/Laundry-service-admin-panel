/** The bell's own rules, without React, so they are tested. */

/** "Just now", "5 min ago", "3 h ago", then the date. */
export function alertAge(at, now = Date.now()) {
  const ms = new Date(at).getTime();
  if (!Number.isFinite(ms)) return "";
  const min = Math.floor((now - ms) / 60000);
  if (min < 1) return "Just now";
  if (min < 60) return `${min} min ago`;
  if (min < 1440) return `${Math.floor(min / 60)} h ago`;
  return new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function badgeText(unread) {
  const n = Number(unread) || 0;
  return n > 99 ? "99+" : n > 0 ? String(n) : "";
}

/**
 * Which alerts to announce on screen. A push may have shown an alert already, so what was announced is
 * remembered; the first list after opening the panel is not announced, the count says it.
 */
export function createAnnouncer() {
  let newest = null;
  const shown = new Set();
  return {
    /** @returns {boolean} false: it was shown already */
    claim(id) {
      const n = Number(id);
      if (!n) return true;
      if (shown.has(n)) return false;
      shown.add(n);
      return true;
    },
    fresh(alerts) {
      const list = Array.isArray(alerts) ? alerts : [];
      const top = list.reduce((m, a) => Math.max(m, Number(a.id) || 0), 0);
      const from = newest;
      newest = Math.max(newest ?? 0, top);
      if (from === null) return [];
      return list.filter((a) => a.id > from && !a.readAt && this.claim(a.id)).reverse();
    },
    reset() {
      newest = null;
      shown.clear();
    },
  };
}

export const announcer = createAnnouncer();
