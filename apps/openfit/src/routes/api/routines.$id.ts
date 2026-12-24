import { createFileRoute } from "@tanstack/react-router";
import { workoutErrorResponse } from "@/lib/api-resource-helpers";
import type { MutationSuccessResult } from "@/lib/api-types";
import { checkSignedIn } from "@/lib/auth-middleware";
import { updateRoutineSchema } from "@/lib/contracts/routine";
import { parseJsonBody } from "@/lib/request-helpers";
import { deleteRoutine, getRoutine, updateRoutine } from "@/lib/routines";

export const Route = createFileRoute("/api/routines/$id")({
	server: {
		handlers: {
			// GET /api/routines/[id] - Get single routine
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
					return Response.json(await getRoutine(session.user.id, params.id));
				} catch (error) {
					return workoutErrorResponse(error, "Failed to fetch routine");
				}
			},
			// PATCH /api/routines/[id] - Update routine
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
					const body = await parseJsonBody(request, updateRoutineSchema);
					return Response.json(
						await updateRoutine(session.user.id, params.id, body),
					);
				} catch (error) {
					return workoutErrorResponse(error, "Failed to update routine");
				}
			},
			// DELETE /api/routines/[id] - Delete routine (cascades)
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
					deleteRoutine(session.user.id, params.id);
					return Response.json({
						success: true,
					} satisfies MutationSuccessResult);
				} catch (error) {
					return workoutErrorResponse(error, "Failed to delete routine");
				}
			},
		},
	},
});
export default Route;
