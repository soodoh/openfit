import { createFileRoute } from "@tanstack/react-router";
import { and, desc, eq, gte, lt } from "drizzle-orm";
import { db } from "@/db";
import { schema } from "@/db/schema";
import { workoutErrorResponse } from "@/lib/api-resource-helpers";
import { checkSignedIn } from "@/lib/auth-middleware";
import { withSessionsData } from "@/lib/data-loaders";
import { parseJsonBody, parseSearchParams } from "@/lib/request-helpers";
import {
	createSessionSchema,
	sessionListQuerySchema,
} from "@/lib/request-schemas";
import { createSession } from "@/lib/workout-plan";
export const Route = createFileRoute("/api/sessions")({
	server: {
		handlers: {
			// GET /api/sessions - List sessions
			GET: async ({ request }: { request: Request }) => {
				const { session, response } = await checkSignedIn(request);
				if (!session) {
					return response;
				}
				try {
					const { searchParams } = new URL(request.url);
					const { startDate, endDate } = parseSearchParams(
						searchParams,
						sessionListQuerySchema,
					);
					// Build query conditions
					const conditions = [
						eq(schema.workoutSessions.userId, session.user.id),
					];
					if (startDate !== undefined && endDate !== undefined) {
						conditions.push(
							gte(schema.workoutSessions.startTime, new Date(startDate)),
						);
						conditions.push(
							lt(schema.workoutSessions.startTime, new Date(endDate)),
						);
					}
					const sessions = await db.query.workoutSessions.findMany({
						where: and(...conditions),
						orderBy: desc(schema.workoutSessions.startTime),
					});
					// If date range specified, return minimal data for calendar
					if (startDate !== undefined && endDate !== undefined) {
						return Response.json(
							sessions.map((s) => ({
								id: s.id,
								createdAt: s.createdAt,
								name: s.name,
								startTime: s.startTime,
								endTime: s.endTime,
								impression: s.impression,
								notes: s.notes,
							})),
						);
					}
					// Otherwise return full data
					const sessionsWithData = await withSessionsData(sessions);
					return Response.json(sessionsWithData);
				} catch (error) {
					if (error instanceof Response) {
						return error;
					}
					return Response.json(
						{ error: "Failed to fetch sessions" },
						{ status: 500 },
					);
				}
			},
			// POST /api/sessions - Create session
			POST: async ({ request }: { request: Request }) => {
				const { session, response } = await checkSignedIn(request);
				if (!session) {
					return response;
				}
				try {
					const body = await parseJsonBody(request, createSessionSchema);
					const created = await createSession(session.user.id, body);
					return Response.json(created, { status: 201 });
				} catch (error) {
					return workoutErrorResponse(error, "Failed to create session");
				}
			},
		},
	},
});
export default Route;
