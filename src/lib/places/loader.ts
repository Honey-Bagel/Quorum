/**
 * Loads the Google Maps JavaScript API once, lazily, and only in the browser.
 *
 * `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` is read at build time. When it is blank
 * every map feature falls back to text, so callers check `mapsEnabled()` first
 * and treat a rejected `loadGoogleMaps()` the same way: degrade, never throw.
 *
 * No server imports here: this file is used from "use client" components.
 */

const KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? "";

/** Optional Map ID (Cloud Console > Map Management) for styled vector maps. */
export const MAP_ID = process.env.NEXT_PUBLIC_GOOGLE_MAP_ID || "DEMO_MAP_ID";

export function mapsEnabled(): boolean {
    return KEY.trim().length > 0;
}

let pending: Promise<void> | null = null;

export function loadGoogleMaps(): Promise<void> {
    if (!mapsEnabled()) return Promise.reject(new Error("No Google Maps key configured."));
    if (typeof window === "undefined") return Promise.reject(new Error("Browser only."));
    if (typeof window.google?.maps?.importLibrary === "function") return Promise.resolve();

    pending ??= new Promise<void>((resolve, reject) => {
        const script = document.createElement("script");
        script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(
            KEY,
        )}&loading=async&v=weekly`;
        script.async = true;
        script.onload = () => resolve();
        script.onerror = () => {
            pending = null;
            reject(new Error("Google Maps failed to load."));
        };
        document.head.appendChild(script);
    });

    return pending;
}
