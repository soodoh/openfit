import { createFileRoute } from "@tanstack/react-router";
import { workoutErrorResponse } from "@/lib/api-resource-helpers";
import type { MutationSuccessResult } from "@/lib/api-types";
import { checkSignedIn } from "@/lib/auth-middleware";
import { deleteGym, getGym, updateGym } from "@/lib/gyms";
import { parseJsonBody } from "@/lib/request-helpers";
import { updateGymSchema } from "@/lib/request-schemas";

export const Route = createFileRoute("/api/gyms/$id")({
	server: {
		handlers: {
			// GET /api/gyms/[id] - Get single gym
			GET: async ({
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
					return Response.json(await getGym(session.user.id, params.id));
				} catch (error) {
					return workoutErrorResponse(error, "Failed to load gym");
				}
			},
			// PATCH /api/gyms/[id] - Update gym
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
					const body = await parseJsonBody(request, updateGymSchema);
					return Response.json(
						await updateGym(session.user.id, params.id, body),
					);
				} catch (error) {
					return workoutErrorResponse(error, "Failed to update gym");
				}
			},
			// DELETE /api/gyms/[id] - Delete gym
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
					deleteGym(session.user.id, params.id);
					return Response.json({
						success: true,
					} satisfies MutationSuccessResult);
				} catch (error) {
					return workoutErrorResponse(error, "Failed to delete gym");
				}
			},
		},
	},
});

export default Route;
