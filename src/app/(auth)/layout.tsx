/**
 * Auth layout — the centered card used before a session exists.
 *
 * Deliberately not the trip shell: there is no trip to navigate yet.
 */

export default function AuthLayout({ children }: { children: React.ReactNode }) {
    return (
        <main id="main" className="min-h-screen flex items-center justify-center p-5">
            <div className="w-full max-w-[420px]">{children}</div>
        </main>
    );
}
