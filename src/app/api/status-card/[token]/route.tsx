/**
 * The trip status card image, attached to every Discord post (see
 * `src/lib/status-card.ts` for the token and what may be shown).
 *
 * No session: Discord fetches it anonymously. The signed token is the only
 * gate, and a bad one gets a 404 indistinguishable from a missing trip. The
 * card is drawn from the same public set as the invite preview: trip name,
 * destination, dates and commitment counts. One seat per member in that
 * member's own colour (no name attached): filled for booked, a dashed ring
 * for pledged, a faint ring for undecided, with the counts said in words
 * beside them (invariant 6). The line follows the trip's stage: a booking
 * tally while the group decides, "happening now" or "over" after that.
 */

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { memberships, segments, trips } from "@/db/schema";
import { markDataUri } from "@/components/BrandMark";
import { memberToneHex } from "@/components/Avatar";
import { inviteDates } from "@/lib/invite-preview";
import { listPledges, toQuorumMembers } from "@/lib/commitment";
import { buildQuorumModel } from "@/lib/quorum";
import { deriveStage } from "@/lib/stage";
import { readClock } from "@/lib/clock";
import { inZone } from "@/lib/format";
import { STAGE_NAME, stageLine, verifyStatusCardToken } from "@/lib/status-card";

const size = { width: 1200, height: 630 };
const fontDir = join(process.cwd(), "node_modules/@fontsource/inter/files");

const INK = "#1f1d24";
const MUTED = "#6b6873";
const ACCENT = "#5b3fd4";
const TINT = "#efebfd";
const GROUND = "#faf9f7";
const BORDER = "#d6d3cc";

