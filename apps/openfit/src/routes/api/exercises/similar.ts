import { createFileRoute } from "@tanstack/react-router";
import { getOptionalSession } from "@/lib/auth-middleware";
import { searchExercises } from "@/lib/exercise-catalog";
import { parseSearchParams } from "@/lib/request-helpers";
import { similarExercisesQuerySchema } from "@/lib/request-schemas";

export const Route = createFileRoute("/api/exercises/similar")({
	server: {
		handlers: {
			// GET /api/exercises/similar - Search for similar exercises
			GET: async ({ request }: { request: Request }) => {
				try {
					const session = await getOptionalSession(request);
					const { searchParams } = new URL(request.url);
					const { q, equipmentIds, primaryMuscleIds, exclude, limit } =
						parseSearchParams(searchParams, similarExercisesQuerySchema);
					const results = await searchExercises(
						{ userId: session?.user.id ?? null },
						{
							search: q,
							equipmentIds,
							primaryMuscleIds: primaryMuscleIds ?? [],
							excludeExerciseId: exclude,
							limit,
						},
					);
					return Response.json(results);
				} catch (error) {
					if (error instanceof Response) {
						return error;
					}
					return Response.json(
						{ error: "Failed to load similar exercises" },
						{ status: 500 },
					);
				}
			},
		},
	},
});

export default Route;
