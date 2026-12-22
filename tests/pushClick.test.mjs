import test from "node:test";
import assert from "node:assert/strict";
import { adminAlertPath } from "../src/utilities/adminAlertPath.mjs";
import { registerPushClick } from "../src/utilities/pushWorkerClick.mjs";

test("each alert opens its own page", () => {
  const cases = [
    [{ alertType: "new_order", bookingId: "2299" }, "/orders/details/2299"],
    [{ type: "driver_arrived", bookingId: "7" }, "/orders/details/7"],
    [{ alertType: "payment_failed", bookingId: "7" }, "/orders/payment-failures"],
    [{ alertType: "support_ticket", ticketId: "14", bookingId: "7" }, "/support-tickets/14"],
    [{ alertType: "support_ticket" }, "/support-tickets"],
    [{ alertType: "agent_approval_pending", bookingId: "0" }, "/shop-management/pending-agents"],
    [{ alertType: "order_on_hold", bookingId: "0" }, "/orders/on-hold-orders"],
    [{ bookingId: "//evil.example" }, "/"],
    [undefined, "/"],
  ];
  for (const [data, path] of cases) assert.equal(adminAlertPath(data), path);
});

function click({ tabs, data }) {
  const log = [];
  let listener;
  let done;
  const sw = {
    addEventListener: (_, fn) => (listener = fn),
    clients: { matchAll: async () => tabs(log), openWindow: async (p) => log.push(`open ${p}`) },
  };
  // as in the generated worker: rebuilt from source, nothing from this file in scope
  new Function("self", `(${registerPushClick})(self, ${adminAlertPath})`)(sw);
  listener({
    stopImmediatePropagation: () => log.push("stopped"),
    notification: { data, close() {} },
    waitUntil: (p) => (done = p),
  });
  return done.then(() => log);
}
const shownBySdk = { FCM_MSG: { data: { alertType: "new_order", bookingId: "5" } } };
const tab = (log, answers) => ({
  postMessage: (m, [port]) => {
    log.push(`ask ${m.path}`);
    if (answers) port.postMessage("ok");
    port.close?.();
  },
  focus: async () => log.push("focus"),
});

test("no tab open: a new one opens on the order", async () => {
  assert.deepEqual(await click({ tabs: () => [], data: shownBySdk }), ["stopped", "open /orders/details/5"]);
});
test("a tab that answers opens the page itself and comes forward", async () => {
  assert.deepEqual(await click({ tabs: (l) => [tab(l, true)], data: shownBySdk }),
    ["stopped", "ask /orders/details/5", "focus"]);
});
test("a tab that does not answer (older page): a new tab", async () => {
  assert.deepEqual(await click({ tabs: (l) => [tab(l, false)], data: shownBySdk }),
    ["stopped", "ask /orders/details/5", "open /orders/details/5"]);
});
