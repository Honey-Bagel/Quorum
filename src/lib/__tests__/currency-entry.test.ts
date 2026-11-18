import { afterEach, describe, it, expect, vi } from "vitest";
import {
    CURRENCIES,
    conversionNote,
    formatRate,
    isSupportedCurrency,
    readCurrencyField,
    reusableRate,
} from "../currency-entry";
import { fetchRate, toTripCurrency } from "../fx";
import { cleanPaypalHandle, cleanVenmoHandle, paypalPayUrl, venmoPayUrl } from "../pay-links";

describe("the currency list", () => {
    it("offers only codes the runtime can format", () => {
        for (const c of CURRENCIES) expect(isSupportedCurrency(c.code)).toBe(true);
    });

    it("reads a form field, defaulting blank to the trip currency", () => {
        expect(readCurrencyField("", "EUR")).toBe("EUR");
        expect(readCurrencyField("jpy", "EUR")).toBe("JPY");
        expect(readCurrencyField("XYZ", "EUR")).toBeNull();
        expect(readCurrencyField("BTC", "EUR")).toBeNull();
    });
});

describe("reusableRate", () => {
    const previous = { originalMinor: 12_000, originalCurrency: "JPY", fxRate: "0.0067", date: "2026-10-24" };

    it("reuses the stored rate when nothing that matters changed", () => {
        expect(reusableRate(previous, { minor: 12_000, currency: "JPY", date: "2026-10-24" })).toBe(
            "0.0067",
        );
    });

    it.each([
        ["the amount", { minor: 12_500, currency: "JPY", date: "2026-10-24" }],
        ["the currency", { minor: 12_000, currency: "EUR", date: "2026-10-24" }],
        ["the date", { minor: 12_000, currency: "JPY", date: "2026-10-25" }],
    ])("fetches afresh when %s changed", (_label, next) => {
        expect(reusableRate(previous, next)).toBeNull();
    });

    it("has nothing to reuse for an entry made in the trip currency", () => {
        expect(
            reusableRate(
                { originalMinor: null, originalCurrency: null, fxRate: null },
                { minor: 100, currency: "JPY" },
            ),
        ).toBeNull();
        expect(reusableRate(null, { minor: 100, currency: "JPY" })).toBeNull();
    });
});

describe("display", () => {
    it("describes a converted amount with its original and rate", () => {
        expect(conversionNote(12_000, "JPY", "0.0067")).toBe("¥12,000 · converted at 0.0067");
        expect(conversionNote(null, null, null)).toBeNull();
    });

    it("prints rates to four significant figures", () => {
        expect(formatRate("0.0067123")).toBe("0.006712");
        expect(formatRate(1.08453)).toBe("1.085");
    });
});

describe("fx", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    const respond = (body: unknown, status = 200) =>
        vi.fn<(url: string) => Promise<Response>>(
            async () => new Response(JSON.stringify(body), { status }),
        );

    it("needs no request for an entry in the trip currency", async () => {
        const fetchMock = respond({});
        vi.stubGlobal("fetch", fetchMock);
        const result = await toTripCurrency({ input: "318.40", currency: "USD", tripCurrency: "USD" });
        expect(result).toEqual({
            ok: true,
            cents: 31_840,
            originalMinor: null,
            originalCurrency: null,
            fxRate: null,
        });
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it("converts once at the fetched historical rate and keeps the original", async () => {
        const fetchMock = respond({ amount: 1, base: "JPY", date: "2025-10-24", rates: { USD: 0.0067 } });
        vi.stubGlobal("fetch", fetchMock);

        const result = await toTripCurrency({
            input: "12,000",
            currency: "JPY",
            tripCurrency: "USD",
            date: "2025-10-24",
        });

        expect(result).toEqual({
            ok: true,
            cents: 8_040,
            originalMinor: 12_000,
            originalCurrency: "JPY",
            fxRate: "0.0067",
        });
        expect(String(fetchMock.mock.calls[0][0])).toBe(
            "https://api.frankfurter.app/2025-10-24?from=JPY&to=USD",
        );
    });

    it("reuses the stored rate on an unchanged edit without fetching", async () => {
        const fetchMock = respond({});
        vi.stubGlobal("fetch", fetchMock);

        const result = await toTripCurrency({
            input: "12000",
            currency: "JPY",
            tripCurrency: "USD",
            date: "2025-10-24",
            previous: { originalMinor: 12_000, originalCurrency: "JPY", fxRate: "0.0065", date: "2025-10-24" },
        });

        expect(result).toMatchObject({ ok: true, cents: 7_800, fxRate: "0.0065" });
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it("returns a readable error, never a throw, when no rate can be fetched", async () => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.stubGlobal(
            "fetch",
            vi.fn(async () => {
                throw new Error("network down");
            }),
        );

        const result = await toTripCurrency({ input: "50", currency: "EUR", tripCurrency: "USD" });
        expect(result.ok).toBe(false);
        if (result.ok) return;
        expect(result.error).toMatch(/Enter the amount in USD/);
    });

    it("treats an unexpected body or status as no rate", async () => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.stubGlobal("fetch", respond({ rates: {} }));
        expect(await fetchRate("EUR", "USD")).toBeNull();
        vi.stubGlobal("fetch", respond({ message: "not found" }, 404));
        expect(await fetchRate("EUR", "USD", "2025-01-01")).toBeNull();
    });

    it("rejects an amount with more decimals than the currency has", async () => {
        const result = await toTripCurrency({ input: "1200.5", currency: "JPY", tripCurrency: "USD" });
        expect(result).toMatchObject({ ok: false, field: "amount" });
    });
});

describe("pay links", () => {
    it("cleans handles and refuses anything that could steer the URL", () => {
        expect(cleanVenmoHandle("@maya-chen")).toBe("maya-chen");
        expect(cleanVenmoHandle("maya/../evil")).toBeNull();
        expect(cleanVenmoHandle("")).toBeNull();
        expect(cleanPaypalHandle("https://paypal.me/MayaChen")).toBe("MayaChen");
        expect(cleanPaypalHandle("Maya Chen")).toBeNull();
        expect(cleanPaypalHandle("evil.com#")).toBeNull();
    });

    it("builds a Venmo link only for a USD amount", () => {
        expect(
            venmoPayUrl({ handle: "maya", amountMinor: 1_250, currency: "USD", note: "Kumoricon & co" }),
        ).toBe("https://venmo.com/?txn=pay&recipients=maya&amount=12.50&note=Kumoricon+%26+co");
        expect(venmoPayUrl({ handle: "maya", amountMinor: 1_250, currency: "EUR", note: "x" })).toBeNull();
    });

    it("builds a PayPal.me link in the trip currency's own minor units", () => {
        expect(paypalPayUrl({ handle: "Maya", amountMinor: 12_000, currency: "JPY" })).toBe(
            "https://www.paypal.com/paypalme/Maya/12000JPY",
        );
        expect(paypalPayUrl({ handle: "Maya", amountMinor: 0, currency: "USD" })).toBeNull();
    });
});
