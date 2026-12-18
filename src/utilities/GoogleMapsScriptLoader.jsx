import { useEffect, useMemo, useState } from "react";
import { useJsApiLoader } from "@react-google-maps/api";
import { googleApiKey } from "./URL";
import { GOOGLE_MAPS_LIBRARIES, classifyMapsError } from "./googleMapsConfig";

/**
 * Loads the Google Maps script. Kept in its own file so the maps library (~150 KB)
 * is only downloaded once a page asks for a map — see GoogleMapsProvider.
 */
export default function GoogleMapsScriptLoader({ onState }) {
  const [authError, setAuthError] = useState(null);

  useEffect(() => {
    const previous = window.gm_authFailure;
    window.gm_authFailure = () => {
      setAuthError("AuthFailure");
      if (typeof previous === "function") previous();
    };
    return () => {
      window.gm_authFailure = previous;
    };
  }, []);

  const { isLoaded, loadError } = useJsApiLoader({
    id: "justdry-admin-google-maps",
    googleMapsApiKey: googleApiKey,
    libraries: GOOGLE_MAPS_LIBRARIES,
  });

  const mapsError = useMemo(
    () => classifyMapsError(loadError, authError),
    [loadError, authError]
  );

  const value = useMemo(
    () => ({
      hasApiKey: true,
      isLoaded: Boolean(isLoaded) && !mapsError,
      loadError: loadError || null,
      authError,
      mapsError,
      mapsErrorCode: mapsError?.code ?? null,
    }),
    [isLoaded, loadError, authError, mapsError]
  );

  useEffect(() => {
    onState(value);
  }, [value, onState]);

  return null;
}
