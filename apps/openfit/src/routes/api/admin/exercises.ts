import { createFileRoute } from "@tanstack/react-router";
import { requireAdmin } from "@/lib/auth-middleware";
import { createSharedExerciseSchema } from "@/lib/contracts/exercise";
import {
	catalogErrorResponse,
	createExercise,
	ExerciseCatalogError,
	listSharedExercisesPage,
} from "@/lib/exercise-catalog";
import { parseJsonBody, parseSearchParams } from "@/lib/request-helpers";
import { adminExerciseListQuerySchema } from "@/lib/request-schemas";

export const Route = createFileRoute("/api/admin/exercises")({
	server: {
		handlers: {
			GET: async ({ request }: { request: Request }) => {
				try {
					await requireAdmin(request);
					const { searchParams } = new URL(request.url);
					const params = parseSearchParams(
						searchParams,
						adminExerciseListQuerySchema,
					);
					const result = await listSharedExercisesPage(params);
					return Response.json(result);
				} catch (error) {
					if (error instanceof Response) {
						return error;
					}
					return Response.json(
						{ error: "Failed to fetch exercises" },
						{ status: 500 },
					);
				}
			},
			POST: async ({ request }: { request: Request }) => {
				try {
					await requireAdmin(request);
					const body = await parseJsonBody(request, createSharedExerciseSchema);
					const created = await createExercise({ role: "admin" }, body);
					return Response.json({ id: created.id });
				} catch (error) {
					if (error instanceof Response) {
						return error;
					}
					if (error instanceof ExerciseCatalogError) {
						return catalogErrorResponse(error);
					}
					return Response.json(
						{ error: "Failed to create exercise" },
						{ status: 500 },
					);
				}
			},
		},
	},
});

export default Route;
