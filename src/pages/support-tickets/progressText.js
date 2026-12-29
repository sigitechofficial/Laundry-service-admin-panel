/** Words and small rules for "who is waiting" on a support ticket. No React here, so it is unit tested. */

/** 5400000 → "1 h 30 min"; days once it is over two of them. */
export function duration(ms) {
  const mins = Math.max(0, Math.round(Number(ms) / 60000) || 0);
  if (mins < 1) return "0 min";
  if (mins < 60) return `${mins} min`;
  const hours = Math.floor(mins / 60);
  if (hours < 48) return mins % 60 ? `${hours} h ${mins % 60} min` : `${hours} h`;
  const days = Math.floor(hours / 24);
  return hours % 24 ? `${days} days ${hours % 24} h` : `${days} days`;
}

export const CLOCK_TONE = { overdue: "danger", soon: "warning", ok: "info", none: "neutral" };

/** "Late by 2 h", "Reply within 3 h"; null when nobody is waiting for support. */
export function clockText(clock, now = Date.now()) {
  if (!clock || clock.state === "none" || !clock.dueAt) return null;
  const left = new Date(clock.dueAt).getTime() - now;
  return left < 0 ? `Late by ${duration(-left)}` : `Reply within ${duration(left)}`;
}

/** Shares of the bar on the "Time so far" card; sides with no time are left out. */
export function timeShares(spent) {
  const total = Number(spent?.total) || 0;
  return [
    { key: "support", label: "With support", ms: Number(spent?.support) || 0 },
    { key: "customer", label: "Waiting for the customer", ms: Number(spent?.customer) || 0 },
    { key: "shop", label: "Waiting for the shop", ms: Number(spent?.shop) || 0 },
  ]
    .filter((p) => p.ms >= 60000)
    .map((p) => ({ ...p, percent: total ? (p.ms / total) * 100 : 0 }));
}

/** Ready-made replies that fit this ticket and tab. */
export function templatesFor(templates, ticket, channel) {
  const raisedBy = ticket?.raisedBy === "shop" ? "shop" : "customer";
  return (Array.isArray(templates) ? templates : []).filter(
    (t) =>
      t.channel === channel &&
      (!t.raisedBy || t.raisedBy === raisedBy) &&
      (!t.groups || t.groups.includes(ticket?.category?.group)) &&
      // Nothing to fill the order number with: leave out replies that name one.
      (!/\{order\}/.test(t.body) || ticket?.panel?.order?.orderTrackId)
  );
}

/** Fills {name} and {order}. Without a first name, "Hi {name}," becomes "Hi,". */
export function fillTemplate(template, ticket) {
  const full = ticket?.raisedBy === "shop" ? ticket?.raisedByStaff?.name : ticket?.panel?.customer?.name;
  const first = String(full || "").trim().split(/\s+/)[0] || "";
  return String(template?.body || "")
    .replace(/ ?\{name\}/g, first ? ` ${first}` : "")
    .replace(/\{order\}/g, ticket?.panel?.order?.orderTrackId || "")
    .trim();
}

/** 0.4 → "24 min", 5.2 → "5 h 12 min" */
export function hoursText(hours) {
  return hours == null ? "—" : duration(Number(hours) * 3600000);
}
