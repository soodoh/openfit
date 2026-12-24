import { createFileRoute } from "@tanstack/react-router";
import { workoutErrorResponse } from "@/lib/api-resource-helpers";
import { checkSignedIn } from "@/lib/auth-middleware";
import { finishSessionSchema } from "@/lib/contracts/session";
import { parseJsonBody } from "@/lib/request-helpers";
import { finishSession } from "@/lib/workout-plan";

export const Route = createFileRoute("/api/sessions/$id/finish")({
	server: {
		handlers: {
			// POST /api/sessions/[id]/finish - Finish session, optionally updating or saving its routine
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
					const body = await parseJsonBody(request, finishSessionSchema);
					const finished = await finishSession(
						session.user.id,
						params.id,
						body,
					);
					return Response.json(finished);
				} catch (error) {
					return workoutErrorResponse(error, "Failed to finish session");
				}
			},
		},
	},
});

export default Route;
