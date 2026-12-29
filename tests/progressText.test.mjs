import test from "node:test";
import assert from "node:assert/strict";
import { clockText, duration, fillTemplate, hoursText, templatesFor, timeShares } from "../src/pages/support-tickets/progressText.js";

const H = 3600000;

test("durations read as people say them", () => {
  assert.equal(duration(0), "0 min");
  assert.equal(duration(5 * 60000), "5 min");
  assert.equal(duration(1.5 * H), "1 h 30 min");
  assert.equal(duration(2 * H), "2 h");
  assert.equal(duration(50 * H), "2 days 2 h");
  assert.equal(hoursText(null), "—");
  assert.equal(hoursText(0.4), "24 min");
});

test("reply clock: late, still time, nobody waiting", () => {
  const now = Date.parse("2026-12-29T12:00:00Z");
  assert.equal(clockText({ state: "overdue", dueAt: "2026-12-29T10:00:00Z" }, now), "Late by 2 h");
  assert.equal(clockText({ state: "ok", dueAt: "2026-12-29T15:00:00Z" }, now), "Reply within 3 h");
  assert.equal(clockText({ state: "none" }, now), null);
  assert.equal(clockText(undefined, now), null);
});

test("time bar: only sides that held the ticket", () => {
  const s = timeShares({ support: 3 * H, customer: 0, shop: H, total: 4 * H });
  assert.deepEqual(s.map((x) => [x.key, x.percent]), [["support", 75], ["shop", 25]]);
  assert.deepEqual(timeShares(undefined), []);
});

const templates = [
  { key: "any", channel: "customer", body: "Hi {name}, hello" },
  { key: "items", channel: "customer", groups: ["items"], body: "Hi {name}, order {order}." },
  { key: "ask", channel: "shop", raisedBy: "customer", body: "Check" },
  { key: "staff", channel: "shop", raisedBy: "shop", body: "Hi {name}, ok" },
];

test("ready-made replies fit the ticket", () => {
  const t = { raisedBy: "customer", category: { group: "items" }, panel: { customer: { name: "Sara Khan" }, order: { orderTrackId: "445-1" } } };
  assert.deepEqual(templatesFor(templates, t, "customer").map((x) => x.key), ["any", "items"]);
  assert.deepEqual(templatesFor(templates, t, "shop").map((x) => x.key), ["ask"]);
  assert.equal(fillTemplate(templates[1], t), "Hi Sara, order 445-1.");
  const noOrder = { ...t, panel: { customer: { name: "" } } };
  assert.deepEqual(templatesFor(templates, noOrder, "customer").map((x) => x.key), ["any"]);
  assert.equal(fillTemplate(templates[0], noOrder), "Hi, hello");
  const staff = { raisedBy: "shop", raisedByStaff: { name: "Ali Raza" }, category: { group: "shop_app" }, panel: {} };
  assert.deepEqual(templatesFor(templates, staff, "shop").map((x) => x.key), ["staff"]);
  assert.equal(fillTemplate(templates[3], staff), "Hi Ali, ok");
  assert.deepEqual(templatesFor(undefined, staff, "shop"), []);
});

