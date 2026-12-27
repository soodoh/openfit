import { createFileRoute } from "@tanstack/react-router";
import { getOptionalSession, requireAuth } from "@/lib/auth-middleware";
import { updateCustomExerciseSchema } from "@/lib/contracts/exercise";
import {
	deleteExercise,
	ExerciseCatalogError,
	getExerciseDetail,
	updateExercise,
} from "@/lib/exercise-catalog";
import { parseJsonBody } from "@/lib/request-helpers";

function catalogErrorResponse(error: ExerciseCatalogError): Response {
	const status = error.code === "NOT_FOUND" ? 404 : 403;
	return Response.json({ error: error.message }, { status });
}

export const Route = createFileRoute("/api/exercises/$id")({
	server: {
		handlers: {
			GET: async ({
				request,
				params,
			}: {
				request: Request;
				params: Record<string, string>;
			}) => {
				try {
					const session = await getOptionalSession(request);
					const exercise = await getExerciseDetail(
						{ userId: session?.user.id ?? null },
						params.id,
					);
					if (!exercise) {
						return Response.json(
							{ error: "Exercise not found" },
							{ status: 404 },
						);
					}
					return Response.json(exercise);
				} catch (error) {
					if (error instanceof Response) {
						return error;
					}
					return Response.json(
						{ error: "Failed to fetch exercise" },
						{ status: 500 },
					);
				}
			},
			PATCH: async ({
				request,
				params,
			}: {
				request: Request;
				params: Record<string, string>;
			}) => {
				try {
					const session = await requireAuth(request);
					const body = await parseJsonBody(request, updateCustomExerciseSchema);
					await updateExercise(
						{ role: "user", userId: session.user.id },
						params.id,
						body,
					);
					return Response.json({ success: true });
				} catch (error) {
					if (error instanceof Response) {
						return error;
					}
					if (error instanceof ExerciseCatalogError) {
						return catalogErrorResponse(error);
					}
					return Response.json(
						{ error: "Failed to update exercise" },
						{ status: 500 },
					);
				}
			},
			DELETE: async ({
				request,
				params,
			}: {
				request: Request;
				params: Record<string, string>;
			}) => {
				try {
					const session = await requireAuth(request);
					await deleteExercise(
						{ role: "user", userId: session.user.id },
						params.id,
					);
					return Response.json({ success: true });
				} catch (error) {
					if (error instanceof Response) {
						return error;
					}
					if (error instanceof ExerciseCatalogError) {
						return catalogErrorResponse(error);
					}
					return Response.json(
						{ error: "Failed to delete exercise" },
						{ status: 500 },
					);
				}
			},
		},
	},
});

export default Route;
