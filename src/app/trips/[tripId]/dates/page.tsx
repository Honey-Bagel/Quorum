/**
 * Date poll. Invariant 5: `loadDatePoll` starts with `requireMembership`
 * rather than trusting the layout that already ran it.
 *
 * Dates are calendar dates throughout; no timezone is involved anywhere.
 */

import { loadDatePoll } from "@/lib/date-poll-data";
import { DatePollScreen } from "@/components/DatePollScreen";

export const metadata = { title: "Dates" };

export default async function DatesPage({
    params,
}: {
    params: Promise<{ tripId: string }>;
}) {
    const { tripId } = await params;
    const poll = await loadDatePoll(tripId);

    return <DatePollScreen poll={poll} />;
}
