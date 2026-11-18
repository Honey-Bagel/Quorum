/**
 * Shared frame for /privacy and /terms: the landing's header and footer around
 * a plain reading column.
 */

import { LandingFooter, LandingHeader } from "@/components/landing/LandingSections";

export function ContactLine() {
    const email = process.env.NEXT_PUBLIC_CONTACT_EMAIL;
    if (!email) {
        return <>the project maintainer (a contact address will be published here before launch)</>;
    }
    return (
        <a href={`mailto:${email}`} className="underline">
            {email}
        </a>
    );
}

export function LegalPage({
    title,
    updated,
    children,
}: {
    title: string;
    updated: string;
    children: React.ReactNode;
}) {
    return (
        <>
            <LandingHeader />
            <main id="main" className="mx-auto w-full max-w-[720px] px-4 sm:px-8 py-10 sm:py-14">
                <h1 className="q-page-title">{title}</h1>
                <p className="q-caption mt-2">Last updated {updated}</p>
                <div className="mt-8 flex flex-col gap-4 text-[15px] leading-relaxed [&_h2]:mt-6 [&_h2]:text-[18px] [&_h2]:font-semibold [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:flex [&_ul]:flex-col [&_ul]:gap-1.5 [&_a]:underline">
                    {children}
                </div>
            </main>
            <LandingFooter />
        </>
    );
}
