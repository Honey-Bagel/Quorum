/**
 * "Download my data": everything tied to the signed-in user, as JSON.
 *
 * Scoped to the session's own user id; there is no parameter to point it at
 * anyone else. Never cached.
 */

import { NotAuthenticatedError, requireUser } from "@/lib/auth";
import { exportAccountData } from "@/lib/account";

export const dynamic = "force-dynamic";

export async function GET() {
    let user;
    try {
        user = await requireUser();
    } catch (error) {
        if (error instanceof NotAuthenticatedError) {
            return new Response("Sign in to download your data.", { status: 401 });
        }
        throw error;
    }

    const data = await exportAccountData(user.id);

    return new Response(JSON.stringify(data, null, 2), {
        headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Content-Disposition": 'attachment; filename="quorum-my-data.json"',
            "Cache-Control": "no-store",
        },
    });
}
