import { createFileRoute } from "@tanstack/react-router";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { schema } from "@/db/schema";
import {
	type AnalyticsExerciseMetadata,
	computeDashboardAnalytics,
} from "@/lib/analytics";
import { checkSignedIn } from "@/lib/auth-middleware";
import { isLoadedExerciseVisible } from "@/lib/exercise-catalog";
import { loadPerformanceSetRows } from "@/lib/performance-set-rows";
import { loadDisplayWeightUnit } from "@/lib/profile-weight-unit";

/** Names and muscles of the exercises `userId` may see; the rest have no entry. */
async function loadExerciseMetadata(
	userId: string,
	exerciseIds: string[],
): Promise<Map<string, AnalyticsExerciseMetadata>> {
	const metadata = new Map<string, AnalyticsExerciseMetadata>();
	if (exerciseIds.length === 0) {
		return metadata;
	}

	const [exerciseRows, primaryMuscleRows] = await Promise.all([
		db
			.select({
				id: schema.exercises.id,
				name: schema.exercises.name,
				createdByUserId: schema.exercises.createdByUserId,
			})
			.from(schema.exercises)
			.where(inArray(schema.exercises.id, exerciseIds)),
		db
			.select({
				exerciseId: schema.exercisePrimaryMuscles.exerciseId,
				muscleGroupId: schema.muscleGroups.id,
				muscleGroupName: schema.muscleGroups.name,
			})
			.from(schema.exercisePrimaryMuscles)
			.innerJoin(
				schema.muscleGroups,
				eq(schema.exercisePrimaryMuscles.muscleGroupId, schema.muscleGroups.id),
			)
			.where(inArray(schema.exercisePrimaryMuscles.exerciseId, exerciseIds)),
	]);

	for (const exercise of exerciseRows) {
		if (!isLoadedExerciseVisible({ userId }, exercise)) {
			continue;
		}
		metadata.set(exercise.id, {
			name: exercise.name,
			primaryMuscles: [],
		});
	}

	for (const row of primaryMuscleRows) {
		const entry = metadata.get(row.exerciseId);
		if (entry) {
			entry.primaryMuscles.push({
				id: row.muscleGroupId,
				name: row.muscleGroupName,
			});
		}
	}

	return metadata;
}

// GET /api/dashboard/analytics - Get progress analytics, volume tracking, and personal records
export const Route = createFileRoute("/api/dashboard/analytics")({
	server: {
		handlers: {
			GET: async ({ request }: { request: Request }) => {
				const { session, response } = await checkSignedIn(request);
				if (!session) {
					return response;
				}

				try {
					const [rows, unit] = await Promise.all([
						loadPerformanceSetRows(session.user.id),
						loadDisplayWeightUnit(session.user.id),
					]);
					const exerciseIds = [...new Set(rows.map((row) => row.exerciseId))];
					const exercises = await loadExerciseMetadata(
						session.user.id,
						exerciseIds,
					);

					const analytics = computeDashboardAnalytics(rows, {
						unit,
						exercises,
						now: new Date(),
					});
					return Response.json(analytics);
				} catch {
					return Response.json(
						{ error: "Failed to fetch dashboard analytics" },
						{ status: 500 },
					);
				}
			},
		},
	},
});

export default Route;
