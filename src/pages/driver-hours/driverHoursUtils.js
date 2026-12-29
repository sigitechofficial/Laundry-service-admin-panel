/** Driver hours: text, times on the shop's clock and the CSV (pure, tested). */

const DEFAULT_ZONE = "Europe/London";

/** 7512 → "2h 05m 12s"; 42 → "42s". */
export function duration(seconds) {
  if (seconds == null || !Number.isFinite(Number(seconds))) return "—";
  const s = Math.max(0, Math.round(Number(seconds)));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rest = String(s % 60).padStart(2, "0");
  if (h) return `${h}h ${String(m).padStart(2, "0")}m ${rest}s`;
  return m ? `${m}m ${rest}s` : `${s}s`;
}

/** Hours as a number for a payroll sheet: 5400 → "1.50". */
export const decimalHours = (seconds) => (Math.max(0, Number(seconds) || 0) / 3600).toFixed(2);

const parts = (date, timeZone) =>
  Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: timeZone || DEFAULT_ZONE, hourCycle: "h23",
      year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
    }).formatToParts(date).map((p) => [p.type, p.value])
  );

export function clock(iso, timeZone) {
  if (!iso) return "—";
  const p = parts(new Date(iso), timeZone);
  return `${p.hour}:${p.minute}:${p.second}`;
}

export function dayLabel(date) {
  return new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })
    .format(new Date(`${date}T00:00:00Z`));
}

/** For <input type="datetime-local" step="1">, on the shop's clock. */
export function toLocalInput(iso, timeZone) {
  if (!iso) return "";
  const p = parts(new Date(iso), timeZone);
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}`;
}

/** What was typed on the shop's clock, as a moment ("" when it is no time). */
export function fromLocalInput(value, timeZone) {
  const wall = Date.parse(`${value}Z`);
  if (!value || Number.isNaN(wall)) return "";
  const offset = (at) => Date.parse(`${toLocalInput(new Date(at).toISOString(), timeZone)}Z`) - at;
  const first = wall - offset(wall);
  // Once more: the clock may change between the guess and the real moment.
  return new Date(wall - offset(first)).toISOString();
}

export const today = (timeZone = DEFAULT_ZONE, now = Date.now()) => toLocalInput(new Date(now).toISOString(), timeZone).slice(0, 10);

const shift = (date, days) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);

export const RANGES = [
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "week", label: "Last 7 days" },
  { value: "month", label: "This month" },
  { value: "last_month", label: "Last month" },
  { value: "custom", label: "Custom" },
];

export function rangeFor(kind, now = Date.now()) {
  const t = today(DEFAULT_ZONE, now);
  if (kind === "today") return { from: t, to: t };
  if (kind === "yesterday") return { from: shift(t, -1), to: shift(t, -1) };
  if (kind === "week") return { from: shift(t, -6), to: t };
  if (kind === "last_month") {
    const to = shift(`${t.slice(0, 7)}-01`, -1);
    return { from: `${to.slice(0, 7)}-01`, to };
  }
  return { from: `${t.slice(0, 7)}-01`, to: t };
}

/** The days of a report's filter, for opening one driver with the same period. */
export function rangeOfReport({ period, startDate, endDate }, now = Date.now()) {
  const t = today(DEFAULT_ZONE, now);
  if (period === "custom") return { from: startDate || endDate || t, to: endDate || t };
  if (period === "all") return { from: shift(t, -365), to: t };
  return rangeFor(period === "this_week" ? "week" : period === "today" ? "today" : "month", now);
}

const OUTCOMES = {
  running: { label: "On the way now", tone: "info" },
  completed: { label: "Completed", tone: "success" },
  failed: { label: "Failed attempt", tone: "danger" },
  cancelled: { label: "Order cancelled", tone: "danger" },
  reassigned: { label: "Given to another driver", tone: "warning" },
  stopped: { label: "Stopped", tone: "warning" },
  not_finished: { label: "Never finished", tone: "warning" },
};
export const outcomeInfo = (outcome) => OUTCOMES[outcome] || { label: outcome || "—", tone: "neutral" };

const CHECKS = {
  no_start: "The driver never tapped “I’m on the way”, so no time is counted.",
  still_open: "Still open, with nothing tapped for over 2 hours. That part is not counted.",
  long_gap: "Nothing tapped for over 2 hours. That part is not counted.",
  not_finished: "Nobody finished this trip. The time after the last tap is not counted.",
};
export const checkText = (check) => CHECKS[check] || null;

/** Where the paid time went, longest list first in the order a day runs. Only what is not zero. */
export function timeParts(breakdown) {
  return [
    ["jobDrivingSeconds", "Driving to and from customers", "#2c3ba0"],
    ["atCustomerSeconds", "At customers", "#1e8e5a"],
    ["otherDrivingSeconds", "Driving back and between jobs", "#7c8fe0"],
    ["atShopSeconds", "Waiting at the shop", "#c88a12"],
    ["stoppedSeconds", "Stopped somewhere else", "#c0392b"],
    ["unknownSeconds", "No location", "#a4adbd"],
  ].map(([key, label, color]) => ({ key, label, color, seconds: breakdown?.[key] || 0 })).filter((p) => p.seconds > 0);
}

/** "12m 00s longer than Google's 20m 00s"; null when it is not known. */
export function extraText(trip) {
  if (trip?.extraSeconds == null) return null;
  const base = `Google’s ${duration(trip.expectedSeconds)}`;
  if (Math.abs(trip.extraSeconds) < 60) return `as long as ${base}`;
  return trip.extraSeconds > 0 ? `${duration(trip.extraSeconds)} longer than ${base}` : `${duration(-trip.extraSeconds)} shorter than ${base}`;
}

const PLACES = { shop: "At the shop", customer: "At another customer" };
export const placeText = (stop) => PLACES[stop.place] || "Stopped";
export const mapLink = (stop) => `https://www.google.com/maps/search/?api=1&query=${stop.lat},${stop.lng}`;
export const milesText = (metres) => `${((Number(metres) || 0) / 1609.344).toFixed(1)} miles`;
const stopSeconds = (trip) => (trip.stops || []).filter((s) => s.place === "elsewhere").reduce((n, s) => n + s.seconds, 0);

