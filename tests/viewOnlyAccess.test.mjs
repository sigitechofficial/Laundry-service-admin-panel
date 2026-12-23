import test from "node:test";
import assert from "node:assert/strict";
import { accessFromPermissions } from "../src/utilities/accessRules.mjs";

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
