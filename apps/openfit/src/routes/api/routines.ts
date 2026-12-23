import { createFileRoute } from "@tanstack/react-router";
import { and, desc, eq, like } from "drizzle-orm";
import { db } from "@/db";
import { schema } from "@/db/schema";
import { workoutErrorResponse } from "@/lib/api-resource-helpers";
import { serializeRoutine } from "@/lib/api-serializers";
import type { CursorPage, RoutineDto } from "@/lib/api-types";
import { checkSignedIn } from "@/lib/auth-middleware";
import { getRoutineDaysWithWeekdays } from "@/lib/data-loaders";
import { parseJsonBody, parseSearchParams } from "@/lib/request-helpers";
import {
	createRoutineSchema,
	routinesListQuerySchema,
} from "@/lib/request-schemas";
import { createRoutine } from "@/lib/routines";

export const Route = createFileRoute("/api/routines")({
	server: {
		handlers: {
			// GET /api/routines - List routines with pagination
			GET: async ({ request }: { request: Request }) => {
				const { session, response } = await checkSignedIn(request);
				if (!session) {
					return response;
				}
				try {
					const { searchParams } = new URL(request.url);
					const {
						cursor,
						limit,
						search: searchTerm,
					} = parseSearchParams(searchParams, routinesListQuerySchema);
					// Build query conditions
					const conditions = [eq(schema.routines.userId, session.user.id)];
					if (searchTerm) {
						conditions.push(like(schema.routines.name, `%${searchTerm}%`));
					}
					// Get routines ordered by most recently updated
					const routines = await db.query.routines.findMany({
						where: and(...conditions),
						orderBy: desc(schema.routines.updatedAt),
						limit: limit + 1,
						offset: cursor ?? 0,
					});
					// Check if there are more results
					const hasMore = routines.length > limit;
					const page = hasMore ? routines.slice(0, limit) : routines;
					// Fetch routine days for each routine
					const routinesWithDays = await Promise.all(
						page.map(async (routine) => {
							const routineDays = await getRoutineDaysWithWeekdays(routine.id);
							return serializeRoutine({
								...routine,
								routineDays,
							});
						}),
					);
					return Response.json({
						page: routinesWithDays,
						isDone: !hasMore,
						continueCursor: hasMore ? String((cursor ?? 0) + limit) : null,
					} satisfies CursorPage<RoutineDto>);
				} catch (error) {
					return workoutErrorResponse(error, "Failed to fetch routines");
				}
			},
			// POST /api/routines - Create routine
			POST: async ({ request }: { request: Request }) => {
				const { session, response } = await checkSignedIn(request);
				if (!session) {
					return response;
				}
				try {
					const body = await parseJsonBody(request, createRoutineSchema);
					return Response.json(await createRoutine(session.user.id, body), {
						status: 201,
					});
				} catch (error) {
					return workoutErrorResponse(error, "Failed to create routine");
				}
			},
		},
	},
});
export default Route;