/** The steps of a trip that are known, with the time each took. */
export function tripSteps(trip) {
  return [
    { label: "Drive to customer", seconds: trip.toCustomerSeconds },
    { label: "At the customer", seconds: trip.atCustomerSeconds },
    trip.leg === "pickup" ? { label: "Back to the shop", seconds: trip.toShopSeconds } : null,
  ].filter((s) => s && s.seconds != null);
}

export function tripRows(data) {
  return (data?.days || []).flatMap((day) => day.trips.map((trip) => ({ ...trip, date: day.date })));
}

/** One line per day for payroll. Trips can overlap, so they must not be added up. */
export const DAY_COLUMNS = [
  { header: "Date", key: "date" },
  { header: "First start", value: (d) => clock(d.firstStartAt, d.timeZone) },
  { header: "Last finish", value: (d) => clock(d.lastFinishAt, d.timeZone) },
  { header: "Paid time", value: (d) => duration(d.paidSeconds) },
  { header: "Paid time (hours)", value: (d) => decimalHours(d.paidSeconds) },
  { header: "Break (hours)", value: (d) => decimalHours(d.breakSeconds) },
  { header: "Time on jobs", value: (d) => duration(d.workedSeconds) },
  { header: "Time on jobs (hours)", value: (d) => decimalHours(d.workedSeconds) },
  { header: "First start to last finish (hours)", value: (d) => decimalHours(d.spanSeconds) },
  { header: "To check (hours)", value: (d) => decimalHours(d.unconfirmedSeconds) },
  { header: "Waiting at the shop (hours)", value: (d) => decimalHours(d.breakdown?.atShopSeconds) },
  { header: "Stopped somewhere else (hours)", value: (d) => decimalHours(d.breakdown?.stoppedSeconds) },
  { header: "No location (hours)", value: (d) => decimalHours(d.breakdown?.unknownSeconds) },
  { header: "Miles", value: (d) => ((Number(d.metres) || 0) / 1609.344).toFixed(1) },
  { header: "Trips", value: (d) => d.trips.length },
];

export const tripColumns = (timeZone) => [
  { header: "Date", key: "date" },
  { header: "Order", value: (t) => t.orderTrackId || t.bookingId },
  { header: "Job", value: (t) => (t.leg === "delivery" ? "Delivery" : "Pickup") },
  { header: "Result", value: (t) => outcomeInfo(t.outcome).label },
  { header: "On the way", value: (t) => clock(t.startedAt, timeZone) },
  { header: "Arrived", value: (t) => clock(t.arrivedAt, timeZone) },
  { header: "Collected / handed over", value: (t) => clock(t.customerDoneAt, timeZone) },
  { header: "Finished", value: (t) => clock(t.endedAt, timeZone) },
  { header: "Trip time", value: (t) => duration(t.seconds) },
  { header: "Google’s driving time", value: (t) => (t.expectedSeconds ? duration(t.expectedSeconds) : "") },
  { header: "Longer than Google (minutes)", value: (t) => (t.extraSeconds == null ? "" : (t.extraSeconds / 60).toFixed(1)) },
  { header: "Stopped on the way", value: (t) => (stopSeconds(t) ? duration(stopSeconds(t)) : "") },
  { header: "Not counted", value: (t) => (t.unconfirmedSeconds ? duration(t.unconfirmedSeconds) : "") },
  { header: "At the same time as another order", value: (t) => (t.sharedWithOthers ? "Yes" : "") },
  { header: "Corrected", value: (t) => (t.corrected ? t.correction?.reason || "Yes" : "") },
];

/** What the shop and the admin can do with a running shift. */
export const ACTIONS = {
  start: { label: "Start shift", done: "Shift started.", variant: "primary", about: "Paid time begins now. The driver gets a notification." },
  pause: { label: "Pause", done: "Shift paused.", variant: "secondary", about: "The break begins now and is not paid. The driver gets a notification." },
  resume: { label: "Resume", done: "Shift resumed.", variant: "primary", about: "The break ends now and paid time goes on. The driver gets a notification." },
  end: { label: "End shift", done: "Shift ended.", variant: "danger", about: "The driver gets a notification with the paid time." },
};

export function shiftState(live) {
  if (!live) return { key: "off", title: "Not on a shift", actions: ["start"] };
  return live.onBreakSince
    ? { key: "break", title: "On a break", actions: ["resume", "end"] }
    : { key: "on", title: "On a shift", actions: ["pause", "end"] };
}

/** "14:05" */
export const shortTime = (iso, timeZone) => clock(iso, timeZone).slice(0, 5);

/** "No jobs for 1h 05m", from half an hour on; null while there is work. */
export function idleText(live) {
  const s = live?.idleSeconds;
  if (s == null || s < 1800) return null;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `No jobs for ${h ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m`}`;
}

const DID = { start: "Started", pause: "Paused", resume: "Resumed", end: "Ended", fix: "Times corrected", add: "Added" };
/** "Paused by the shop (Sara Khan), 14:05:10: lunch" */
export function changeText(change, timeZone) {
  const who = change.role === "shop" ? "the shop" : "the office";
  return `${DID[change.action] || "Changed"} by ${who}${change.name ? ` (${change.name})` : ""}, ${clock(change.at, timeZone)}${change.reason ? `: ${change.reason}` : ""}`;
}
