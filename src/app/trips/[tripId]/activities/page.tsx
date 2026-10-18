import { Calendar } from "lucide-react";
import { ComingSoon } from "@/components/ComingSoon";

export default function ActivitiesPage() {
    return (
        <ComingSoon title="Activities" icon={Calendar} week="Planned">
            Proposals, RSVPs, and a warning when something falls outside the window when everyone is actually there.
        </ComingSoon>
    );
}
