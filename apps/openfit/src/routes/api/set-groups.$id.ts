import { createFileRoute } from "@tanstack/react-router";
import { workoutErrorResponse } from "@/lib/api-resource-helpers";
import { checkSignedIn } from "@/lib/auth-middleware";
import { updateSetGroupSchema } from "@/lib/contracts/set-group";
import { parseJsonBody } from "@/lib/request-helpers";
import {
	assertCanEditSetGroup,
	deleteSetGroup,
	updateSetGroup,
} from "@/lib/workout-plan";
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
			// DELETE /api/set-groups/[id] - Delete a set group and its sets; returns the full workout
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
					const workout = await deleteSetGroup(session.user.id, params.id);
					return Response.json(workout);
				} catch (error) {
					return workoutErrorResponse(error, "Failed to delete set group");
				}
			},
		},
	},
});

export default Route;
