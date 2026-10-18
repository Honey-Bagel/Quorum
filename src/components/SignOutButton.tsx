/**
 * Sign out.
 *
 * A form rather than a link, because signing out is a mutation and must not be
 * reachable by a prefetch or a crawler following a GET.
 */

import { LogOut } from "lucide-react";
import { signOut } from "@/app/(auth)/actions";

export function SignOutButton({ className = "" }: { className?: string }) {
    return (
        <form action={signOut}>
            <button type="submit" className={`q-btn q-btn-quiet ${className}`.trim()}>
                <LogOut size={17} strokeWidth={1.75} aria-hidden="true" />
                <span>Sign out</span>
            </button>
        </form>
    );
}
