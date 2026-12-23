import { createFileRoute } from "@tanstack/react-router";
import { eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { db } from "@/db";
import { schema } from "@/db/schema";
import {
	loadRoutineDayWithRelations,
	requireOwnedRoutineDay,
	workoutErrorResponse,
} from "@/lib/api-resource-helpers";
import { serializeRoutineDay } from "@/lib/api-serializers";
import type { MutationSuccessResult } from "@/lib/api-types";
import {
	type AuthSession,
	checkSignedIn,
	requireAuth,
} from "@/lib/auth-middleware";
import { getRoutineDayWithData } from "@/lib/data-loaders";
import { parseJsonBody } from "@/lib/request-helpers";
import { updateRoutineDaySchema } from "@/lib/request-schemas";

export const Route = createFileRoute("/api/routine-days/$id")({
	server: {
		handlers: {
			// GET /api/routine-days/[id] - Get single routine day with full data
			GET: async ({
				request,
				params,
			}: {
				request: Request;
				params: Record<string, string>;
			}) => {
				const { session, response } = await checkSignedIn(request);
				if (!session) {
					return response;
				}
				const { id } = params;
				try {
					const ownership = await requireOwnedRoutineDay(session.user.id, id);
					if (ownership.status !== 200) {
						return Response.json(
							{ error: ownership.error },
							{ status: ownership.status },
						);
					}
					return Response.json(await getRoutineDayWithData(id));
				} catch (error) {
					return workoutErrorResponse(error, "Failed to fetch routine day");
				}
			},
			// PATCH /api/routine-days/[id] - Update routine day
			PATCH: async ({
				request,
				params,
			}: {
				request: Request;
				params: Record<string, string>;
			}) => {
				let session: NonNullable<AuthSession>;
				try {
					session = await requireAuth(request);
				} catch (error) {
					if (error instanceof Response) {
						return error;
					}
					return Response.json({ error: "Unauthorized" }, { status: 401 });
				}
				const { id } = params;
				try {
					const ownership = await requireOwnedRoutineDay(session.user.id, id);
					if (ownership.status !== 200) {
						return Response.json(
							{ error: ownership.error },
							{ status: ownership.status },
						);
					}
					const body = await parseJsonBody(request, updateRoutineDaySchema);
					const { description, weekdays } = body;
					// Update routine day
					await db
						.update(schema.routineDays)
						.set({
							...(description !== undefined && {
								description,
							}),
							updatedAt: new Date(),
						})
						.where(eq(schema.routineDays.id, id));
					// Update weekdays if provided
					if (weekdays !== undefined) {
						// Delete existing weekdays
						await db
							.delete(schema.routineDayWeekdays)
							.where(eq(schema.routineDayWeekdays.routineDayId, id));
						// Create new weekdays
						for (const weekday of weekdays) {
							await db.insert(schema.routineDayWeekdays).values({
								id: nanoid(),
								routineDayId: id,
								weekday,
							});
						}
					}
					// Fetch updated routine day
					const updated = await loadRoutineDayWithRelations(id);
					if (!updated) {
						return Response.json(
							{ error: "Routine day not found" },
							{ status: 404 },
						);
					}
					return Response.json(serializeRoutineDay(updated));
				} catch (error) {
					if (error instanceof Response) {
						return error;
					}
					return Response.json(
						{ error: "Failed to update routine day" },
						{ status: 500 },
					);
				}
			},
			// DELETE /api/routine-days/[id] - Delete routine day (cascades)
			DELETE: async ({
				request,
				params,
			}: {
				request: Request;
				params: Record<string, string>;
			}) => {
				let session: NonNullable<AuthSession>;
				try {
					session = await requireAuth(request);
				} catch (error) {
					if (error instanceof Response) {
						return error;
					}
					return Response.json({ error: "Unauthorized" }, { status: 401 });
				}
				const { id } = params;
				try {
					const ownership = await requireOwnedRoutineDay(session.user.id, id);
					if (ownership.status !== 200) {
						return Response.json(
							{ error: ownership.error },
							{ status: ownership.status },
						);
					}
					// Delete routine day (cascades to weekdays, set groups, sets via FK)
					await db
						.delete(schema.routineDays)
						.where(eq(schema.routineDays.id, id));
					return Response.json({
						success: true,
					} satisfies MutationSuccessResult);
				} catch {
					return Response.json(
						{ error: "Failed to delete routine day" },
						{ status: 500 },
					);
				}
			},
		},
	},
});
export default Route;
