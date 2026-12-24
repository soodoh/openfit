import { createFileRoute } from "@tanstack/react-router";
import { workoutErrorResponse } from "@/lib/api-resource-helpers";
import { checkSignedIn } from "@/lib/auth-middleware";
import { replaceExerciseSchema } from "@/lib/contracts/set-group";
import { parseJsonBody } from "@/lib/request-helpers";
import { assertCanEditSetGroup, replaceExercise } from "@/lib/workout-plan";
export const Route = createFileRoute("/api/set-groups/$id/replace-exercise")({
	server: {
		handlers: {
			// POST /api/set-groups/[id]/replace-exercise - Replace a set group's exercise; returns the full workout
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
					const { exerciseId } = await parseJsonBody(
						request,
						replaceExerciseSchema,
					);
					const workout = await replaceExercise(
						session.user.id,
						params.id,
						exerciseId,
					);
					return Response.json(workout);
				} catch (error) {
					return workoutErrorResponse(error, "Failed to replace exercise");
				}
			},
		},
	},
});

export default Route;
