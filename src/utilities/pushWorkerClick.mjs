/**
 * Opens the page of a clicked push, inside the push service worker.
 *
 * Copied (Function.toString) into public/firebase-messaging-sw.js: keep it
 * self-contained. Must be registered BEFORE the Firebase SDK loads: the SDK's
 * own click listener stops every listener after it and opens nothing when the
 * push has no link.
 *
 * The worker's scope is not the site's, so it cannot navigate an open tab
 * itself. It asks the tab to open the page (PUSH_OPEN_PATH) and brings it
 * forward once the tab answers; with no tab, or no answer, it opens a new one.
 * Asking comes first because the browser allows only one of focus/openWindow
 * for each click.
 */
export function registerPushClick(sw, pathOf) {
  function ask(client, path) {
    return new Promise(function (resolve) {
      var channel = new MessageChannel();
      var timer = setTimeout(function () { resolve(false); }, 1000);
      channel.port1.onmessage = function () {
        clearTimeout(timer);
        resolve(true);
      };
      client.postMessage({ type: "PUSH_OPEN_PATH", path: path }, [channel.port2]);
    });
  }
  sw.addEventListener("notificationclick", function (event) {
    event.stopImmediatePropagation();
    event.notification.close();
    var raw = event.notification.data || {};
    var path = pathOf((raw.FCM_MSG && raw.FCM_MSG.data) || raw);
    event.waitUntil(
      sw.clients
        .matchAll({ type: "window", includeUncontrolled: true })
        .then(function (tabs) {
          if (!tabs.length) return sw.clients.openWindow(path);
          return ask(tabs[0], path).then(function (opened) {
            return opened ? tabs[0].focus() : sw.clients.openWindow(path);
          });
        })
    );
  });
}
