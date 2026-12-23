import assert from "node:assert/strict";
import { it } from "node:test";
import { ALL_REVIEW_CHECKS, REVIEW_CHECKS, reviewChecksOf, reviewSummary, toggleReviewCheck } from "../src/pages/promotion/referralReviewChecks.js";

it("lists the four checks with the API's keys", () => {
  assert.deepEqual(ALL_REVIEW_CHECKS, ["same_phone", "same_email", "same_device", "same_address"]);
  assert.ok(REVIEW_CHECKS.every((c) => c.label && c.when));
});

it("reads saved checks; older settings without them mean all on", () => {
  assert.deepEqual(reviewChecksOf(undefined), ALL_REVIEW_CHECKS);
  assert.deepEqual(reviewChecksOf(null), ALL_REVIEW_CHECKS);
  assert.deepEqual(reviewChecksOf([]), []);
  assert.deepEqual(reviewChecksOf(["same_address", "same_phone", "junk"]), ["same_phone", "same_address"]);
});

it("summarises on, partly on and off", () => {
  assert.equal(reviewSummary([]), "Review off");
  assert.equal(reviewSummary(null), "Review on: all 4 checks");
  assert.equal(reviewSummary(["same_device"]), "Review on: 1 of 4 checks");
});

it("turns one check on or off and keeps the order", () => {
  assert.deepEqual(toggleReviewCheck(ALL_REVIEW_CHECKS, "same_device", false), ["same_phone", "same_email", "same_address"]);
  assert.deepEqual(toggleReviewCheck(["same_address"], "same_phone", true), ["same_phone", "same_address"]);
  assert.deepEqual(toggleReviewCheck(["same_phone"], "same_phone", false), [], "last one off = review off");
});
