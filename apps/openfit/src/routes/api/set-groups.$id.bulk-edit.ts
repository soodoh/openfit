import { createFileRoute } from "@tanstack/react-router";
import { workoutErrorResponse } from "@/lib/api-resource-helpers";
import { checkSignedIn } from "@/lib/auth-middleware";
import { bulkEditSetGroupSchema } from "@/lib/contracts/set-group";
import { parseJsonBody } from "@/lib/request-helpers";
import { assertCanEditSetGroup, bulkEditSets } from "@/lib/workout-plan";
export const Route = createFileRoute("/api/set-groups/$id/bulk-edit")({
	server: {
		handlers: {
			// POST /api/set-groups/[id]/bulk-edit - Edit every set in a set group; returns the full workout
			POST: async ({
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
					const body = await parseJsonBody(request, bulkEditSetGroupSchema);
					const workout = await bulkEditSets(session.user.id, params.id, body);
					return Response.json(workout);
				} catch (error) {
					return workoutErrorResponse(error, "Failed to bulk edit");
				}
			},
		},
	},
});

export default Route;
