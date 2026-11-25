/**
 * The one place a page reads the wall clock.
 *
 * `react-hooks/purity` rejects `Date.now()` during render, including in async
 * Server Components. Reading it through a data function, called once in the
 * page's data section, keeps every derived value (stage, countdowns, the now
 * line) computed from a single instant per request.
 */
export function readClock(): number {
    return Date.now();
}
