import { Suspense, lazy, useCallback, useMemo, useState } from "react";
import { googleApiKey } from "./URL";
import { GOOGLE_CLOUD_MAPS_SETUP, GoogleMapsContext, useGoogleMaps } from "./googleMapsConfig";

const GoogleMapsScriptLoader = lazy(() => import("./GoogleMapsScriptLoader"));

const IDLE_STATE = {
  hasApiKey: true,
  isLoaded: false,
  loadError: null,
  authError: null,
  mapsError: null,
  mapsErrorCode: null,
};

/**
 * The Google Maps script is NOT loaded with the app. It starts loading the first time a
 * component calls useGoogleMaps() (map pages, address search), so every other admin page
 * skips the maps library and Google's script.
 */
export function GoogleMapsProvider({ children }) {
  const [wanted, setWanted] = useState(false);
  const [loaded, setLoaded] = useState(IDLE_STATE);
  const request = useCallback(() => setWanted(true), []);

  const missingValue = useMemo(
    () => ({
      hasApiKey: false,
      isLoaded: false,
      loadError: null,
      authError: null,
      mapsError: {
        code: "MissingKey",
        message:
          "Google Maps is not configured. Set VITE_GOOGLE_MAPS_KEY in admin-panel/.env (see .env.example) and restart the Vite dev server. Do not commit the key.",
      },
      mapsErrorCode: "MissingKey",
      request,
    }),
    [request]
  );

  const value = useMemo(
    () => ({ ...(wanted ? loaded : IDLE_STATE), request }),
    [wanted, loaded, request]
  );

  if (!googleApiKey) {
    return (
      <GoogleMapsContext.Provider value={missingValue}>
        {children}
      </GoogleMapsContext.Provider>
    );
  }

  return (
    <GoogleMapsContext.Provider value={value}>
      {children}
      {wanted ? (
        <Suspense fallback={null}>
          <GoogleMapsScriptLoader onState={setLoaded} />
        </Suspense>
      ) : null}
    </GoogleMapsContext.Provider>
  );
}

export function MapsUnavailableNotice({ minHeight = 400 }) {
  const { mapsError, mapsErrorCode } = useGoogleMaps();
  if (!mapsError && !mapsErrorCode) {
    // No error: the map script is still loading (it starts when a map page opens).
    return (
      <div
        role="status"
        style={{ minHeight, height: minHeight, display: "grid", placeItems: "center" }}
      >
        <span className="jd-field__hint">Loading map…</span>
      </div>
    );
  }
  const title =
    mapsErrorCode === "MissingKey"
      ? "Google Maps is not configured"
      : mapsErrorCode
        ? `Google Maps error: ${mapsErrorCode}`
        : "Google Maps is unavailable";

  return (
    <div
      role="alert"
      style={{
        minHeight,
        height: minHeight,
        display: "grid",
        placeItems: "center",
        padding: 24,
        textAlign: "center",
      }}
    >
      <div style={{ display: "grid", gap: 8, maxWidth: 560 }}>
        <strong>{title}</strong>
        <p className="jd-field__hint" style={{ margin: 0 }}>
          {mapsError?.message || GOOGLE_CLOUD_MAPS_SETUP}
        </p>
      </div>
    </div>
  );
}
