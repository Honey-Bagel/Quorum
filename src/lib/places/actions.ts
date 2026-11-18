"use server";

/**
 * Tiny lookup endpoint the destination field calls after a place is picked, so
 * the timezone table stays on the server. Requires a signed-in user so it is
 * not an open utility; it reads and writes nothing.
 */

import { requireUser } from "@/lib/auth";
import { timezoneForCoords } from "./timezone";

export async function timezoneForPlace(lat: number, lng: number): Promise<string | null> {
    await requireUser();
    if (typeof lat !== "number" || typeof lng !== "number") return null;
    return timezoneForCoords(lat, lng);
}
