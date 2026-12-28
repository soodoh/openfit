import { createFileRoute } from "@tanstack/react-router";
import { getOptionalSession } from "@/lib/auth-middleware";
import { searchExercises } from "@/lib/exercise-catalog";
import { parseSearchParams } from "@/lib/request-helpers";
import { exerciseSearchQuerySchema } from "@/lib/request-schemas";

export const Route = createFileRoute("/api/exercises/search")({
	server: {
		handlers: {
			// GET /api/exercises/search - Simple search for autocomplete
			GET: async ({ request }: { request: Request }) => {
				try {
					const session = await getOptionalSession(request);
					const { searchParams } = new URL(request.url);
					const { q, equipmentIds, exclude, unassistedVersionFor, limit } =
						parseSearchParams(searchParams, exerciseSearchQuerySchema);
					const results = await searchExercises(
						{ userId: session?.user.id ?? null },
						{
							search: q,
							equipmentIds,
							excludeExerciseId: exclude,
							unassistedVersionFor,
							limit,
						},
					);
					return Response.json(results);
				} catch (error) {
					if (error instanceof Response) {
						return error;
					}
					return Response.json(
						{ error: "Failed to search exercises" },
						{ status: 500 },
					);
				}
			},
		},
	},
});

export default Route;
