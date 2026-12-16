import assert from "node:assert/strict";
import { decodePolyline, lastSeenText, boundsPoints, legText } from "./liveTrackingGeo.js";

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
