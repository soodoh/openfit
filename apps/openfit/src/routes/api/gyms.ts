import { createFileRoute } from "@tanstack/react-router";
import { workoutErrorResponse } from "@/lib/api-resource-helpers";
import { checkSignedIn } from "@/lib/auth-middleware";
import { createGym, listGyms } from "@/lib/gyms";
import { parseJsonBody } from "@/lib/request-helpers";
import { createGymSchema } from "@/lib/request-schemas";

export const Route = createFileRoute("/api/gyms")({
	server: {
		handlers: {
			// GET /api/gyms - List user's gyms
			GET: async ({ request }: { request: Request }) => {
				const { session, response } = await checkSignedIn(request);
				if (!session) {
					return response;
				}
				try {
					return Response.json(await listGyms(session.user.id));
				} catch (error) {
					return workoutErrorResponse(error, "Failed to fetch gyms");
				}
			},
			// POST /api/gyms - Create a new gym
			POST: async ({ request }: { request: Request }) => {
				const { session, response } = await checkSignedIn(request);
				if (!session) {
					return response;
				}
				try {
					const body = await parseJsonBody(request, createGymSchema);
					return Response.json(await createGym(session.user.id, body), {
						status: 201,
					});
				} catch (error) {
					return workoutErrorResponse(error, "Failed to create gym");
				}
			},
		},
	},
});
export default Route;
