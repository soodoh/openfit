import { createFileRoute } from "@tanstack/react-router";
import { workoutErrorResponse } from "@/lib/api-resource-helpers";
import { checkSignedIn } from "@/lib/auth-middleware";
import { reorderSetGroupsSchema } from "@/lib/contracts/set-group";
import { parseJsonBody } from "@/lib/request-helpers";
import { reorderSetGroups } from "@/lib/workout-plan";
export const Route = createFileRoute("/api/set-groups/reorder")({
	server: {
		handlers: {
			// POST /api/set-groups/reorder - Reorder set groups; returns the full workout
			POST: async ({ request }: { request: Request }) => {
				const { session, response } = await checkSignedIn(request);
				if (!session) {
					return response;
				}
				try {
					const { setGroupIds } = await parseJsonBody(
						request,
						reorderSetGroupsSchema,
					);
					const workout = await reorderSetGroups(session.user.id, setGroupIds);
					return Response.json(workout);
				} catch (error) {
					return workoutErrorResponse(error, "Failed to reorder set groups");
				}
			},
		},
	},
});

export default Route;
