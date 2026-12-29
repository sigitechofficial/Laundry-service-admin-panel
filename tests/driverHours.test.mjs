import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ACTIONS, changeText, idleText, shiftState, shortTime, DAY_COLUMNS, checkText, clock, dayLabel, decimalHours, duration, extraText, milesText, placeText, timeParts, fromLocalInput, outcomeInfo, rangeFor, rangeOfReport, toLocalInput, tripColumns, tripRows, tripSteps,
} from "../src/pages/driver-hours/driverHoursUtils.js";

describe("driver hours", () => {
  it("writes hours, minutes and seconds", () => {
    assert.equal(duration(7512), "2h 05m 12s");
    assert.equal(duration(65), "1m 05s");
    assert.equal(duration(0), "0s");
    assert.equal(duration(-5), "0s");
    assert.equal(duration(null), "—");
    assert.equal(duration(360000), "100h 00m 00s");
    assert.equal(decimalHours(5400), "1.50");
    assert.equal(decimalHours(undefined), "0.00");
  });
  it("shows and reads times on the shop's clock, summer and winter", () => {
    assert.equal(clock("2026-07-10T09:00:05Z", "Europe/London"), "10:00:05");
    assert.equal(clock("2026-12-10T00:00:00Z", "Europe/London"), "00:00:00");
    assert.equal(clock(null), "—");
    assert.equal(dayLabel("2026-12-10"), "Thu, 10 Dec 2026");
    for (const iso of ["2026-07-10T09:00:05.000Z", "2026-12-10T23:59:59.000Z", "2026-03-29T00:59:59.000Z", "2026-03-29T01:00:00.000Z", "2026-10-25T02:00:00.000Z"]) {
      for (const zone of ["Europe/London", "Asia/Karachi", "America/New_York"]) assert.equal(fromLocalInput(toLocalInput(iso, zone), zone), iso);
    }
    assert.equal(fromLocalInput("2026-12-10T09:30", "Europe/London"), "2026-12-10T09:30:00.000Z");
    assert.equal(fromLocalInput("", "Europe/London"), "");
    assert.equal(fromLocalInput("nonsense", "Europe/London"), "");
  });
  it("picks the right days", () => {
    const now = Date.parse("2026-03-01T10:00:00Z");
    assert.deepEqual(rangeFor("today", now), { from: "2026-03-01", to: "2026-03-01" });
    assert.deepEqual(rangeFor("yesterday", now), { from: "2026-02-28", to: "2026-02-28" });
    assert.deepEqual(rangeFor("week", now), { from: "2026-02-23", to: "2026-03-01" });
    assert.deepEqual(rangeFor("last_month", now), { from: "2026-02-01", to: "2026-02-28" });
    assert.deepEqual(rangeFor("today", Date.parse("2026-07-01T23:30:00Z")), { from: "2026-07-02", to: "2026-07-02" });
    assert.deepEqual(rangeOfReport({ period: "this_month" }, now), { from: "2026-03-01", to: "2026-03-01" });
    assert.deepEqual(rangeOfReport({ period: "custom", startDate: "2026-01-02", endDate: "2026-01-05" }, now), { from: "2026-01-02", to: "2026-01-05" });
    assert.deepEqual(rangeOfReport({ period: "custom" }, now), { from: "2026-03-01", to: "2026-03-01" });
  });
  it("describes trips and exports them", () => {
    const trip = { leg: "pickup", bookingId: 5, orderTrackId: "5-1", outcome: "completed", startedAt: "2026-12-10T09:00:00Z", endedAt: "2026-12-10T09:40:00Z", seconds: 2400, toCustomerSeconds: 900, atCustomerSeconds: 300, toShopSeconds: 1200 };
    assert.deepEqual(tripSteps(trip).map((s) => s.seconds), [900, 300, 1200]);
    assert.equal(tripSteps({ ...trip, leg: "delivery" }).length, 2);
    assert.equal(tripSteps({ leg: "pickup" }).length, 0);
    assert.equal(outcomeInfo("reassigned").label, "Given to another driver");
    assert.match(checkText("still_open"), /not counted/);
    const rows = tripRows({ days: [{ date: "2026-12-10", trips: [trip] }] });
    assert.deepEqual(tripColumns("Europe/London").slice(0, 5).map((c) => (c.key ? rows[0][c.key] : c.value(rows[0]))), ["2026-12-10", "5-1", "Pickup", "Completed", "09:00:00"]);
    const column = (header) => DAY_COLUMNS.find((c) => c.header === header);
    assert.equal(column("Time on jobs (hours)").value({ workedSeconds: 2400 }), "0.67");
    assert.equal(column("Paid time (hours)").value({ paidSeconds: 5400 }), "1.50");
    assert.deepEqual(tripRows(undefined), []);
  });
  it("says where the time went and how long a drive should have taken", () => {
    assert.deepEqual(timeParts({ atShopSeconds: 60, jobDrivingSeconds: 5, stoppedSeconds: 0 }).map((p) => p.key), ["jobDrivingSeconds", "atShopSeconds"]);
    assert.deepEqual(timeParts(null), []);
    assert.equal(extraText({ expectedSeconds: 1200, extraSeconds: 720 }), "12m 00s longer than Google’s 20m 00s");
    assert.equal(extraText({ expectedSeconds: 1200, extraSeconds: -120 }), "2m 00s shorter than Google’s 20m 00s");
    assert.equal(extraText({ expectedSeconds: 1200, extraSeconds: 30 }), "as long as Google’s 20m 00s");
    assert.equal(extraText({ expectedSeconds: null, extraSeconds: null }), null);
    assert.equal(placeText({ place: "customer" }), "At another customer");
    assert.equal(placeText({ place: "elsewhere" }), "Stopped");
    assert.equal(milesText(16093), "10.0 miles");
    const empty = DAY_COLUMNS.map((c) => (c.value ? c.value({ trips: [] }) : ""));
    assert.ok(!empty.some((v) => /NaN|undefined/.test(String(v))));
    assert.ok(!tripColumns("Europe/London").map((c) => (c.value ? c.value({}) : "")).some((v) => /NaN/.test(String(v))));
  });
  it("shows the running shift and what can be done with it", () => {
    assert.deepEqual(shiftState(null).actions, ["start"]);
    assert.deepEqual(shiftState({ onBreakSince: null }).actions, ["pause", "end"]);
    assert.deepEqual(shiftState({ onBreakSince: "2026-12-29T10:00:00Z" }).actions, ["resume", "end"]);
    for (const a of ["start", "pause", "resume", "end"]) assert.ok(ACTIONS[a].label && ACTIONS[a].about && ACTIONS[a].done);
    assert.equal(idleText(null), null);
    assert.equal(idleText({ idleSeconds: null }), null);
    assert.equal(idleText({ idleSeconds: 1700 }), null);
    assert.equal(idleText({ idleSeconds: 2400 }), "No jobs for 40m");
    assert.equal(idleText({ idleSeconds: 3900 }), "No jobs for 1h 05m");
    assert.equal(shortTime("2026-12-10T14:05:09Z", "Europe/London"), "14:05");
    const c = { action: "pause", role: "shop", name: "Sara Khan", at: "2026-12-10T14:05:09Z", reason: "lunch" };
    assert.equal(changeText(c, "Europe/London"), "Paused by the shop (Sara Khan), 14:05:09: lunch");
    assert.equal(changeText({ ...c, action: "end", role: "admin", name: null, reason: "" }, "Europe/London"), "Ended by the office, 14:05:09");
  });
});
