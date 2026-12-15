import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { filterRampShops, isRampView, rampNextText } from "../src/pages/shop-management/rampShops.js";

const shops = [
  { shopAddressId: 1, shopName: "dec14", zoneId: 5, zoneName: "NW1-11", ordersTaken: 3, finished: true, orders: [{ orderTrackId: "2257-446033" }] },
  { shopAddressId: 2, shopName: "dec11", zoneId: 5, zoneName: "NW1-11", ordersTaken: 1, finished: false, orders: [{ orderTrackId: "2253-848786" }] },
  { shopAddressId: 3, shopName: "Kensington", zoneId: 9, zoneName: "W8", ordersTaken: 0, finished: false, orders: [] },
];

describe("All Shops → New-shop ramp filter", () => {
  it("views", () => {
    assert.equal(isRampView(""), false);
    assert.equal(isRampView("ramp-left"), true);
    assert.deepEqual(filterRampShops(shops, { view: "ramp" }).map((s) => s.shopName), ["dec14", "dec11", "Kensington"]);
    assert.deepEqual(filterRampShops(shops, { view: "ramp-left" }).map((s) => s.shopName), ["dec11", "Kensington"]);
    assert.deepEqual(filterRampShops(shops, { view: "ramp-done" }).map((s) => s.shopName), ["dec14"]);
  });
  it("zone and search (name or order number)", () => {
    assert.deepEqual(filterRampShops(shops, { zoneId: "9" }).map((s) => s.shopName), ["Kensington"]);
    assert.deepEqual(filterRampShops(shops, { search: "848786" }).map((s) => s.shopName), ["dec11"]);
    assert.deepEqual(filterRampShops(shops, { search: "DEC1" }).map((s) => s.shopName), ["dec14", "dec11"]);
  });
  it("next step text", () => {
    assert.equal(rampNextText(shops[0]), "Done: zone commission now");
    assert.equal(rampNextText(shops[1]), "Next: 50 / 50");
    assert.equal(rampNextText(shops[2]), "Next: 100% admin");
  });
});
