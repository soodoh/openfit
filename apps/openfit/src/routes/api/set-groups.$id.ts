import { createFileRoute } from "@tanstack/react-router";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { schema } from "@/db/schema";
import { workoutErrorResponse } from "@/lib/api-resource-helpers";
import {
	type AuthSession,
	checkSignedIn,
	requireAuth,
} from "@/lib/auth-middleware";
import { parseJsonBody } from "@/lib/request-helpers";
import { updateSetGroupSchema } from "@/lib/request-schemas";
import { assertCanEditSetGroup, updateSetGroup } from "@/lib/workout-plan";
export const Route = createFileRoute("/api/set-groups/$id")({
	server: {
		handlers: {
			// PATCH /api/set-groups/[id] - Update a set group; returns the full workout
			PATCH: async ({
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
				try {
					assertCanEditSetGroup(session.user.id, params.id);
					const body = await parseJsonBody(request, updateSetGroupSchema);
					const workout = await updateSetGroup(
						session.user.id,
						params.id,
						body,
					);
					return Response.json(workout);
				} catch (error) {
					return workoutErrorResponse(error, "Failed to update set group");
				}
			},
			// DELETE /api/set-groups/[id] - Delete set group (cascades sets)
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
					const setGroup = await db.query.workoutSetGroups.findFirst({
						where: eq(schema.workoutSetGroups.id, id),
					});
					if (!setGroup) {
						return Response.json(
							{ error: "Set group not found" },
							{ status: 404 },
						);
					}
					if (setGroup.userId !== session.user.id) {
						return Response.json({ error: "Unauthorized" }, { status: 403 });
					}
					// Delete set group (cascades to sets via FK)
					await db
						.delete(schema.workoutSetGroups)
						.where(eq(schema.workoutSetGroups.id, id));
					return Response.json({ success: true });
				} catch {
					return Response.json(
						{ error: "Failed to delete set group" },
						{ status: 500 },
					);
				}
			},
		},
	},
});

export default Route;
