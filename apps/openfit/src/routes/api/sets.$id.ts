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
import { updateSetSchema } from "@/lib/request-schemas";
import { assertCanEditSet, updateSet } from "@/lib/workout-plan";
export const Route = createFileRoute("/api/sets/$id")({
	server: {
		handlers: {
			// PATCH /api/sets/[id] - Update a set; returns the full workout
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
					assertCanEditSet(session.user.id, params.id);
					const body = await parseJsonBody(request, updateSetSchema);
					const workout = await updateSet(session.user.id, params.id, body);
					return Response.json(workout);
				} catch (error) {
					return workoutErrorResponse(error, "Failed to update set");
				}
			},
			// DELETE /api/sets/[id] - Delete set (also deletes set group if last set)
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
					const set = await db.query.workoutSets.findFirst({
						where: eq(schema.workoutSets.id, id),
					});
					if (!set) {
						return Response.json({ error: "Set not found" }, { status: 404 });
					}
					if (set.userId !== session.user.id) {
						return Response.json({ error: "Unauthorized" }, { status: 403 });
					}
					const setGroupId = set.setGroupId;
					// Delete the set
					await db
						.delete(schema.workoutSets)
						.where(eq(schema.workoutSets.id, id));
					// Check if there are any remaining sets in the set group
					const remainingSets = await db.query.workoutSets.findFirst({
						where: eq(schema.workoutSets.setGroupId, setGroupId),
					});
					// If no remaining sets, delete the set group
					if (!remainingSets) {
						await db
							.delete(schema.workoutSetGroups)
							.where(eq(schema.workoutSetGroups.id, setGroupId));
						return Response.json({ success: true, setGroupDeleted: true });
					}
					return Response.json({ success: true, setGroupDeleted: false });
				} catch {
					return Response.json(
						{ error: "Failed to delete set" },
						{ status: 500 },
					);
				}
			},
		},
	},
});

export default Route;
