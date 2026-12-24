import { createFileRoute } from "@tanstack/react-router";
import { workoutErrorResponse } from "@/lib/api-resource-helpers";
import type { MutationSuccessResult } from "@/lib/api-types";
import { checkSignedIn } from "@/lib/auth-middleware";
import { updateRoutineDaySchema } from "@/lib/contracts/routine-day";
import { parseJsonBody } from "@/lib/request-helpers";
import {
	deleteRoutineDay,
	getRoutineDay,
	updateRoutineDay,
} from "@/lib/routines";

export const Route = createFileRoute("/api/routine-days/$id")({
	server: {
		handlers: {
			// GET /api/routine-days/[id] - Get single routine day with full data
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
					return Response.json(await getRoutineDay(session.user.id, params.id));
				} catch (error) {
					return workoutErrorResponse(error, "Failed to fetch routine day");
				}
			},
			// PATCH /api/routine-days/[id] - Update routine day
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
					const body = await parseJsonBody(request, updateRoutineDaySchema);
					return Response.json(
						await updateRoutineDay(session.user.id, params.id, body),
					);
				} catch (error) {
					return workoutErrorResponse(error, "Failed to update routine day");
				}
			},
			// DELETE /api/routine-days/[id] - Delete routine day (cascades)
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
					deleteRoutineDay(session.user.id, params.id);
					return Response.json({
						success: true,
					} satisfies MutationSuccessResult);
				} catch (error) {
					return workoutErrorResponse(error, "Failed to delete routine day");
				}
			},
		},
	},
});
export default Route;