export async function GET(
    _request: Request,
    { params }: { params: Promise<{ token: string }> },
) {
    const { token } = await params;
    const tripId = verifyStatusCardToken(token);
    if (!tripId) return new Response("Not found.", { status: 404 });

    const [trip] = await db
        .select({
            name: trips.name,
            destination: trips.destination,
            zone: trips.destinationTimezone,
            startDate: trips.startDate,
            endDate: trips.endDate,
        })
        .from(trips)
        .where(eq(trips.id, tripId));
    if (!trip) return new Response("Not found.", { status: 404 });

    const [roster, pledgeRows, legs] = await Promise.all([
        db
            .select({
                membershipId: memberships.id,
                commitmentState: memberships.commitmentState,
                colorIndex: memberships.colorIndex,
            })
            .from(memberships)
            .where(eq(memberships.tripId, tripId)),
        listPledges(tripId),
        db
            .select({ kind: segments.kind, at: segments.datetimeUtc })
            .from(segments)
            .innerJoin(memberships, eq(memberships.id, segments.membershipId))
            .where(eq(memberships.tripId, tripId)),
    ]);

    const counts = {
        total: roster.length,
        committed: roster.filter((s) => s.commitmentState === "committed").length,
        pledged: roster.filter((s) => s.commitmentState === "pledged").length,
        out: roster.filter((s) => s.commitmentState === "out").length,
    };

    // The same stage the overview shows, from the same pure function.
    const now = readClock();
    const today = inZone(now, trip.zone, "yyyy-MM-dd");
    const arrivals = legs.filter((l) => l.kind === "arrival").map((l) => l.at.getTime());
    const departures = legs.filter((l) => l.kind === "departure").map((l) => l.at.getTime());
    const stage = deriveStage({
        startDate: trip.startDate,
        endDate: trip.endDate,
        today,
        nowMs: now,
        quorumMet: buildQuorumModel(toQuorumMembers(roster, pledgeRows)).met,
        committedCount: counts.committed,
        firstArrivalMs: arrivals.length ? Math.min(...arrivals) : null,
        lastDepartureMs: departures.length ? Math.max(...departures) : null,
    });
    const dayOf = (s: string) => {
        const [y, m, d] = s.split("-").map(Number);
        return Date.UTC(y, m - 1, d) / 86_400_000;
    };
    const day =
        trip.startDate && trip.endDate
            ? {
                  number: dayOf(today) - dayOf(trip.startDate) + 1,
                  count: dayOf(trip.endDate) - dayOf(trip.startDate) + 1,
              }
            : null;

    // Seats in a fixed order so the picture reads left to right as progress.
    const order = { committed: 0, pledged: 1, interested: 2, out: 3 } as const;
    // Only while the line states the counts: seats with no words beside
    // them would carry booking state in fill style alone (invariant 6).
    const showSeats = stage === "forming" || stage === "booking";
    const seats = showSeats
        ? [...roster]
              .sort((a, b) => order[a.commitmentState] - order[b.commitmentState])
              .slice(0, 12)
        : [];

    const [regular, semibold, bold] = await Promise.all(
        [400, 600, 700].map((w) => readFile(join(fontDir, `inter-latin-${w}-normal.woff`))),
    );

    const dates = inviteDates(trip.startDate, trip.endDate);
    const titleSize = trip.name.length > 40 ? 54 : trip.name.length > 24 ? 66 : 80;

    const image = new ImageResponse(
        (
            <div
                style={{
                    width: "100%",
                    height: "100%",
                    display: "flex",
                    flexDirection: "column",
                    background: GROUND,
                    color: INK,
                    fontFamily: "Inter",
                    padding: "60px 64px",
                }}
            >
                <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse renders <img>, not next/image */}
                    <img src={markDataUri({ size: 48, id: "sc" })} width={48} height={48} alt="" />
                    <span style={{ fontSize: 30, fontWeight: 700, letterSpacing: "-0.02em" }}>Quorum</span>
                    <span
                        style={{
                            marginLeft: "auto",
                            fontSize: 22,
                            fontWeight: 600,
                            color: ACCENT,
                            background: TINT,
                            borderRadius: 999,
                            padding: "8px 18px",
                        }}
                    >
                        {STAGE_NAME[stage]}
                    </span>
                </div>

                <div style={{ display: "flex", flexDirection: "column", marginTop: "auto" }}>
                    <div
                        style={{
                            display: "flex",
                            fontSize: titleSize,
                            fontWeight: 600,
                            lineHeight: 1.05,
                            letterSpacing: "-0.035em",
                        }}
                    >
                        {trip.name}
                    </div>
                    <div style={{ display: "flex", marginTop: 20, fontSize: 30, color: MUTED }}>
                        {[trip.destination, dates].filter(Boolean).join("  ·  ")}
                    </div>
                </div>

                <div
                    style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 28,
                        marginTop: 44,
                        paddingTop: 32,
                        borderTop: `2px solid ${BORDER}`,
                    }}
                >
                    <div style={{ display: seats.length ? "flex" : "none", gap: 10 }}>
                        {seats.map((seat, i) => {
                            const tone = memberToneHex(seat.colorIndex);
                            const state = seat.commitmentState;
                            return (
                                <div
                                    key={i}
                                    style={{
                                        width: 40,
                                        height: 40,
                                        borderRadius: 999,
                                        display: "flex",
                                        background: state === "committed" ? tone : "transparent",
                                        border:
                                            state === "committed"
                                                ? `3px solid ${tone}`
                                                : state === "pledged"
                                                  ? `3px dashed ${tone}`
                                                  : `3px solid ${BORDER}`,
                                        opacity: state === "out" ? 0.35 : 1,
                                    }}
                                />
                            );
                        })}
                    </div>
                    <span style={{ fontSize: 32, fontWeight: 600 }}>{stageLine(stage, counts, day)}</span>
                </div>
            </div>
        ),
        {
            ...size,
            fonts: [
                { name: "Inter", data: regular, weight: 400, style: "normal" },
                { name: "Inter", data: semibold, weight: 600, style: "normal" },
                { name: "Inter", data: bold, weight: 700, style: "normal" },
            ],
        },
    );

    // Each post asks for a new `?v=`, so a short cache is enough; the card
    // must not outlive the state it describes by much.
    image.headers.set("Cache-Control", "public, max-age=60");
    return image;
}
