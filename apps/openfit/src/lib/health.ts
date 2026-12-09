import { sql } from "drizzle-orm";
import { db } from "@/db";
import journal from "@/db/migrations/meta/_journal.json";

const NO_STORE_HEADERS = {
	"content-type": "application/json; charset=utf-8",
	"cache-control": "no-store",
} as const;

/** The process is up and serving requests. */
export function livenessResponse(): Response {
	return new Response(JSON.stringify({ status: "ok" }), {
		status: 200,
		headers: NO_STORE_HEADERS,
	});
}

/** The database opens and has every migration this build ships. */
export async function isReady(): Promise<boolean> {
	try {
		const rows = await db.all<{ applied: number }>(
			sql`select count(*) as applied from __drizzle_migrations`,
		);
		return (rows[0]?.applied ?? 0) >= journal.entries.length;
	} catch {
		return false;
	}
}

export async function readinessResponse(
	ready: () => Promise<boolean> = isReady,
): Promise<Response> {
	const ok = await ready();
	return new Response(JSON.stringify({ status: ok ? "ok" : "unavailable" }), {
		status: ok ? 200 : 503,
		headers: NO_STORE_HEADERS,
	});
}
