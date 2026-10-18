/**
 * Shown the instant a trip tab is tapped, inside the shell.
 *
 * Every tab is a dynamic route, so without this Next.js waits for the server
 * before showing anything and a tap looks like it did nothing (Next 16 docs,
 * "Dynamic routes without loading.tsx"). With it, the shell stays put and the
 * content area shows the shape that is coming. One neutral skeleton serves every
 * tab: a title, a summary row and a body card, which each screen has.
 */

export default function TripLoading() {
    return (
        <div aria-busy="true" aria-live="polite">
            <span className="q-sr-only">Loading</span>

            <div className="flex flex-wrap items-start justify-between gap-4 mb-6" aria-hidden="true">
                <div className="space-y-2.5">
                    <div className="q-skeleton h-8 w-56" />
                    <div className="q-skeleton h-4 w-72 max-w-[70vw]" />
                </div>
                <div className="q-skeleton h-10 w-32 rounded-lg" />
            </div>

            <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 mb-6" aria-hidden="true">
                {[0, 1, 2, 3].map((i) => (
                    <div key={i} className="q-card p-5 space-y-3">
                        <div className="q-skeleton h-3 w-24" />
                        <div className="q-skeleton h-7 w-20" />
                        <div className="q-skeleton h-3 w-32" />
                    </div>
                ))}
            </div>

            <div className="q-card p-5 sm:p-6 space-y-4" aria-hidden="true">
                <div className="q-skeleton h-4 w-40" />
                {[0, 1, 2, 3, 4].map((i) => (
                    <div key={i} className="flex items-center gap-3">
                        <div className="q-skeleton h-8 w-8 rounded-full shrink-0" />
                        <div className="q-skeleton h-4 flex-1" />
                    </div>
                ))}
            </div>
        </div>
    );
}
