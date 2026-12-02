/**
 * Confirmation extraction — design doc § 6, PRODUCT.md principle 4.
 *
 * One structured-output call per pasted confirmation, validated against a
 * schema before it is allowed anywhere near the database.
 *
 * THE RULE: nothing in here writes to the database. It returns a candidate
 * that the UI renders as editable fields for a human to confirm. "Never trust
 * extraction silently" is a product principle, and the only way to enforce it
 * structurally is to make this module incapable of persisting anything.
 */

import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { fromZonedParts } from "@/lib/format";

const MODEL = process.env.ANTHROPIC_MODEL ?? "claude-sonnet-5-5";

/* --- Schema -------------------------------------------------------------- */

export const extractedSegmentSchema = z.object({
    kind: z.enum(["arrival", "departure"]),
    /**
     * Local wall-clock time as written on the confirmation, ISO 8601 without
     * a zone, e.g. "2026-10-24T23:40". The model must not attempt UTC
     * conversion — it does not reliably know the zone, and a wrong guess here
     * corrupts the overlap window silently. We convert using `ianaTimezone`.
     */
    localDateTime: z.string().nullable(),
    /** IANA zone for the airport/city, e.g. "America/Los_Angeles". */
    ianaTimezone: z.string().nullable(),
    origin: z.string().nullable(),
    destination: z.string().nullable(),
    carrier: z.string().nullable(),
    confirmationCode: z.string().nullable(),
    /**
     * Total fare in minor units of `currency` (cents for USD, whole yen for
     * JPY). Null when the confirmation does not state one.
     */
    costCents: z.number().int().nonnegative().nullable(),
    /**
     * ISO 4217 code the fare is priced in, e.g. "JPY". Optional: a missing or
     * malformed code becomes null rather than failing the whole extraction,
     * and the form then keeps its own currency for a human to confirm.
     */
    currency: z
        .string()
        .nullable()
        .optional()
        .transform((v) => (v && /^[A-Za-z]{3}$/.test(v.trim()) ? v.trim().toUpperCase() : null)),
});

export const extractionResultSchema = z.object({
    documentType: z.enum(["flight", "train", "hotel", "unknown"]),
    segments: z.array(extractedSegmentSchema),
    /**
     * Field names the model was unsure about. The UI puts an amber border and
     * a confidence note on exactly these rows (DESIGN.md, parsed-field row).
     */
    uncertainFields: z.array(z.string()),
    notes: z.string().nullable(),
});

export type ExtractedSegment = z.infer<typeof extractedSegmentSchema>;
export type ExtractionResult = z.infer<typeof extractionResultSchema>;

/* --- Prompt -------------------------------------------------------------- */

const SYSTEM_PROMPT = `You extract structured travel details from confirmation emails that a user has pasted in.

Rules:
- Report times exactly as written on the confirmation, as local wall-clock time in ISO 8601 with no timezone suffix (e.g. "2026-10-24T23:40"). Never convert to UTC.
- Separately report the IANA timezone of the airport or city for each segment (e.g. "America/Los_Angeles"). If you cannot determine it confidently, set it to null and list "ianaTimezone" in uncertainFields.
- A round-trip confirmation produces two segments: one "arrival" and one "departure", from the traveller's perspective at the destination.
- Money is an integer in the minor unit of the currency it is priced in, and that currency's ISO 4217 code goes in "currency". $612.40 is costCents 61240 with currency "USD"; ¥12,000 is costCents 12000 with currency "JPY"; €89.50 is 8950 with "EUR". If the currency is not stated or is ambiguous (a bare "$" could be USD, CAD or AUD), give your best reading and list "currency" in uncertainFields. If the total fare is ambiguous or covers multiple travellers, set costCents to null and list "costCents" in uncertainFields.
- Never guess. A null with the field listed in uncertainFields is always better than a confident wrong value — a human reviews every field before it is saved.`;

/* --- Extraction ---------------------------------------------------------- */

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

/**
 * The JSON shape the response is constrained to (structured outputs). Current
 * models reject a forced tool call, so the schema goes in
 * `output_config.format` instead. Every object must say
 * `additionalProperties: false`; every field is listed as required and
 * nullable, so "not on the confirmation" is an explicit null.
 */
