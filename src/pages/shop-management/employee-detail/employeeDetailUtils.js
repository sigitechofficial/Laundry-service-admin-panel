/** Shop employee page: labels and the merged activity feed (pure, tested). */

export const CAPABILITY_GROUPS = [
  {
    label: "Jobs",
    items: [
      { key: "canRunAssignedJobs", label: "Do assigned jobs" },
      { key: "canRunAssignedPickup", label: "Do pickups" },
      { key: "canRunAssignedDelivery", label: "Do deliveries" },
    ],
  },
  {
    label: "Shop work",
    items: [
      { key: "canManageShopOps", label: "Run shop operations" },
      { key: "canAcceptOrders", label: "Accept new orders" },
      { key: "canViewShopOrders", label: "See all shop orders" },
      { key: "canAccessInvoice", label: "Make invoices" },
      { key: "canAccessProcessing", label: "Processing" },
    ],
  },
  {
    label: "Team and money",
    items: [
      { key: "canAssignStaff", label: "Assign drivers" },
      { key: "canManageTeam", label: "Manage team" },
      { key: "canViewStaffActivity", label: "See staff activity" },
      { key: "canManageAutoAssign", label: "Auto-assign settings" },
      { key: "canManageFinance", label: "Money and payouts" },
    ],
  },
];

export function legLabel(leg) {
  if (leg === "delivery") return "Delivery";
  if (leg === "pickup") return "Pickup";
  return leg ? String(leg).charAt(0).toUpperCase() + String(leg).slice(1) : "—";
}

/** Same colours as the shop page order list. */
export function orderStatusTone(statusId) {
  const n = Number(statusId);
  if ([16, 17, 23].includes(n)) return "success";
  if ([19, 21, 15].includes(n)) return "danger";
  if ([18, 24, 22].includes(n)) return "warning";
  return "info";
}

const TICKET_STATUS_LABELS = {
  new: "New",
  assigned: "Assigned",
  in_progress: "In progress",
  waiting_customer: "Waiting for customer",
  waiting_shop: "Waiting for shop",
  resolved: "Resolved",
  closed: "Closed",
};

export function ticketStatusLabel(status) {
  const key = String(status || "");
  return TICKET_STATUS_LABELS[key] || (key ? key.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase()) : "—");
}

export function ticketStatusTone(status) {
  const key = String(status || "");
  if (key === "resolved" || key === "closed") return "success";
  if (key === "new") return "warning";
  return "info";
}

/** One line for an assignment change, from this employee's side. */
export function assignmentText(row) {
  const leg = row.leg ? legLabel(row.leg).toLowerCase() : "job";
  const action = String(row.action || "");
  if (action === "complete") return `Finished the ${leg}`;
  if (row.direction === "to") {
    if (action === "reassign" && row.fromName) return `Given the ${leg} (moved from ${row.fromName})`;
    return `Given the ${leg}`;
  }
  if (row.direction === "from") {
    if (row.source === "attempt_failed") return `${legLabel(row.leg)} failed — back to the shop for a new time`;
    if (action === "reassign" && row.toName) return `${legLabel(row.leg)} moved to ${row.toName}`;
    if (action === "unassign") return `Taken off the ${leg}`;
    return `${legLabel(row.leg)} ${action || "changed"}`;
  }
  // Something this employee did to someone else's job.
  if (action === "reassign" && row.toName) {
    return `Moved the ${leg}${row.fromName ? ` from ${row.fromName}` : ""} to ${row.toName}`;
  }
  if (action === "unassign" && row.fromName) return `Took ${row.fromName} off the ${leg}`;
  if (row.toName) return `Gave the ${leg} to ${row.toName}`;
  return `${legLabel(row.leg)} ${action || "changed"}`;
}

function time(value) {
  const t = new Date(value || 0).getTime();
  return Number.isFinite(t) ? t : 0;
}

/** Newest first: finished legs, attempts, assignments, status updates, tickets. */
export function activityFeed(overview = {}) {
  const items = [];
  for (const row of overview.completedLegs || []) {
    items.push({
      key: `done-${row.bookingId}`,
      at: row.completedAt,
      bookingId: row.bookingId,
      orderTrackId: row.orderTrackId,
      text: `${row.legs.map(legLabel).join(" and ")} finished`,
      dot: "dotSuccess",
    });
  }
  for (const row of overview.attempts || []) {
    if (row.status !== "failed") continue;
    items.push({
      key: `attempt-${row.id}`,
      at: row.failedAt || row.createdAt,
      bookingId: row.bookingId,
      orderTrackId: row.orderTrackId,
      text: `${legLabel(row.leg)} attempt failed${row.failureReason ? `: ${row.failureReason}` : ""}`,
      dot: "dotDanger",
    });
  }
  for (const row of overview.assignments || []) {
    if (row.action === "complete") continue; // already shown as "finished"
    items.push({
      key: `assign-${row.id}`,
      at: row.createdAt,
      bookingId: row.bookingId,
      orderTrackId: row.orderTrackId,
      text: assignmentText(row),
      dot: row.direction === "from" ? "dotWarning" : "dotInfo",
    });
  }
  for (const row of overview.statusUpdates || []) {
    items.push({
      key: `status-${row.id}`,
      at: row.createdAt,
      bookingId: row.bookingId,
      orderTrackId: row.orderTrackId,
      text: `Moved to “${row.status || `status ${row.statusId}`}”`,
      dot: "dotInfo",
    });
  }
  for (const row of overview.tickets || []) {
    items.push({
      key: `ticket-${row.id}`,
      at: row.createdAt,
      bookingId: null,
      text: `Opened ticket ${row.ticketNumber || row.id}${row.subject ? `: ${row.subject}` : ""}`,
      dot: "dotWarning",
    });
  }
  return items.sort((a, b) => time(b.at) - time(a.at));
}
