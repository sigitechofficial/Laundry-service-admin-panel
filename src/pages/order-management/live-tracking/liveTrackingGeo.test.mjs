import assert from "node:assert/strict";
import { decodePolyline, lastSeenText, boundsPoints, legText, durationText, tidyAddress, signalOf, initialsOf } from "./liveTrackingGeo.js";

// Google's documented example.
const pts = decodePolyline("_p~iF~ps|U_ulLnnqC_mqNvxq`@");
assert.deepEqual(pts, [
  { lat: 38.5, lng: -120.2 },
  { lat: 40.7, lng: -120.95 },
  { lat: 43.252, lng: -126.453 },
]);
assert.deepEqual(decodePolyline(""), []);
assert.deepEqual(decodePolyline(null), []);
assert.doesNotThrow(() => decodePolyline("_p~iF~ps|U_ulL"));

assert.equal(lastSeenText(null), "no signal yet");
assert.equal(lastSeenText(1000, 1000 + 5000), "just now");
assert.equal(lastSeenText(1000, 1000 + 35000), "35 s ago");
assert.equal(lastSeenText(1000, 1000 + 240000), "4 min ago");
assert.equal(lastSeenText(1000, 1000 + 7200000), "2 h ago");

assert.deepEqual(boundsPoints({ location: { lat: 1, lng: 2 }, destination: { lat: 3, lng: 4 } }), [{ lat: 1, lng: 2 }, { lat: 3, lng: 4 }]);
assert.deepEqual(boundsPoints({ location: null, destination: { lat: null, lng: null } }), []);

assert.equal(legText({ leg: "pickup", started: true }), "On the way to collect");
assert.equal(legText({ leg: "delivery", started: false }), "Delivery driver assigned, not started yet");
console.log("liveTrackingGeo.test.mjs: all assertions passed");

assert.equal(durationText(20), "1 min");
assert.equal(durationText(480), "8 min");
assert.equal(durationText(4800), "1 h 20 min");
assert.equal(durationText(7200), "2 h");
assert.equal(durationText(351720), "4 days");
assert.equal(
  tidyAddress("223a Golders Green Road, London, London, NW11 9ES, Greater London, London, NW11 9ES"),
  "223a Golders Green Road, London, NW11 9ES, Greater London"
);
assert.equal(tidyAddress(null), "");
assert.equal(signalOf({}), "waiting");
assert.equal(signalOf({ location: { stale: true } }), "stale");
assert.equal(signalOf({ location: { stale: false } }), "live");
assert.equal(initialsOf("muzna dec khan"), "MD");
assert.equal(initialsOf(null), "D");
