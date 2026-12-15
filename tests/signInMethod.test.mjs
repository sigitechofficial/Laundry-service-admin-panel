import assert from "node:assert/strict";
import { it } from "node:test";
import { signInMethodLabel } from "../src/utilities/signInMethod.js";

it("names the provider, email + password accounts, and an unknown method", () => {
  assert.equal(signInMethodLabel({ signedFrom: "google" }), "Google");
  assert.equal(signInMethodLabel({ signedFrom: "apple" }), "Apple");
  assert.equal(signInMethodLabel({ signedFrom: "facebook" }), "Facebook");
  assert.equal(signInMethodLabel({ signedFrom: null }), "Email");
  assert.equal(signInMethodLabel({ signedFrom: "" }), "Email");
  assert.equal(signInMethodLabel({}), "—");
});
