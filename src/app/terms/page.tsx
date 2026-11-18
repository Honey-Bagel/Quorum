import Link from "next/link";
import { ContactLine, LegalPage } from "@/components/LegalPage";

export const metadata = {
    title: "Terms of Use · Quorum",
    description: "The terms for using Quorum.",
};

export default function TermsPage() {
    return (
        <LegalPage title="Terms of Use" updated="18 November 2026">
            <p>Quorum is an independent student-run project. By using it you agree to these terms.</p>

            <h2>Using Quorum</h2>
            <ul>
                <li>You must be able to form a binding agreement where you live, and give accurate sign-in details.</li>
                <li>You are responsible for what you enter and for keeping your sign-in link private.</li>
                <li>
                    Anyone in a trip can edit that trip&rsquo;s journeys, expenses and lodging. Only
                    invite people you are comfortable with.
                </li>
                <li>
                    Do not misuse the service: no attempts to break it, overload it, or access other
                    people&rsquo;s trips.
                </li>
            </ul>

            <h2>What Quorum calculates</h2>
            <p>
                Overlap windows, cost burden and settle-up figures are computed from what members
                enter. They are only as accurate as that input and the exchange rates used. Quorum
                does not move money, book travel or hold funds; check any figure before you pay
                anyone.
            </p>

            <h2>Your content</h2>
            <p>
                You keep ownership of what you enter. You give Quorum permission to store and display
                it to the members of your trip so the service works. See the{" "}
                <Link href="/privacy">Privacy Policy</Link> for how it is handled and deleted.
            </p>

            <h2>No warranty</h2>
            <p>
                The service is provided as is, without warranties of any kind, and may change or be
                unavailable at times. To the extent the law allows, we are not liable for missed
                flights, lost bookings, or costs arising from use of, or reliance on, the service.
            </p>

            <h2>Ending your use</h2>
            <p>
                You can stop at any time and delete your account from your{" "}
                <Link href="/account">account page</Link>. We may suspend accounts that abuse the
                service.
            </p>

            <h2>Changes and contact</h2>
            <p>
                If these terms change in a meaningful way, the date above will change. Questions:{" "}
                <ContactLine />.
            </p>
        </LegalPage>
    );
}
