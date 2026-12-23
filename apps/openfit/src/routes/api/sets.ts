import { createFileRoute } from "@tanstack/react-router";
import { workoutErrorResponse } from "@/lib/api-resource-helpers";
import { checkSignedIn } from "@/lib/auth-middleware";
import { parseJsonBody } from "@/lib/request-helpers";
import { createSetSchema } from "@/lib/request-schemas";
import { addSets } from "@/lib/workout-plan";
export const Route = createFileRoute("/api/sets")({
	server: {
		handlers: {
			// POST /api/sets - Add sets to a set group; returns the full workout
			POST: async ({ request }: { request: Request }) => {
				const { session, response } = await checkSignedIn(request);
				if (!session) {
					return response;
				}
				try {
					const {
						setGroupId,
						exerciseId,
						exerciseIds = [],
						...values
					} = await parseJsonBody(request, createSetSchema);
					// The schema accepts exactly one of the two forms.
					const sets = (exerciseId ? [exerciseId] : exerciseIds).map((id) => ({
						...values,
						exerciseId: id,
					}));
					const workout = await addSets(session.user.id, { setGroupId }, sets);
					return Response.json(workout, { status: 201 });
				} catch (error) {
					return workoutErrorResponse(error, "Failed to create set");
				}
			},
		},
	},
});

export default Route;
