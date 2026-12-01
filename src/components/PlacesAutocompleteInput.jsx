import { useEffect, useId, useRef, useState } from "react";
import { useGoogleMaps } from "../utilities/googleMapsConfig";
import styles from "./PlacesAutocompleteInput.module.css";

/**
 * Address / city / country search on the Places API (New).
 *
 * Replaces @react-google-maps/api's <Autocomplete>, which runs the legacy
 * Places API: Google no longer enables it for new Cloud projects, and ours
 * answers REQUEST_DENIED ("You're calling a legacy API, which is not enabled
 * for your project"), so the search never showed suggestions.
 *
 * The picked place is handed over in the legacy shape the pages already read
 * (formatted_address, name, geometry.location.lat()/lng(), address_components
 * with long_name / short_name / types), so their handlers stay as they are.
 *
 * Without Maps (no key, key refused, offline) it is a plain text field.
 */

const DEBOUNCE_MS = 250;

/** New Place → the legacy PlaceResult fields the admin pages use. */
function toLegacyPlace(place) {
  const loc = place.location;
  return {
    name: place.displayName || "",
    formatted_address: place.formattedAddress || "",
    geometry: loc ? { location: { lat: () => loc.lat(), lng: () => loc.lng() } } : undefined,
    address_components: (place.addressComponents || []).map((c) => ({
      long_name: c.longText,
      short_name: c.shortText,
      types: c.types || [],
    })),
  };
}

export default function PlacesAutocompleteInput({
  id,
  value,
  onChange,
  onPlaceSelected,
  placeholder,
  className = "jd-input",
  /** e.g. ["gb"] */
  regionCodes,
  /** e.g. ["(cities)"] or ["country"] */
  primaryTypes,
  disabled = false,
  inputRef,
  "aria-invalid": ariaInvalid,
}) {
  const { isLoaded, mapsError } = useGoogleMaps();
  const listId = useId();
  const [suggestions, setSuggestions] = useState([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [searchFailed, setSearchFailed] = useState(false);
  const libRef = useRef(null);
  const tokenRef = useRef(null);
  const queryRef = useRef(0);
  const skipNextSearch = useRef(false);
  const ownInputRef = useRef(null);
  const input = inputRef || ownInputRef;

  // A failed search (offline, quota) only shows the hint: the next keystroke tries again.
  const ready = isLoaded && !mapsError;

  const lib = async () => {
    if (!libRef.current) libRef.current = await window.google.maps.importLibrary("places");
    return libRef.current;
  };

  useEffect(() => {
    if (!ready || disabled) return undefined;
    if (skipNextSearch.current) {
      skipNextSearch.current = false;
      return undefined;
    }
    const text = String(value || "").trim();
    if (text.length < 2) {
      setSuggestions([]);
      setOpen(false);
      return undefined;
    }
    const n = ++queryRef.current;
    const handle = setTimeout(async () => {
      try {
        const { AutocompleteSuggestion, AutocompleteSessionToken } = await lib();
        if (!tokenRef.current) tokenRef.current = new AutocompleteSessionToken();
        const request = { input: text, sessionToken: tokenRef.current };
        if (regionCodes?.length) request.includedRegionCodes = regionCodes;
        if (primaryTypes?.length) request.includedPrimaryTypes = primaryTypes;
        const { suggestions: found } =
          await AutocompleteSuggestion.fetchAutocompleteSuggestions(request);
        if (n !== queryRef.current) return; // a newer keystroke won
        const list = (found || []).map((s) => s.placePrediction).filter(Boolean);
        setSearchFailed(false);
        setSuggestions(list);
        setActive(-1);
        setOpen(document.activeElement === input.current && list.length > 0);
      } catch (err) {
        console.warn("[PlacesAutocompleteInput] search failed:", err?.message || err);
        if (n === queryRef.current) {
          setSuggestions([]);
          setOpen(false);
          setSearchFailed(true);
        }
      }
    }, DEBOUNCE_MS);
    return () => clearTimeout(handle);
    // regionCodes / primaryTypes are fixed per field; joined so a new array
    // with the same values does not search again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, ready, disabled, (regionCodes || []).join(","), (primaryTypes || []).join(",")]);

  const pick = async (prediction) => {
    setOpen(false);
    setSuggestions([]);
    try {
      const place = prediction.toPlace();
      await place.fetchFields({
        fields: ["displayName", "formattedAddress", "location", "addressComponents"],
      });
      tokenRef.current = null; // the details call ends the billing session
      skipNextSearch.current = true;
      onPlaceSelected?.(toLegacyPlace(place));
    } catch (err) {
      console.warn("[PlacesAutocompleteInput] place details failed:", err?.message || err);
      skipNextSearch.current = true;
      onChange?.(prediction.text?.toString() || value);
    }
  };

  const onKeyDown = (e) => {
    if (!open || !suggestions.length) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => (i + 1) % suggestions.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => (i <= 0 ? suggestions.length - 1 : i - 1));
    } else if (e.key === "Enter" && active >= 0) {
      e.preventDefault();
      pick(suggestions[active]);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  const fallbackHint = Boolean(mapsError) || searchFailed;

  return (
    <div className={styles.wrap}>
      <input
        ref={input}
        id={id}
        className={className}
        value={value || ""}
        placeholder={
          fallbackHint
            ? `${placeholder || "Type the address"} (address search unavailable)`
            : placeholder
        }
        disabled={disabled}
        autoComplete="off"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
        aria-invalid={ariaInvalid}
        onChange={(e) => {
          skipNextSearch.current = false;
          onChange?.(e.target.value);
        }}
        onKeyDown={onKeyDown}
        onFocus={() => suggestions.length && setOpen(true)}
        onBlur={() => setOpen(false)}
      />
      {open ? (
        <div className={styles.menu}>
          <ul id={listId} role="listbox" className={styles.list}>
            {suggestions.map((s, i) => (
              <li
                key={s.placeId || i}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                className={`${styles.option}${i === active ? ` ${styles.active}` : ""}`}
                // mousedown, not click: the input's blur would close the list first.
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(s);
                }}
                onMouseEnter={() => setActive(i)}
              >
                <span className={styles.main}>{s.mainText?.toString() || s.text?.toString()}</span>
                {s.secondaryText ? (
                  <span className={styles.secondary}>{s.secondaryText.toString()}</span>
                ) : null}
              </li>
            ))}
          </ul>
          <div className={styles.attribution}>Powered by Google</div>
        </div>
      ) : null}
    </div>
  );
}
