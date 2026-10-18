import { MessageCircle } from "lucide-react";
import { ComingSoon } from "@/components/ComingSoon";

export default function ChatPage() {
    return (
        <ComingSoon title="Chat" icon={MessageCircle} week="Planned">
            Trip chat, with system cards when the overlap window changes or quorum is met.
        </ComingSoon>
    );
}
