import { eq } from "drizzle-orm";
import { db } from "@/db";
import { schema } from "@/db/schema";
import { auth } from "@/lib/auth";
export type AuthSession = Awaited<ReturnType<typeof auth.api.getSession>>;
export async function getSession(request: Request): Promise<AuthSession> {
	return auth.api.getSession({ headers: request.headers });
}
export async function requireAuth(
	request: Request,
): Promise<NonNullable<AuthSession>> {
	const session = await getSession(request);
	if (!session) {
		throw Response.json({ error: "Unauthorized" }, { status: 401 });
	}
	return session;
}
export type SignInCheck =
	| { session: NonNullable<AuthSession>; response?: undefined }
	| { session?: undefined; response: Response };

/**
 * The sign-in check for API route handlers: the session, or the response to
 * return as-is (the 401 `requireAuth` throws, or a 401 when the check itself fails).
 */
export async function checkSignedIn(request: Request): Promise<SignInCheck> {
	try {
		return { session: await requireAuth(request) };
	} catch (error) {
		if (error instanceof Response) {
			return { response: error };
		}
		return {
			response: Response.json({ error: "Unauthorized" }, { status: 401 }),
		};
	}
}

export async function requireAdmin(
	request: Request,
): Promise<NonNullable<AuthSession>> {
	const session = await requireAuth(request);
	const profile = await db.query.userProfiles.findFirst({
		where: eq(schema.userProfiles.userId, session.user.id),
	});
	if (profile?.role !== "ADMIN") {
		throw Response.json({ error: "Forbidden" }, { status: 403 });
	}
	return session;
}
export async function getOptionalSession(
	request: Request,
): Promise<AuthSession> {
	return getSession(request);
}
