/**
 * The currency picker every money form shares.
 *
 * A plain native select: it is the most reliable control there is on a phone,
 * and the list is short enough (the currencies the rate source publishes) not
 * to need search. The trip's own currency is listed first and marked, because
 * it is the one that needs no conversion.
 *
 * No hooks and no I/O, so it renders inside client forms and server pages
 * alike. Imports only the pure `currency-entry.ts`.
 */

import { CURRENCIES } from "@/lib/currency-entry";

export function CurrencySelect({
    id,
    name = "currency",
    value,
    defaultValue,
    onChange,
    tripCurrency,
    label = "Currency",
    labelClassName,
    hideLabel = false,
    compact = false,
    disabled,
    className = "",
    describedBy,
}: {
    id: string;
    name?: string;
    value?: string;
    defaultValue?: string;
    onChange?: (code: string) => void;
    /** Listed first and marked "trip currency". Omit on the trip form itself. */
    tripCurrency?: string;
    label?: string;
    /** Overrides the label's class, to match a form's own field labels. */
    labelClassName?: string;
    hideLabel?: boolean;
    /** Codes only ("EUR"), for a narrow select beside an amount field. */
    compact?: boolean;
    disabled?: boolean;
    className?: string;
    describedBy?: string;
}) {
    const ordered = tripCurrency
        ? [
              ...CURRENCIES.filter((c) => c.code === tripCurrency),
              ...CURRENCIES.filter((c) => c.code !== tripCurrency),
          ]
        : CURRENCIES;

    return (
        <div className={className}>
            <label
                htmlFor={id}
                className={hideLabel ? "q-sr-only" : (labelClassName ?? "q-label")}
            >
                {label}
            </label>
            <select
                id={id}
                name={name}
                value={value}
                defaultValue={value === undefined ? defaultValue : undefined}
                onChange={onChange ? (e) => onChange(e.target.value) : undefined}
                disabled={disabled}
                aria-describedby={describedBy}
                className={`q-input tabular ${hideLabel || labelClassName ? "" : "mt-1.5"}`}
            >
                {ordered.map((c) => (
                    <option key={c.code} value={c.code}>
                        {compact
                            ? c.code
                            : `${c.code} — ${c.name}${
                                  tripCurrency && c.code === tripCurrency ? " (trip currency)" : ""
                              }`}
                    </option>
                ))}
            </select>
        </div>
    );
}
