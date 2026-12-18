import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { RAISED_BY_OPTIONS, raisedByQuery } from "../src/pages/support-tickets/staffTicketFilters.js";

describe("support inbox: Raised by filter", () => {
  it("a shop role asks for that role; the API keeps it to shop tickets", () => {
    assert.deepEqual(raisedByQuery("driver"), { raisedByRole: "driver" });
    assert.deepEqual(raisedByQuery("owner"), { raisedByRole: "owner" });
    assert.deepEqual(raisedByQuery("manager"), { raisedByRole: "manager" });
  });
  it("customer, shop and admin ask by who raised it", () => {
    assert.deepEqual(raisedByQuery("customer"), { raisedBy: "customer" });
    assert.deepEqual(raisedByQuery("shop"), { raisedBy: "shop" });
    assert.deepEqual(raisedByQuery("admin"), { raisedBy: "admin" });
  });
  it("anyone or a value from an old link sends nothing", () => {
    assert.deepEqual(raisedByQuery(""), {});
    assert.deepEqual(raisedByQuery(undefined), {});
    assert.deepEqual(raisedByQuery("boss"), {});
  });
  it("every choice in the list maps to a filter (or none for Anyone)", () => {
    for (const o of RAISED_BY_OPTIONS) {
      const q = raisedByQuery(o.value);
      assert.equal(Object.keys(q).length, o.value ? 1 : 0, o.value);
    }
  });
});