const OUTPUT_SCHEMA = {
    type: "object",
    additionalProperties: false,
    properties: {
        documentType: {
            type: "string",
            enum: ["flight", "train", "hotel", "unknown"],
        },
        segments: {
            type: "array",
            items: {
                type: "object",
                additionalProperties: false,
                properties: {
                    kind: { type: "string", enum: ["arrival", "departure"] },
                    localDateTime: {
                        type: ["string", "null"],
                        description: "ISO 8601 local wall-clock, no zone suffix.",
                    },
                    ianaTimezone: { type: ["string", "null"] },
                    origin: { type: ["string", "null"] },
                    destination: { type: ["string", "null"] },
                    carrier: { type: ["string", "null"] },
                    confirmationCode: { type: ["string", "null"] },
                    costCents: {
                        type: ["integer", "null"],
                        description: "Fare in minor units of `currency`.",
                    },
                    currency: {
                        type: ["string", "null"],
                        description: "ISO 4217 code the fare is priced in, e.g. USD, JPY.",
                    },
                },
                required: [
                    "kind",
                    "localDateTime",
                    "ianaTimezone",
                    "origin",
                    "destination",
                    "carrier",
                    "confirmationCode",
                    "costCents",
                    "currency",
                ],
            },
        },
        uncertainFields: { type: "array", items: { type: "string" } },
        notes: { type: ["string", "null"] },
    },
    required: ["documentType", "segments", "uncertainFields", "notes"],
};

/**
 * What the model needs to know about the trip to tell an arrival at the
 * destination from a departure from it. All fields optional: whatever is
 * unknown is simply left out of the message.
 */
export interface TripContext {
    destination?: string | null;
    /** IANA zone of the destination. */
    destinationTimezone?: string | null;
    /** Calendar dates, "2026-10-24". */
    startDate?: string | null;
    endDate?: string | null;
}

/** The user message: optional trip context ahead of the pasted text. */
export function buildUserMessage(text: string, trip?: TripContext): string {
    const lines: string[] = [];
    if (trip?.destination) lines.push(`Trip destination: ${trip.destination}`);
    if (trip?.destinationTimezone) lines.push(`Destination timezone: ${trip.destinationTimezone}`);
    if (trip?.startDate) lines.push(`Trip starts: ${trip.startDate}`);
    if (trip?.endDate) lines.push(`Trip ends: ${trip.endDate}`);

    if (lines.length === 0) return text;

    return [
        "Trip context (use it to decide direction):",
        ...lines,
        "",
        'Mark a leg "arrival" when it ends at the trip destination, and "departure" when it leaves from it. A leg that does neither (a connection elsewhere) should be omitted or listed in uncertainFields.',
        "",
        "Pasted confirmation:",
        text,
    ].join("\n");
}

export class ExtractionError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "ExtractionError";
    }
}

/**
 * Parse a pasted confirmation into a candidate for human review.
 *
 * Returns a candidate; never persists. Callers render the result as editable
 * fields and only write to the database once a human submits the form.
 */
export async function extractConfirmation(
    pastedText: string,
    trip?: TripContext,
): Promise<ExtractionResult> {
    const text = pastedText.trim();

    if (text.length < 20) {
        throw new ExtractionError("That does not look like a confirmation. Paste the full email.");
    }

    // Generous ceiling: real confirmation emails with headers run long, but
    // this bounds cost and stops someone pasting a novel.
    const clipped = text.slice(0, 24_000);

    const response = await client.beta.messages.create({
        model: MODEL,
        // Thinking is on by default and counts toward this ceiling, so leave
        // room; the JSON itself is small.
        max_tokens: 16000,
        system: SYSTEM_PROMPT,
        output_config: {
            // Reading a confirmation is lookup, not deep reasoning; keeps the
            // paste-to-fields wait short.
            effort: "low",
            format: { type: "json_schema", schema: OUTPUT_SCHEMA },
        },
        // If the model declines, the API retries on another model in the same call.
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        messages: [{ role: "user", content: buildUserMessage(clipped, trip) }],
    });

    if (response.stop_reason === "refusal" || response.stop_reason === "max_tokens") {
        throw new ExtractionError("Could not read that confirmation. Enter the details manually.");
    }

    const output = response.content
        .flatMap((block) => (block.type === "text" ? [block.text] : []))
        .join("");

    let json: unknown;
    try {
        json = JSON.parse(output);
    } catch {
        throw new ExtractionError("Could not read that confirmation. Enter the details manually.");
    }

    const parsed = extractionResultSchema.safeParse(json);

    if (!parsed.success) {
        // The model returned something off-schema. Surface it as a normal
        // failure so the UI falls back to manual entry rather than saving junk.
        throw new ExtractionError("Could not read that confirmation. Enter the details manually.");
    }

    return parsed.data;
}

/* --- Conversion to storage ----------------------------------------------- */

/**
 * Turn a reviewed segment into the UTC instant the database stores.
 *
 * Called only after a human has confirmed the fields. Returns null when the
 * date or zone is missing, which the form treats as "still needs input"
 * rather than guessing a value.
 */
export function toUtcInstant(
    localDateTime: string | null,
    ianaTimezone: string | null,
): Date | null {
    if (!localDateTime || !ianaTimezone) return null;

    // Same zone conversion as the rest of the app (invariant 2): delegate to
    // `fromZonedParts`, which uses @date-fns/tz rather than a hand-rolled offset.
    const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?$/.exec(localDateTime.trim());
    if (!m) return null;

    return fromZonedParts(m[1], m[2], ianaTimezone);
}
