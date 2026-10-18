/**
 * Landing page.
 *
 * Signed-in users go straight to their trips. Everyone else sees Quorum
 * computing on one example trip: the hero is that trip as an arrivals board,
 * and each section below is a real component fed by the real solvers
 * (`src/lib/example-trip.ts`). Nothing here is a screenshot, and no figure is
 * typed by hand.
 */

import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { buildExampleModel, money, type ExampleModel } from "@/lib/example-trip";
import { ArrivalsBoard, type BoardVersion } from "@/components/landing/ArrivalsBoard";
import { ByVariant, ExampleVariantProvider } from "@/components/landing/ExampleVariant";
import {
    CloseSection,
    CostSection,
    LandingFooter,
    LandingHeader,
    PledgeSection,
    ToolsSection,
    WindowSection,
    WorksSection,
} from "@/components/landing/LandingSections";

const START = "/sign-in?next=/trips/new";

function boardVersion(m: ExampleModel): BoardVersion {
    const name = (id: string | undefined) => id ?? "";
    return {
        rows: m.board.map((r) => ({ ...r, totalCostLabel: money(r.totalCents) })),
        windowLabel: m.windowLabel ?? "No window",
        windowRange: m.windowRange ?? "",
        windowHours: m.windowHours ?? 0,
        gatingText: m.timeline.gatingText ?? "",
        spread: money(m.cost.spreadCents),
        // Both versions share one day axis (it snaps to whole days), so the
        // two bands are directly comparable when the toggle swaps them.
        band: {
            startPct: m.timeline.band?.startPct ?? 0,
            endPct: m.timeline.band?.endPct ?? 0,
            days: m.timeline.days,
        },
        highest: `${name(m.burden.highest?.firstName)} ${money(m.burden.rows[0].totalCents)}`,
        lowest: `${name(m.burden.lowest?.firstName)} ${money(m.burden.rows[m.burden.rows.length - 1].totalCents)}`,
    };
}

export default async function Home() {
    if (await getSessionUser()) redirect("/trips");

    const original = buildExampleModel("original");
    const rebooked = buildExampleModel("rebooked");
    const mayaLeaves = (m: ExampleModel) => m.board.find((r) => r.firstName === "Maya")!.leaves;

    return (
        <>
            <LandingHeader />

            {/* The hero toggle drives every section that depends on Maya's flight. */}
            <ExampleVariantProvider>
                <main id="main">
                    {/* ===== Hero ===== */}
                    <div className="mx-auto w-full max-w-[1200px] px-4 sm:px-8 pt-6 pb-20 sm:pt-14 lg:pb-28 grid gap-7 sm:gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14 lg:items-center">
                        <div>
                            <h1 className="q-display">Everyone arrives from somewhere different.</h1>
                            <p className="q-lead mt-4 sm:mt-5 max-w-[46ch]">
                                Other tools split the bill evenly and call it fair. Quorum knows
                                what the trip actually cost each person, and when you&apos;re all
                                actually in the same place.
                            </p>
                            <div className="mt-6 sm:mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
                                <Link href={START} className="q-btn q-btn-primary px-5 py-3 text-[15px]">
                                    Start a trip
                                </Link>
                                <p className="q-caption max-w-[30ch]">
                                    Got an invite link? Open it and you&apos;re straight in.
                                </p>
                            </div>
                        </div>

                        <ArrivalsBoard
                            versions={{ original: boardVersion(original), rebooked: boardVersion(rebooked) }}
                            leaveLabels={{ original: mayaLeaves(original), rebooked: mayaLeaves(rebooked) }}
                        />
                    </div>

                    <div className="mx-auto w-full max-w-[1200px] px-4 sm:px-8 flex flex-col gap-24 sm:gap-32 pb-24 sm:pb-32">
                        <ByVariant
                            original={<CostSection model={original} />}
                            rebooked={<CostSection model={rebooked} />}
                        />
                        <ByVariant
                            original={<WindowSection model={original} />}
                            rebooked={<WindowSection model={rebooked} shrinkFrom={original} />}
                        />
                        <PledgeSection model={rebooked} />
                        <ToolsSection />
                        <WorksSection />
                        <CloseSection />
                    </div>
                </main>
            </ExampleVariantProvider>

            <LandingFooter />
        </>
    );
}
