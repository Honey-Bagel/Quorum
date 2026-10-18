/**
 * IANA timezone options for the trip form.
 *
 * Invariant 2: a trip stores a real IANA zone name, never a UTC offset, so
 * DST transitions during the trip resolve correctly. The list is a curated
 * shortlist plus whatever the runtime supports, so an unusual destination is
 * still reachable.
 */

/** Common destinations first — most groups pick one of these. */
const SHORTLIST = [
    "America/Los_Angeles",
    "America/Denver",
    "America/Chicago",
    "America/New_York",
    "America/Toronto",
    "America/Vancouver",
    "America/Mexico_City",
    "Europe/London",
    "Europe/Dublin",
    "Europe/Paris",
    "Europe/Berlin",
    "Europe/Madrid",
    "Europe/Amsterdam",
    "Asia/Tokyo",
    "Asia/Seoul",
    "Asia/Singapore",
    "Asia/Hong_Kong",
    "Asia/Dubai",
    "Australia/Sydney",
    "Australia/Melbourne",
    "Pacific/Auckland",
    "UTC",
];

/**
 * Every zone this runtime knows, when it can tell us. Node 22 and modern
 * browsers support `supportedValuesOf`; older runtimes fall back to the
 * shortlist alone rather than throwing.
 */
function allZones(): string[] {
    try {
        const supported = (
            Intl as unknown as { supportedValuesOf?: (k: string) => string[] }
        ).supportedValuesOf?.("timeZone");
        return supported ?? [];
    } catch {
        return [];
    }
}

/** Shortlist first, then everything else alphabetically, no duplicates. */
export function timezoneOptions(): { value: string; label: string }[] {
    const rest = allZones().filter((z) => !SHORTLIST.includes(z));
    return [...SHORTLIST, ...rest].map((value) => ({
        value,
        label: value.replace(/_/g, " "),
    }));
}

/** Whether a string is a zone this runtime can actually resolve. */
export function isValidTimezone(zone: string) {
    if (!zone) return false;
    try {
        new Intl.DateTimeFormat("en-US", { timeZone: zone });
        return true;
    } catch {
        return false;
    }
}
