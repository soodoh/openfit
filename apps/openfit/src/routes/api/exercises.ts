import { createFileRoute } from "@tanstack/react-router";
import { getOptionalSession, requireAuth } from "@/lib/auth-middleware";
import { createCustomExerciseSchema } from "@/lib/contracts/exercise";
import {
	browseExercises,
	catalogErrorResponse,
	createExercise,
	ExerciseCatalogError,
} from "@/lib/exercise-catalog";
import { parseJsonBody, parseSearchParams } from "@/lib/request-helpers";
import { exercisesListQuerySchema } from "@/lib/request-schemas";

export const Route = createFileRoute("/api/exercises")({
	server: {
		handlers: {
			GET: async ({ request }: { request: Request }) => {
				try {
					const session = await getOptionalSession(request);
					const { searchParams } = new URL(request.url);
					const params = parseSearchParams(
						searchParams,
						exercisesListQuerySchema,
					);
					const result = await browseExercises(
						{ userId: session?.user.id ?? null },
						params,
					);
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
					const session = await requireAuth(request);
					const body = await parseJsonBody(request, createCustomExerciseSchema);
					const created = await createExercise(
						{ role: "user", userId: session.user.id },
						body,
					);
					return Response.json(created, { status: 201 });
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
