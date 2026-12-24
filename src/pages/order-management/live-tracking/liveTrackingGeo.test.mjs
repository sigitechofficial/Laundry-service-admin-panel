import assert from "node:assert/strict";
import { decodePolyline, lastSeenText, boundsPoints, legText, durationText, tidyAddress, signalOf, initialsOf, roundNote } from "./liveTrackingGeo.js";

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

// Another stop first: why the position comes from another order, and what the customer is told.
const waitingRound = { state: "waiting", stopsBefore: 1, window: "11:10 to 11:40", late: false, seesDriver: false };
assert.equal(
  roundNote({ started: true, location: { lat: 1, lng: 1, viaBookingId: 9, viaOrderTrackId: "2317-1" }, round: waitingRound }),
  "The driver is heading to another stop first (order 2317-1). The position shown is from that trip. The customer is told 1 stop before theirs, expected 11:10 to 11:40, without the van."
);
assert.equal(
  roundNote({ started: true, location: null, round: { ...waitingRound, stopsBefore: 3, window: null } }),
  "The driver has other stops first. The customer is told 3 stops before theirs, without the van."
);
assert.equal(
  roundNote({ started: true, location: { lat: 1, lng: 1, viaBookingId: 9 }, round: { ...waitingRound, seesDriver: true } }),
  "The driver has other stops first. The customer is told 1 stop before theirs, expected 11:10 to 11:40, and can watch the van."
);
assert.equal(roundNote({ started: true, location: { lat: 1, lng: 1 }, round: { state: "live" } }), null, "their own trip: nothing to add");
assert.equal(roundNote({ started: true, location: null, round: null }), null, "no round: the phone message stays");
assert.equal(roundNote({ started: false, round: waitingRound }), null, "not started");
assert.equal(roundNote(null), null);
assert.match(roundNote({ started: true, round: { state: "next" } }), /next stop/);
console.log("liveTrackingGeo round notes: ok");
