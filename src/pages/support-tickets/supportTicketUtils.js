import { DATE_FORMAT, DATE_TIME_FORMAT, formatDate } from "../../utilities/formatters";
import { joinMediaUrl } from "../../utilities/mediaUrl";

/** "Omar Ali (driver)": who in the shop wrote a ticket; null when not known. */
export function staffRaiserText(name, role) {
  if (!name && !role) return null;
  if (!name) return role[0].toUpperCase() + role.slice(1);
  return role ? `${name} (${role})` : name;
}

export const PRIORITY_TONE = {
  urgent: "danger",
  high: "warning",
  normal: "info",
  low: "neutral",
};

export const STATUS_TONE = {
  new: "created",
  assigned: "info",
  in_progress: "warning",
  waiting_customer: "teal",
  waiting_shop: "teal",
  resolved: "success",
  closed: "neutral",
};

export const STATUS_LABEL = {
  new: "New",
  assigned: "Assigned",
  in_progress: "In progress",
  waiting_customer: "Waiting on customer",
  waiting_shop: "Waiting on shop",
  resolved: "Resolved",
  closed: "Closed",
};

/** Queue tabs in the order support works them. Keys match the API `queue` values. */
export const QUEUES = [
  { value: "needs_reply", label: "Needs a reply" },
  { value: "overdue", label: "Late" },
  { value: "unassigned", label: "Unassigned" },
  { value: "mine", label: "My tickets" },
  { value: "waiting", label: "Waiting" },
  { value: "safety", label: "Safety" },
  { value: "shop", label: "Shop tickets" },
  { value: "manual_review", label: "Manual review" },
  { value: "all", label: "All open" },
  { value: "resolved", label: "Resolved" },
  { value: "closed", label: "Closed" },
];

export const PRIORITY_LABEL = { urgent: "Urgent", high: "High", normal: "Normal", low: "Low" };

/** API envelope → data. */
export function payloadOf(response) {
  return response?.data ?? response ?? {};
}

export function errorText(err, fallback) {
  return err?.data?.message || err?.message || fallback;
}

export function day(value) {
  return value ? formatDate(value, DATE_FORMAT) : "—";
}

export function when(value) {
  return value ? formatDate(value, DATE_TIME_FORMAT) : "—";
}

/** Time only, for messages listed under their day. */
export function clock(value) {
  return value ? formatDate(value, "HH:mm") : "—";
}

/** "Maurice Colp" → "MC". */
export function initials(name) {
  const words = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "?";
  const letters = words.length === 1 ? [words[0][0]] : [words[0][0], words[words.length - 1][0]];
  return letters.join("").toUpperCase();
}

/** "card" → "Card", for raw API words shown as they are. */
export function capital(value) {
  const t = String(value ?? "").trim();
  return t ? t[0].toUpperCase() + t.slice(1) : "";
}

/** "5 min ago", "3 h ago", "2 days ago"; older → date and time. */
export function timeAgo(value) {
  if (!value) return "—";
  const t = new Date(value).getTime();
  if (!Number.isFinite(t)) return "—";
  const mins = Math.round((Date.now() - t) / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days} day${days === 1 ? "" : "s"} ago`;
  return when(value);
}

/** Attachment links and proof photos are relative to the API base URL. */
export function mediaUrl(path) {
  return joinMediaUrl(path);
}

export function money(value, currency) {
  const n = Number(value);
  if (value == null || value === "" || !Number.isFinite(n)) return "—";
  const num = n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const code = String(currency || "").trim().toUpperCase();
  return !code || code === "GBP" ? `£${num}` : `${code} ${num}`;
}

export function categoryOptions(categories = []) {
  return categories.map((c) => ({
    value: c.code,
    // "Other" (catch-all) shows as just "Other"; the customer sees the longer wording.
    label: c.shortLabel || (c.groupLabel ? `${c.groupLabel} · ${c.label}` : c.label),
  }));
}

/** Resize to at most 1600px and re-encode as ~80% JPEG before upload. HEIC and failures go as they are. */
export async function compressImage(file, maxSide = 1600, quality = 0.8) {
  if (!file || !/^image\/(jpeg|png|webp)$/i.test(file.type)) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const w = Math.round(bitmap.width * scale);
    const h = Math.round(bitmap.height * scale);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bitmap, 0, 0, w, h);
    bitmap.close?.();
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (!blob || blob.size >= file.size) return file;
    const name = file.name.replace(/\.[^.]+$/, "") + ".jpg";
    return new File([blob], name, { type: "image/jpeg" });
  } catch {
    return file;
  }
}
