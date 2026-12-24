import { createFileRoute } from "@tanstack/react-router";
import { workoutErrorResponse } from "@/lib/api-resource-helpers";
import { checkSignedIn } from "@/lib/auth-middleware";
import { createSetGroupSchema } from "@/lib/contracts/set-group";
import { parseJsonBody } from "@/lib/request-helpers";
import { addSets, workoutOwner } from "@/lib/workout-plan";
export const Route = createFileRoute("/api/set-groups")({
	server: {
		handlers: {
			// POST /api/set-groups - Add a set group with sets; returns the full workout
			POST: async ({ request }: { request: Request }) => {
				const { session, response } = await checkSignedIn(request);
				if (!session) {
					return response;
				}
				try {
					const {
						type,
						exerciseId,
						numSets = 3,
						...ownerIds
					} = await parseJsonBody(request, createSetGroupSchema);
					const workout = await addSets(
						session.user.id,
						{ owner: workoutOwner(ownerIds), type },
						Array.from({ length: numSets }, () => ({ exerciseId })),
					);
					return Response.json(workout, { status: 201 });
				} catch (error) {
					return workoutErrorResponse(error, "Failed to create set group");
				}
			},
		},
	},
});
export default Route;
