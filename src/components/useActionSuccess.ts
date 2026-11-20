"use client";

/**
 * Run a callback once per successful server-action result.
 *
 * The pattern this replaces —
 *
 *     useEffect(() => { if (state.ok) onClose(); }, [state.ok, onClose]);
 *
 * — loops forever when the parent passes an inline `onClose` and keeps the
 * dialog mounted: closing re-renders the parent, `onClose` gets a new
 * identity, the effect re-runs with `state.ok` still true, and closes again
 * ("Maximum update depth exceeded"). Found in the journeys dialog in a browser
 * test; the same shape was in every dialog.
 *
 * Here the effect depends only on the result object, which `useActionState`
 * replaces on every submission, and remembers the one it already handled. The
 * callback is read through `useEffectEvent`, so its identity never re-triggers
 * anything.
 */

import { useEffect, useEffectEvent, useRef } from "react";

export function useActionSuccess<S extends { ok?: boolean }>(
    state: S,
    onSuccess: (state: S) => void,
) {
    const handled = useRef<S | null>(null);
    const fire = useEffectEvent(onSuccess);

    useEffect(() => {
        if (!state.ok || handled.current === state) return;
        handled.current = state;
        fire(state);
    }, [state]);
}
