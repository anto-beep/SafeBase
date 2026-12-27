import { useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { MapPin } from "@phosphor-icons/react";

/**
 * AddressAutocomplete, Australian-biased Google Places address picker.
 *
 * Loads the Google Places JS API on first mount (idempotent across the app)
 * using REACT_APP_GOOGLE_PLACES_API_KEY. Falls back to a plain text input if
 * the key is missing or the API fails to load, the field still works.
 *
 * Value contract: a string (the formatted_address). For callers that need
 * lat/lng later, listen to onSelect (receives the full place payload).
 */

const GOOGLE_KEY = process.env.REACT_APP_GOOGLE_PLACES_API_KEY;
let _loaderPromise = null;

export function loadGooglePlaces() {
  if (typeof window === "undefined") return Promise.reject(new Error("ssr"));
  if (window.google?.maps?.places) return Promise.resolve(window.google);
  if (!GOOGLE_KEY) return Promise.reject(new Error("no-key"));
  if (_loaderPromise) return _loaderPromise;
  _loaderPromise = new Promise((resolve, reject) => {
    const cb = `__safebase_gmaps_${Math.random().toString(36).slice(2)}`;
    window[cb] = () => {
      resolve(window.google);
      try { delete window[cb]; } catch { /* */ }
    };
    const s = document.createElement("script");
    s.src = `https://maps.googleapis.com/maps/api/js?key=${GOOGLE_KEY}&libraries=places&callback=${cb}`;
    s.async = true;
    s.onerror = () => reject(new Error("script-load"));
    document.head.appendChild(s);
  });
  return _loaderPromise;
}


const STATE_RX = /\b(NSW|VIC|QLD|WA|SA|TAS|ACT|NT|New South Wales|Victoria|Queensland|Western Australia|South Australia|Tasmania|Australian Capital Territory|Northern Territory)\b/i;
const LONG = { "new south wales": "NSW", victoria: "VIC", queensland: "QLD", "western australia": "WA", "south australia": "SA", tasmania: "TAS", "australian capital territory": "ACT", "northern territory": "NT" };

// Australian state or territory from an address: named state first, then the postcode range.
export function stateFromAddress(text) {
  const t = String(text || "");
  const m = t.match(STATE_RX);
  if (m) return LONG[m[1].toLowerCase()] || m[1].toUpperCase();
  const pc = t.match(/\b(\d{4})\b(?!.*\b\d{4}\b)/);
  if (!pc) return null;
  const n = parseInt(pc[1], 10);
  if ((n >= 200 && n <= 299) || (n >= 2600 && n <= 2618) || (n >= 2900 && n <= 2920)) return "ACT";
  if (n >= 1000 && n <= 2999) return "NSW";
  if ((n >= 3000 && n <= 3999) || (n >= 8000 && n <= 8999)) return "VIC";
  if ((n >= 4000 && n <= 4999) || (n >= 9000 && n <= 9999)) return "QLD";
  if (n >= 5000 && n <= 5999) return "SA";
  if (n >= 6000 && n <= 6999) return "WA";
  if (n >= 7000 && n <= 7999) return "TAS";
  if (n >= 800 && n <= 999) return "NT";
  return null;
}

export function AddressAutocomplete({
  value,
  onChange,
  onSelect,
  placeholder = "Start typing address…",
  testId = "address-autocomplete",
  required,
  disabled,
  onState,
}) {
  const inputRef = useRef(null);
  const acRef = useRef(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(null);
  const onStateRef = useRef(onState);
  onStateRef.current = onState;

  useEffect(() => {
    let cancelled = false;
    loadGooglePlaces()
      .then((g) => {
        if (cancelled || !inputRef.current) return;
        try {
          const ac = new g.maps.places.Autocomplete(inputRef.current, {
            componentRestrictions: { country: ["au"] },
            fields: ["formatted_address", "geometry", "address_components", "place_id"],
            types: ["address"],
          });
          ac.addListener("place_changed", () => {
            const place = ac.getPlace();
            const formatted = place?.formatted_address || inputRef.current?.value || "";
            onChange?.(formatted);
            onSelect?.(place);
            const comp = (place?.address_components || []).find((c) => c.types?.includes("administrative_area_level_1"));
            const st = comp?.short_name || stateFromAddress(formatted);
            if (st) onStateRef.current?.(st);
          });
          acRef.current = ac;
          setLoaded(true);
        } catch (e) {
          setError(e?.message || "ac-init");
        }
      })
      .catch((e) => setError(e?.message || "no-key"));
    return () => { cancelled = true; };
  }, []);

  return (
    <div className="relative" data-testid={testId}>
      <MapPin
        size={14}
        weight="bold"
        className="absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"
      />
      <Input
        ref={inputRef}
        type="text"
        value={value || ""}
        onChange={(e) => { onChange?.(e.target.value); const st = stateFromAddress(e.target.value); if (st) onState?.(st); }}
        placeholder={placeholder}
        required={required}
        disabled={disabled}
        className="pl-7 h-10 rounded-md border-border-strong"
        data-testid={`${testId}-input`}
        autoComplete="off"
      />
      {!loaded && !error && GOOGLE_KEY && (
        <div className="absolute right-2 top-1/2 -translate-y-1/2 text-[9px] text-muted-foreground">
          loading…
        </div>
      )}
      {error && (
        <div
          className="text-[10px] text-amber-700 mt-1"
          data-testid={`${testId}-fallback`}
          title={`Autocomplete unavailable: ${error}`}
        >
          Manual entry (autocomplete unavailable)
        </div>
      )}
    </div>
  );
}

export default AddressAutocomplete;
