import { and, asc, eq, inArray, min, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { schema } from "@/db/schema";
import type { WorkoutSession as WorkoutSessionRow } from "@/db/schema/workouts";
import type { RoutineDayDetailResult } from "@/lib/api-types";
import { serializeSession, type WorkoutSession } from "@/lib/contracts/session";
import {
	type LoadedSetGroup,
	serializeSetGroup,
} from "@/lib/contracts/set-group";
import { isLoadedExerciseVisible } from "@/lib/exercise-catalog";

export async function getFirstExerciseImageUrls(
	exerciseIds: string[],
): Promise<Map<string, string>> {
	const uniqueExerciseIds = Array.from(new Set(exerciseIds));
	if (uniqueExerciseIds.length === 0) {
		return new Map();
	}

	const firstImageOrders = db
		.select({
			exerciseId: schema.exerciseImages.exerciseId,
			minOrder: min(schema.exerciseImages.order).as("minOrder"),
		})
		.from(schema.exerciseImages)
		.where(inArray(schema.exerciseImages.exerciseId, uniqueExerciseIds))
		.groupBy(schema.exerciseImages.exerciseId)
		.as("first_exercise_image_orders");

	const firstImages = await db
		.select({
			exerciseId: schema.exerciseImages.exerciseId,
			path: schema.exerciseImages.path,
		})
		.from(schema.exerciseImages)
		.innerJoin(
			firstImageOrders,
			and(
				eq(schema.exerciseImages.exerciseId, firstImageOrders.exerciseId),
				eq(schema.exerciseImages.order, firstImageOrders.minOrder),
			),
		)
		.orderBy(asc(schema.exerciseImages.exerciseId));

	return new Map(
		firstImages.map((image) => [image.exerciseId, image.path] as const),
	);
}

export async function withFirstExerciseImageUrls<
	T extends {
		id: string;
	},
>(items: T[]): Promise<Array<T & { imageUrl: string | undefined }>> {
	const imageUrls = await getFirstExerciseImageUrls(
		items.map((item) => item.id),
	);

	return items.map((item) => ({
		...item,
		imageUrl: imageUrls.get(item.id),
	}));
}

export async function getRoutineDaysWithWeekdays(routineId: string) {
	const days = await db.query.routineDays.findMany({
		where: eq(schema.routineDays.routineId, routineId),
		with: {
			weekdays: true,
		},
	});
	return days.map((day) =>
		Object.assign(day, {
			weekdays: day.weekdays.map((w) => w.weekday),
		}),
	);
}

/**
 * The matching set groups in order, each with its ordered sets and their exercise
 * images. A set whose exercise its user may not see has none.
 */
export async function getSetGroupsWithSets(
	where: SQL,
): Promise<LoadedSetGroup[]> {
	const setGroups = await db.query.workoutSetGroups.findMany({
		where,
		orderBy: asc(schema.workoutSetGroups.order),
	});
	const setGroupIds = setGroups.map((group) => group.id);
	const sets =
		setGroupIds.length > 0
			? await db.query.workoutSets.findMany({
					where: inArray(schema.workoutSets.setGroupId, setGroupIds),
					orderBy: asc(schema.workoutSets.order),
					with: {
						exercise: true,
						repetitionUnit: true,
						weightUnit: true,
					},
				})
			: [];
	const visibleSets = sets.map((set) => ({
		...set,
		exercise:
			set.exercise &&
			isLoadedExerciseVisible({ userId: set.userId }, set.exercise)
				? set.exercise
				: null,
	}));
	const exerciseImageUrls = await getFirstExerciseImageUrls(
		visibleSets.flatMap((set) => (set.exercise ? [set.exercise.id] : [])),
	);
	const setsWithImages = visibleSets.map((set) => ({
		...set,
		exercise: set.exercise
			? {
					...set.exercise,
					imageUrl: exerciseImageUrls.get(set.exercise.id) ?? null,
				}
			: null,
	}));
	const setsByGroupId = Map.groupBy(setsWithImages, (set) => set.setGroupId);

	return setGroups.map((group) => ({
		...group,
		sets: setsByGroupId.get(group.id) ?? [],
	}));
}

/** The given sessions in full, as every session response returns them. */
export async function withSessionsData(
	sessions: WorkoutSessionRow[],
): Promise<WorkoutSession[]> {
	const uniqueSessionIds = Array.from(
		new Set(sessions.map((session) => session.id)),
	);
	if (uniqueSessionIds.length === 0) {
		return [];
	}

	const setGroups = await getSetGroupsWithSets(
		inArray(schema.workoutSetGroups.sessionId, uniqueSessionIds),
	);
	const setGroupsBySessionId = Map.groupBy(
		setGroups,
		(group) => group.sessionId,
	);

	return sessions.map((session) =>
		serializeSession({
			...session,
			setGroups: setGroupsBySessionId.get(session.id) ?? [],
		}),
	);
}

export async function getSessionsWithData(sessionIds: string[]) {
	const uniqueSessionIds = Array.from(new Set(sessionIds));
	if (uniqueSessionIds.length === 0) {
		return [];
	}

	const sessions = await db.query.workoutSessions.findMany({
		where: inArray(schema.workoutSessions.id, uniqueSessionIds),
	});
	const hydratedSessions = await withSessionsData(sessions);
	const sessionsById = new Map(
		hydratedSessions.map((session) => [session.id, session]),
	);

	return sessionIds.map((sessionId) => sessionsById.get(sessionId) ?? null);
}

export async function getSessionWithData(sessionId: string) {
	const session = await db.query.workoutSessions.findFirst({
		where: eq(schema.workoutSessions.id, sessionId),
	});
	if (!session) {
		return null;
	}

	const [sessionWithData] = await withSessionsData([session]);
	return sessionWithData ?? null;
}

/** A routine day with its routine, weekdays and full plan, as its GET returns it. */
export async function getRoutineDayWithData(routineDayId: string) {
	const routineDay = await db.query.routineDays.findFirst({
		where: eq(schema.routineDays.id, routineDayId),
		with: { routine: true, weekdays: true },
	});
	if (!routineDay) {
		return null;
	}

	const setGroups = await getSetGroupsWithSets(
		eq(schema.workoutSetGroups.routineDayId, routineDayId),
	);
	return {
		...routineDay,
		weekdays: routineDay.weekdays.map(({ weekday }) => weekday),
		setGroups: setGroups.map(serializeSetGroup),
	} satisfies RoutineDayDetailResult;
}
