import { onMessage } from "firebase/messaging";
import { adminAlertPath } from "./adminAlertPath.mjs";
import { announcer } from "./alertBell.mjs";
import { getMessagingInstance } from "./firebase";
import {
  requestDeviceToken,
  getCachedDeviceToken,
  pushTokenFields,
} from "./requestFCMToken";
import { BASE_URL } from "./URL";
import { LS_ACCESS_TOKEN } from "./authStorage";
import {
  fetchWithTimeout,
  getHttpResponseErrorMessage,
} from "../store/services/fetchWithTimeout";
import { getApiErrorMessage } from "../store/services/apiErrors";

let foregroundStarted = false;
// The callbacks of the layout on screen now: the listener is added once per tab,
// the layout again after each sign-in.
let current = {};
let registerInFlight = null;

function apiRoot() {
  return String(BASE_URL || "").replace(/\/$/, "");
}

function extractTitleBody(payload = {}) {
  const title =
    payload.notification?.title ||
    payload.data?.title ||
    "Laundry Admin";
  const body =
    payload.notification?.body ||
    payload.data?.body ||
    payload.data?.message ||
    "";
  return { title: String(title), body: String(body) };
}

function openPath(path) {
  if (typeof current.onOpen === "function") current.onOpen(path);
  else window.location.href = path;
}

/** A push clicked while a tab is open: the push worker asks this tab to open its page. */
function listenForWorkerClicks() {
  navigator.serviceWorker?.addEventListener("message", (event) => {
    if (event.data?.type !== "PUSH_OPEN_PATH") return;
    event.ports?.[0]?.postMessage("ok");
    openPath(event.data.path);
  });
}

/**
 * Show a browser notification when the admin tab is focused (FCM onMessage).
 * Background / closed-tab pushes are handled by public/firebase-messaging-sw.js.
 */
export async function startAdminForegroundNotifications({ onNotify, onOpen } = {}) {
  current = { onNotify, onOpen };
  if (foregroundStarted || typeof window === "undefined") return false;
  if (!("Notification" in window)) return false;

  const messaging = await getMessagingInstance();
  if (!messaging || foregroundStarted) return false;
  foregroundStarted = true;

  listenForWorkerClicks();
  onMessage(messaging, (payload) => {
    const { title, body } = extractTitleBody(payload);
    const path = adminAlertPath(payload.data);
    // The bell may have shown this one already.
    if (!announcer.claim(payload.data?.alertId)) return;

    if (typeof current.onNotify === "function") {
      try {
        current.onNotify({ title, body, path });
      } catch (_) {
        /* ignore */
      }
    }

    if (Notification.permission === "granted") {
      try {
        const n = new Notification(title, {
          body,
          icon: "/images/logo-mark.png",
          tag: payload.data?.alertType || payload.data?.type || `admin_${Date.now()}`,
          data: payload.data || {},
        });
        n.onclick = () => {
          window.focus();
          n.close();
          openPath(path);
        };
      } catch (err) {
        console.warn("[FCM] Notification() failed", err);
      }
    }
  });

  return true;
}

/**
 * Request permission, get FCM token, register it with the backend for the logged-in admin.
 */
export async function ensureAdminFcmRegistered() {
  if (typeof window === "undefined") {
    return { ok: false, reason: "NO_WINDOW" };
  }
  if (registerInFlight) return registerInFlight;

  registerInFlight = (async () => {
    try {
      const accessToken = localStorage.getItem(LS_ACCESS_TOKEN);
      if (!accessToken) {
        return { ok: false, reason: "NOT_LOGGED_IN" };
      }

      if ("Notification" in window && Notification.permission === "denied") {
        return { ok: false, reason: "PERMISSION_DENIED" };
      }

      const token = await requestDeviceToken();
      if (!token || token.length < 80 || /^no-fcm/i.test(token)) {
        return {
          ok: false,
          reason: "NO_TOKEN",
          cached: Boolean(getCachedDeviceToken()),
        };
      }

      const res = await fetchWithTimeout(`${apiRoot()}/admin/notification-preferences/register-fcm`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
          "ngrok-skip-browser-warning": "true",
        },
        body: JSON.stringify(pushTokenFields(token)),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json?.status === "0") {
        return {
          ok: false,
          reason: "REGISTER_FAILED",
          message: getHttpResponseErrorMessage(
            res,
            json,
            json?.message || res.statusText
          ),
        };
      }
      return { ok: true, tokenPreview: json?.data?.tokenPreview };
    } catch (err) {
      return {
        ok: false,
        reason: "ERROR",
        message: getApiErrorMessage(err, err?.message),
      };
    } finally {
      registerInFlight = null;
    }
  })();

  return registerInFlight;
}
