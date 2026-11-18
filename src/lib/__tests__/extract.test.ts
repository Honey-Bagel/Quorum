import { describe, it, expect } from "vitest";
import { toUtcInstant, extractionResultSchema, buildUserMessage } from "../extract";

/**
 * These tests cover the conversion only — no API calls. The network path is
 * exercised manually against real confirmation emails, since the failure mode
 * there is model behaviour, not code.
 */

describe("toUtcInstant", () => {
    it("converts a Pacific daylight-time wall clock to UTC", () => {
        // 24 Oct 2026 is PDT (UTC-7). 11:40pm local -> 06:40Z next day.
        const utc = toUtcInstant("2026-10-24T23:40", "America/Los_Angeles");
        expect(utc?.toISOString()).toBe("2026-10-25T06:40:00.000Z");
    });

    it("converts a Pacific standard-time wall clock to UTC", () => {
        // 24 Nov 2026 is PST (UTC-8). Same wall clock, different offset.
        const utc = toUtcInstant("2026-11-24T23:40", "America/Los_Angeles");
        expect(utc?.toISOString()).toBe("2026-11-25T07:40:00.000Z");
    });

    it("handles a zone east of UTC", () => {
        // Seoul is UTC+9 year-round.
        const utc = toUtcInstant("2026-10-24T18:50", "Asia/Seoul");
        expect(utc?.toISOString()).toBe("2026-10-24T09:50:00.000Z");
    });

    it("handles a half-hour offset zone", () => {
        // Kolkata is UTC+5:30.
        const utc = toUtcInstant("2026-10-24T12:00", "Asia/Kolkata");
        expect(utc?.toISOString()).toBe("2026-10-24T06:30:00.000Z");
    });

    it("handles the hour before a DST spring-forward transition", () => {
        // US DST starts 8 Mar 2026 at 2am local. 1:30am is still PST (UTC-8).
        const utc = toUtcInstant("2026-03-08T01:30", "America/Los_Angeles");
        expect(utc?.toISOString()).toBe("2026-03-08T09:30:00.000Z");
    });

    it("handles the hour after a DST spring-forward transition", () => {
        // 3:30am is PDT (UTC-7).
        const utc = toUtcInstant("2026-03-08T03:30", "America/Los_Angeles");
        expect(utc?.toISOString()).toBe("2026-03-08T10:30:00.000Z");
    });

    it("lands a spring-forward gap time on the same-day post-gap instant", () => {
        // 2:30am on 8 Mar 2026 does not exist in Los Angeles.
        const utc = toUtcInstant("2026-03-08T02:30", "America/Los_Angeles");
        expect(utc).not.toBeNull();
        expect(utc!.toISOString()).toBe("2026-03-08T10:30:00.000Z");
    });

    it("resolves a fall-back overlap to one of the two real instants", () => {
        // 1:30am on 1 Nov 2026 happens twice: 08:30Z (PDT) and 09:30Z (PST).
        const utc = toUtcInstant("2026-11-01T01:30", "America/Los_Angeles");
        expect(["2026-11-01T08:30:00.000Z", "2026-11-01T09:30:00.000Z"]).toContain(
            utc!.toISOString(),
        );
    });

    it("accepts seconds and rejects an unknown zone", () => {
        expect(toUtcInstant("2026-10-24T18:50:00", "Asia/Seoul")?.toISOString()).toBe(
            "2026-10-24T09:50:00.000Z",
        );
        expect(toUtcInstant("2026-10-24T18:50", "Not/AZone")).toBeNull();
    });

    it("returns null rather than guessing when the zone is unknown", () => {
        expect(toUtcInstant("2026-10-24T23:40", null)).toBeNull();
    });

    it("returns null rather than guessing when the time is missing", () => {
        expect(toUtcInstant(null, "America/Los_Angeles")).toBeNull();
    });

    it("returns null on an unparseable date", () => {
        expect(toUtcInstant("next tuesday", "America/Los_Angeles")).toBeNull();
    });
});

describe("extractionResultSchema", () => {
    it("accepts a well-formed extraction", () => {
        const result = extractionResultSchema.safeParse({
            documentType: "flight",
            segments: [
                {
                    kind: "arrival",
                    localDateTime: "2026-10-24T23:40",
                    ianaTimezone: "America/Los_Angeles",
                    origin: "YYZ",
                    destination: "PDX",
                    carrier: "Air Canada",
                    confirmationCode: "AC1234",
                    costCents: 61_200,
                },
            ],
            uncertainFields: [],
            notes: null,
        });
        expect(result.success).toBe(true);
    });

    it("accepts nulls on every uncertain field", () => {
        const result = extractionResultSchema.safeParse({
            documentType: "unknown",
            segments: [
                {
                    kind: "arrival",
                    localDateTime: null,
                    ianaTimezone: null,
                    origin: null,
                    destination: null,
                    carrier: null,
                    confirmationCode: null,
                    costCents: null,
                },
            ],
            uncertainFields: ["localDateTime", "costCents"],
            notes: "Fare covers two travellers.",
        });
        expect(result.success).toBe(true);
    });

    it("carries the fare's currency, normalised, and tolerates a bad one", () => {
        const parse = (currency: unknown) =>
            extractionResultSchema.parse({
                documentType: "flight",
                segments: [
                    {
                        kind: "arrival",
                        localDateTime: null,
                        ianaTimezone: null,
                        origin: null,
                        destination: null,
                        carrier: null,
                        confirmationCode: null,
                        costCents: 12_000,
                        currency,
                    },
                ],
                uncertainFields: [],
                notes: null,
            }).segments[0].currency;

        expect(parse("JPY")).toBe("JPY");
        expect(parse(" eur ")).toBe("EUR");
        expect(parse("yen")).toBe("YEN");
        expect(parse("¥")).toBeNull();
        expect(parse(null)).toBeNull();
        expect(parse(undefined)).toBeNull();
    });

    it("rejects a fractional cost — money must be integer cents", () => {
        const result = extractionResultSchema.safeParse({
            documentType: "flight",
            segments: [{ kind: "arrival", costCents: 612.4 }],
            uncertainFields: [],
        });
        expect(result.success).toBe(false);
    });

    it("rejects a negative fare", () => {
        const result = extractionResultSchema.safeParse({
            documentType: "flight",
            segments: [{ kind: "arrival", costCents: -100 }],
            uncertainFields: [],
        });
        expect(result.success).toBe(false);
    });

    it("rejects a segment kind outside the enum", () => {
        const result = extractionResultSchema.safeParse({
            documentType: "flight",
            segments: [{ kind: "layover" }],
            uncertainFields: [],
        });
        expect(result.success).toBe(false);
    });
});

describe("buildUserMessage", () => {
    it("is the bare text without context", () => {
        expect(buildUserMessage("hello")).toBe("hello");
    });

    it("prefixes trip context and keeps the pasted text", () => {
        const msg = buildUserMessage("PASTED", {
            destination: "Lisbon",
            destinationTimezone: "Europe/Lisbon",
            startDate: "2026-10-24",
            endDate: null,
        });
        expect(msg).toContain("Trip destination: Lisbon");
        expect(msg).toContain("Destination timezone: Europe/Lisbon");
        expect(msg).toContain("Trip starts: 2026-10-24");
        expect(msg).not.toContain("Trip ends");
        expect(msg.endsWith("PASTED")).toBe(true);
    });
});
