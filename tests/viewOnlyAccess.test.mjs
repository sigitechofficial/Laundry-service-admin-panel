import test from "node:test";
import assert from "node:assert/strict";
import { accessFromPermissions } from "../src/utilities/accessRules.mjs";
import { staffZoneLabel } from "../src/pages/employee-management/staffZone.js";

const row = (flags) => [{ feature: { key: "faq" }, ...flags }];
const staff = (permissions) => ({ isStaff: true, permissions });

test("super admin may do everything, even with no permission rows", () => {
  const a = accessFromPermissions({ isStaff: false, permissions: [] }, "faq");
  assert.deepEqual([a.canCreate, a.canUpdate, a.canDelete, a.viewOnly], [true, true, true, false]);
});

test("view only: read alone gives no actions", () => {
  const a = accessFromPermissions(staff(row({ read: true })), "faq");
  assert.deepEqual([a.canRead, a.canCreate, a.canUpdate, a.canDelete, a.viewOnly], [true, false, false, false, true]);
});

test("each action is granted on its own", () => {
  const a = accessFromPermissions(staff(row({ read: true, update: true })), "faq");
  assert.deepEqual([a.canCreate, a.canUpdate, a.canDelete, a.viewOnly], [false, true, false, false]);
});

test("no row, another feature's row or a missing list gives nothing", () => {
  for (const permissions of [[], row({ read: true, update: true }), undefined]) {
    const a = accessFromPermissions(staff(permissions), "blogs");
    assert.deepEqual([a.canRead, a.canCreate, a.canUpdate, a.canDelete, a.viewOnly], [false, false, false, false, false]);
  }
});

test("one-zone staff cannot change records every zone shares", () => {
  const all = row({ read: true, create: true, update: true, delete: true });
  const shared = accessFromPermissions({ ...staff(all), oneZone: true }, "faq", { allZones: true });
  assert.deepEqual([shared.canRead, shared.canCreate, shared.canUpdate, shared.canDelete], [true, false, false, false]);
  assert.equal(accessFromPermissions({ ...staff(all), oneZone: true }, "faq").canUpdate, true);
  assert.equal(accessFromPermissions(staff(all), "faq", { allZones: true }).canUpdate, true);
});

test("staff zone label", () => {
  assert.equal(staffZoneLabel({ roleScope: "platform" }), "All zones");
  assert.equal(staffZoneLabel({ roleScope: "zone", zoneId: 2, zoneName: "Leeds" }), "Leeds");
  assert.equal(staffZoneLabel({ roleId: 7 }, { scope: null }), "No zone set");
});
