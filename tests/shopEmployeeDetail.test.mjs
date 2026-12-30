import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  activityFeed,
  assignmentText,
  orderStatusTone,
  ticketStatusLabel,
} from "../src/pages/shop-management/employee-detail/employeeDetailUtils.js";

describe("shop employee page", () => {
  it("describes assignment changes from the employee's side", () => {
    assert.equal(assignmentText({ leg: "pickup", action: "assign", direction: "to" }), "Given the pickup");
    assert.equal(
      assignmentText({ leg: "pickup", action: "reassign", direction: "to", fromName: "Omar Shop" }),
      "Given the pickup (moved from Omar Shop)"
    );
    assert.equal(
      assignmentText({ leg: "delivery", action: "reassign", direction: "from", toName: "Ali" }),
      "Delivery moved to Ali"
    );
    assert.equal(assignmentText({ leg: "delivery", action: "unassign", direction: "from" }), "Taken off the delivery");
    assert.equal(
      assignmentText({ leg: "pickup", action: "unassign", direction: "from", source: "attempt_failed" }),
      "Pickup failed — back to the shop for a new time"
    );
    assert.equal(
      assignmentText({ leg: "pickup", action: "reassign", direction: "by", fromName: "Ali", toName: "Ravi" }),
      "Moved the pickup from Ali to Ravi"
    );
    assert.equal(assignmentText({ leg: "delivery", action: "complete", direction: "to" }), "Finished the delivery");
  });

  it("merges everything newest first and skips duplicates", () => {
    const feed = activityFeed({
      completedLegs: [{ bookingId: 1, orderTrackId: "1-a", legs: ["pickup"], completedAt: "2026-12-01T10:00:00Z" }],
      attempts: [
        { id: 5, bookingId: 2, leg: "pickup", status: "failed", failureReason: "No answer", failedAt: "2026-12-03T10:00:00Z" },
        { id: 6, bookingId: 2, leg: "pickup", status: "completed", createdAt: "2026-12-04T10:00:00Z" },
      ],
      assignments: [
        { id: 7, bookingId: 3, leg: "pickup", action: "assign", direction: "to", createdAt: "2026-12-02T10:00:00Z" },
        { id: 8, bookingId: 3, leg: "pickup", action: "complete", direction: "to", createdAt: "2026-12-05T10:00:00Z" },
      ],
      statusUpdates: [{ id: 9, bookingId: 4, status: "Delivered", createdAt: "2026-12-06T10:00:00Z" }],
      tickets: [{ id: 10, ticketNumber: "JDC-T-1", subject: "Van broke", createdAt: "2026-11-30T10:00:00Z" }],
    });
    assert.deepEqual(
      feed.map((i) => i.key),
      ["status-9", "attempt-5", "assign-7", "done-1", "ticket-10"]
    );
    assert.equal(feed[1].text, "Pickup attempt failed: No answer");
    assert.equal(feed[4].text, "Opened ticket JDC-T-1: Van broke");
  });

  it("labels statuses", () => {
    assert.equal(orderStatusTone(17), "success");
    assert.equal(orderStatusTone(15), "danger");
    assert.equal(orderStatusTone(18), "warning");
    assert.equal(orderStatusTone(4), "info");
    assert.equal(ticketStatusLabel("waiting_customer"), "Waiting for customer");
    assert.equal(ticketStatusLabel("odd_one"), "Odd one");
  });
});
