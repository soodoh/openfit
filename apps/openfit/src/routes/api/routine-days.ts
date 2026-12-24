import { createFileRoute } from "@tanstack/react-router";
import { and, eq, like } from "drizzle-orm";
import { db } from "@/db";
import { schema } from "@/db/schema";
import { workoutErrorResponse } from "@/lib/api-resource-helpers";
import { serializeRoutineDay } from "@/lib/api-serializers";
import { checkSignedIn, getOptionalSession } from "@/lib/auth-middleware";
import {
	createRoutineDaySchema,
	routineDaysListQuerySchema,
} from "@/lib/contracts/routine-day";
import { parseJsonBody, parseSearchParams } from "@/lib/request-helpers";
import { createRoutineDay } from "@/lib/routines";

export const Route = createFileRoute("/api/routine-days")({
	server: {
		handlers: {
			// GET /api/routine-days - Search routine days
			GET: async ({ request }: { request: Request }) => {
				const session = await getOptionalSession(request);
				if (!session) {
					return Response.json([]);
				}
				try {
					const { searchParams } = new URL(request.url);
					const { search: searchTerm, limit } = parseSearchParams(
						searchParams,
						routineDaysListQuerySchema,
					);
					// Build query conditions
					const conditions = [eq(schema.routineDays.userId, session.user.id)];
					if (searchTerm) {
						conditions.push(
							like(schema.routineDays.description, `%${searchTerm}%`),
						);
					}
					const days = await db.query.routineDays.findMany({
						where: and(...conditions),
						limit,
						with: {
							routine: true,
							weekdays: true,
						},
					});
					const result = days.map(serializeRoutineDay);
					return Response.json(result);
				} catch (error) {
					return workoutErrorResponse(error, "Failed to fetch routine days");
				}
			},
			// POST /api/routine-days - Create routine day
			POST: async ({ request }: { request: Request }) => {
				const { session, response } = await checkSignedIn(request);
				if (!session) {
					return response;
				}
				try {
					const body = await parseJsonBody(request, createRoutineDaySchema);
					return Response.json(await createRoutineDay(session.user.id, body), {
						status: 201,
					});
				} catch (error) {
					return workoutErrorResponse(error, "Failed to create routine day");
				}
			},
		},
	},
});
export default Route;
