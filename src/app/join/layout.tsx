/** Centered card, same as the auth screens — there is no trip shell yet. */
export default function JoinLayout({ children }: { children: React.ReactNode }) {
    return (
        <main id="main" className="min-h-screen flex items-center justify-center p-5">
            <div className="w-full max-w-[440px]">{children}</div>
        </main>
    );
}
