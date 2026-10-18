import Link from "next/link";

export default function NotFound() {
    return (
        <main id="main" className="min-h-screen flex items-center justify-center p-5">
            <div className="w-full max-w-[420px] text-center">
                <h1 className="text-[20px] font-semibold">Not found</h1>
                <p className="q-caption mt-2 mb-5">
                    This page does not exist, or you do not have access to it.
                </p>
                <Link href="/trips" className="q-btn q-btn-secondary">
                    Go to your trips
                </Link>
            </div>
        </main>
    );
}
