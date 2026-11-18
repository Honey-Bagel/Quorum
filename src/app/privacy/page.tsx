import Link from "next/link";
import { ContactLine, LegalPage } from "@/components/LegalPage";

export const metadata = {
    title: "Privacy Policy · Quorum",
    description: "What Quorum collects, who processes it, and how to export or delete it.",
};

export default function PrivacyPage() {
    return (
        <LegalPage title="Privacy Policy" updated="18 November 2026">
            <p>
                Quorum is an independent student-run project for coordinating group trips. This page
                says what it collects, why, who handles it on its behalf, and how to get rid of it.
            </p>

            <h2>What we collect</h2>
            <ul>
                <li>Your email address and display name, when you sign in (by email link or Discord).</li>
                <li>
                    Trip data you or other members enter: trip names, destinations and dates, members,
                    journeys (flights and other travel with times, places and costs), lodging,
                    activities, expenses, pledges and chat messages.
                </li>
                <li>
                    Confirmation text you paste to have it read for you. See the next section for what
                    happens to it.
                </li>
                <li>
                    Optional payment handles (Venmo or PayPal) and notification preferences, if you set
                    them.
                </li>
                <li>
                    Basic usage analytics (pages viewed and a few events such as &ldquo;trip
                    created&rdquo;) and error reports. These carry an internal user id, never your
                    email or name, and analytics respects your browser&rsquo;s Do Not Track setting.
                </li>
                <li>
                    Technical data needed to run and protect the service, such as request counts used
                    for rate limiting.
                </li>
            </ul>

            <h2>Pasted confirmations</h2>
            <p>
                When you paste a booking confirmation, the text is sent to Anthropic to be read and
                turned into editable fields. You review every field before anything is saved. The raw
                text is kept with the journey it produced and deleted automatically after 30 days.
                The extracted fields you confirmed stay with your trip until you delete them.
            </p>

            <h2>Who processes data for us</h2>
            <ul>
                <li>Supabase: database and sign-in.</li>
                <li>Vercel: hosting.</li>
                <li>Anthropic: reading pasted confirmations.</li>
                <li>Resend: sending invitation, deadline and notification emails.</li>
                <li>Google Maps and Places: place search and maps for destinations, lodging and activities.</li>
                <li>Discord: only if a trip organizer connects a channel webhook, in which case trip updates are posted there.</li>
                <li>Sentry: error reports.</li>
                <li>PostHog: product analytics.</li>
                <li>Frankfurter: currency exchange rates. Only a currency pair and date are requested; no personal data is sent.</li>
            </ul>

            <h2>What we do not do</h2>
            <p>We do not sell your data, and we do not show advertising.</p>

            <h2>Who can see your trip data</h2>
            <p>
                Members of a trip can see and edit that trip&rsquo;s journeys, expenses and lodging.
                People who are not members cannot.
            </p>

            <h2>Export and deletion</h2>
            <p>
                You can export your data and delete your account from your{" "}
                <Link href="/account">account page</Link>. You can also ask us to do it by writing to{" "}
                <ContactLine />.
            </p>

            <h2>Changes</h2>
            <p>If this policy changes in a meaningful way, the date above will change with it.</p>

            <h2>Contact</h2>
            <p>
                Questions about privacy: <ContactLine />.
            </p>
        </LegalPage>
    );
}
