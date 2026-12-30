import test from "node:test";
import assert from "node:assert/strict";
import { alertAge, badgeText, createAnnouncer } from "../src/utilities/alertBell.mjs";

test("age in words", () => {
  const now = Date.parse("2026-12-30T12:00:00Z");
  assert.equal(alertAge("2026-12-30T11:59:40Z", now), "Just now");
  assert.equal(alertAge("2026-12-30T11:55:00Z", now), "5 min ago");
  assert.equal(alertAge("2026-12-30T09:00:00Z", now), "3 h ago");
  assert.match(alertAge("2026-12-28T09:00:00Z", now), /28 Dec/);
  assert.equal(alertAge("nonsense", now), "");
});

test("badge", () => {
  assert.equal(badgeText(0), "");
  assert.equal(badgeText(7), "7");
  assert.equal(badgeText(120), "99+");
});

test("announces only what is new, unread and not shown by a push", () => {
  const a = createAnnouncer();
  assert.deepEqual(a.fresh([{ id: 5 }]), [], "the first list is not announced");
  assert.equal(a.claim("7"), true);
  assert.deepEqual(a.fresh([{ id: 8, readAt: "x" }, { id: 7 }, { id: 6 }, { id: 5 }]).map((x) => x.id), [6]);
  assert.deepEqual(a.fresh([{ id: 8 }, { id: 7 }]), []);
  assert.equal(a.claim("7"), false);
  const empty = createAnnouncer();
  empty.fresh([]);
  assert.deepEqual(empty.fresh([{ id: 1 }]).map((x) => x.id), [1], "the very first alert is announced");
});
