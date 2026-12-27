import { createFileRoute } from "@tanstack/react-router";
import { requireAdmin } from "@/lib/auth-middleware";
import { updateSharedExerciseSchema } from "@/lib/contracts/exercise";
import {
	deleteExercise,
	ExerciseCatalogError,
	updateExercise,
} from "@/lib/exercise-catalog";
import { parseJsonBody } from "@/lib/request-helpers";

export const Route = createFileRoute("/api/admin/exercises/$id")({
	server: {
		handlers: {
			PATCH: async ({
				request,
				params,
			}: {
				request: Request;
				params: Record<string, string>;
			}) => {
				try {
					await requireAdmin(request);
					const body = await parseJsonBody(request, updateSharedExerciseSchema);
					await updateExercise({ role: "admin" }, params.id, body);
					return Response.json({ success: true });
				} catch (error) {
					if (error instanceof Response) {
						return error;
					}
					if (
						error instanceof ExerciseCatalogError &&
						error.code === "NOT_FOUND"
					) {
						return Response.json({ error: error.message }, { status: 404 });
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
					await requireAdmin(request);
					await deleteExercise({ role: "admin" }, params.id);
					return Response.json({ success: true });
				} catch (error) {
					if (error instanceof Response) {
						return error;
					}
					if (
						error instanceof ExerciseCatalogError &&
						error.code === "NOT_FOUND"
					) {
						return Response.json({ error: error.message }, { status: 404 });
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
