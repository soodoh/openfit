import { createFileRoute } from "@tanstack/react-router";
import { workoutErrorResponse } from "@/lib/api-resource-helpers";
import { checkSignedIn } from "@/lib/auth-middleware";
import { parseJsonBody } from "@/lib/request-helpers";
import { reorderSetsSchema } from "@/lib/request-schemas";
import { reorderSets } from "@/lib/workout-plan";
export const Route = createFileRoute("/api/sets/reorder")({
	server: {
		handlers: {
			// POST /api/sets/reorder - Reorder sets within a set group; returns the full workout
			POST: async ({ request }: { request: Request }) => {
				const { session, response } = await checkSignedIn(request);
				if (!session) {
					return response;
				}
				try {
					const { setGroupId, setIds } = await parseJsonBody(
						request,
						reorderSetsSchema,
					);
					const workout = await reorderSets(
						session.user.id,
						setGroupId,
						setIds,
					);
					return Response.json(workout);
				} catch (error) {
					return workoutErrorResponse(error, "Failed to reorder sets");
				}
			},
		},
	},
});

export default Route;
