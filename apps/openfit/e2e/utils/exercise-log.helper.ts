import type { Page } from "@playwright/test";
import { send } from "@/e2e/utils/api.helper";
import type { WorkoutSession } from "@/lib/types";

type Named = { id: string; name: string };

const DAY_MS = 24 * 60 * 60_000;

/**
 * Makes lb the signed-in user's default weight unit, and returns a function
 * that logs one lb set of the exercise in a new session. The session is
 * finished, unless it is today's (0 days ago).
 */
export async function exerciseLogger(page: Page, exerciseName: string) {
	const units = await send<{ repetitionUnits: Named[]; weightUnits: Named[] }>(
		page,
		"get",
		"/api/lookups/units",
	);
	const unitId = (list: Named[], name: string) => {
		const unit = list.find((entry) => entry.name === name);
		if (!unit) throw new Error(`Missing seeded unit ${name}`);
		return unit.id;
	};
	const weightUnitId = unitId(units.weightUnits, "lb");
	const repetitionUnitId = unitId(units.repetitionUnits, "Repetitions");
	await send(page, "patch", "/api/user-profile", {
		defaultWeightUnitId: weightUnitId,
	});
	const { page: found } = await send<{ page: Named[] }>(
		page,
		"get",
		`/api/exercises?limit=100&search=${encodeURIComponent(exerciseName)}`,
	);
	const exercise = found.find(({ name }) => name === exerciseName);
	if (!exercise) throw new Error(`Missing exercise ${exerciseName}`);

	return async (
		sessionName: string,
		{
			daysAgo,
			weight,
			reps,
		}: { daysAgo: number; weight: number; reps: number },
	): Promise<void> => {
		const startTime = Date.now() - daysAgo * DAY_MS;
		const session = await send<WorkoutSession>(page, "post", "/api/sessions", {
			name: sessionName,
			startTime,
			...(daysAgo > 0 && { endTime: startTime + 45 * 60_000 }),
		});
		const { setGroups } = await send<WorkoutSession>(
			page,
			"post",
			"/api/set-groups",
			{ sessionId: session.id, exerciseId: exercise.id, numSets: 1 },
		);
		await send(page, "patch", `/api/sets/${setGroups[0].sets[0].id}`, {
			completed: true,
			reps,
			weight,
			weightUnitId,
			repetitionUnitId,
		});
	};
}
