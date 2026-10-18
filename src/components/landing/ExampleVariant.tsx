"use client";

/**
 * Which version of the example trip the landing page is showing.
 *
 * The hero's toggle (Maya's flight home) sets it, and every section that
 * depends on it follows: the board, the cost lenses and the presence timeline.
 * Without this the page's one interaction ended at the edge of the board.
 *
 * Both versions are rendered on the server by the real solvers and passed in
 * as finished nodes; `ByVariant` only chooses which one is mounted. No solver
 * runs in the browser, and with JavaScript off the page shows the rebooked
 * version throughout, which is what the copy describes.
 */

import { createContext, useContext, useState } from "react";
import type { ExampleVariant } from "@/lib/example-trip";

const VariantContext = createContext<{
    variant: ExampleVariant;
    setVariant: (v: ExampleVariant) => void;
} | null>(null);

export function ExampleVariantProvider({ children }: { children: React.ReactNode }) {
    const [variant, setVariant] = useState<ExampleVariant>("rebooked");
    return (
        <VariantContext.Provider value={{ variant, setVariant }}>{children}</VariantContext.Provider>
    );
}

export function useExampleVariant() {
    const ctx = useContext(VariantContext);
    if (!ctx) throw new Error("useExampleVariant needs an ExampleVariantProvider above it");
    return ctx;
}

/** Mounts the server-rendered node for the version the hero is showing. */
export function ByVariant({
    original,
    rebooked,
}: {
    original: React.ReactNode;
    rebooked: React.ReactNode;
}) {
    const { variant } = useExampleVariant();
    return <>{variant === "original" ? original : rebooked}</>;
}
