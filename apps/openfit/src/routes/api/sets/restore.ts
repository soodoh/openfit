import { createFileRoute } from "@tanstack/react-router";
import { workoutErrorResponse } from "@/lib/api-resource-helpers";
import { checkSignedIn } from "@/lib/auth-middleware";
import { parseJsonBody } from "@/lib/request-helpers";
import { restoreSetSchema } from "@/lib/request-schemas";
import { restoreSet } from "@/lib/workout-plan";
export const Route = createFileRoute("/api/sets/restore")({
	server: {
		handlers: {
			// POST /api/sets/restore - Put a deleted set back; returns the full workout
			POST: async ({ request }: { request: Request }) => {
				const { session, response } = await checkSignedIn(request);
				if (!session) {
					return response;
				}
				try {
					const body = await parseJsonBody(request, restoreSetSchema);
					const workout = await restoreSet(session.user.id, body);
					return Response.json(workout);
				} catch (error) {
					return workoutErrorResponse(error, "Failed to restore set");
				}
			},
		},
	},
});

export default Route;
