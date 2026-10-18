/** The trip list's shape while it loads. */

export default function TripsLoading() {
    return (
        <main id="main" className="q-app min-h-screen p-5 sm:p-8" aria-busy="true">
            <span className="q-sr-only">Loading your trips</span>
            <div className="mx-auto w-full max-w-[720px]" aria-hidden="true">
                <div className="flex items-start justify-between gap-4 mb-7">
                    <div className="space-y-2.5">
                        <div className="q-skeleton h-8 w-40" />
                        <div className="q-skeleton h-4 w-16" />
                    </div>
                    <div className="q-skeleton h-10 w-28 rounded-lg" />
                </div>
                <div className="flex flex-col gap-3">
                    {[0, 1, 2].map((i) => (
                        <div key={i} className="q-card p-5 space-y-2.5">
                            <div className="q-skeleton h-5 w-48" />
                            <div className="q-skeleton h-4 w-64 max-w-full" />
                        </div>
                    ))}
                </div>
            </div>
        </main>
    );
}
