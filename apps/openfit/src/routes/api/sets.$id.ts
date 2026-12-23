import { createFileRoute } from "@tanstack/react-router";
import { workoutErrorResponse } from "@/lib/api-resource-helpers";
import { checkSignedIn } from "@/lib/auth-middleware";
import { parseJsonBody } from "@/lib/request-helpers";
import { updateSetSchema } from "@/lib/request-schemas";
import { assertCanEditSet, deleteSet, updateSet } from "@/lib/workout-plan";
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
			// DELETE /api/sets/[id] - Delete a set, and its group if that empties it; returns the full workout
			DELETE: async ({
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
					const workout = await deleteSet(session.user.id, params.id);
					return Response.json(workout);
				} catch (error) {
					return workoutErrorResponse(error, "Failed to delete set");
				}
			},
		},
	},
});

export default Route;
