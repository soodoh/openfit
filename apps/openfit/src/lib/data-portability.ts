import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { nanoid } from "nanoid";
import { db } from "@/db";
import { schema } from "@/db/schema";
import { runTransaction, type Transaction } from "@/db/transaction";
import type { ImportDataResult } from "@/lib/api-types";
import {
	DataImportError,
	formatCsv,
	formatJson,
	type OpenFitExport,
	parseCsv,
	parseJson,
} from "@/lib/data-portability-formats";
import {
	insertExercise,
	isLoadedExerciseVisible,
	linkUnassistedVersionIfAllowed,
	listVisibleExerciseNames,
	shownUnassistedVersion,
} from "@/lib/exercise-catalog";
import { ExpectedFailure } from "@/lib/expected-failure";
import { insertRoutine, insertRoutineDay } from "@/lib/routines";
import { REPETITION_UNIT, WEIGHT_UNIT } from "@/lib/units";
import {
	defaultUnitIds,
	type WorkoutOwner,
	writePlan,
} from "@/lib/workout-plan";

export { DataImportError };

export type DataFormat = "json" | "csv";

type ExportSetGroup = OpenFitExport["sessions"][number]["setGroups"][number];
type ExportCustomExercise = OpenFitExport["customExercises"][number];
type ExportLoadType = ExportCustomExercise["loadType"];

/**
 * The user's set groups by the id of the session or routine day they belong to,
 * and the load types of the exercises they use. Sets whose exercise the user may
 * not see are left out, along with any group that leaves empty.
 */
function loadSetGroups(userId: string) {
	const sets = db.query.workoutSets
		.findMany({
			where: eq(schema.workoutSets.userId, userId),
			orderBy: asc(schema.workoutSets.order),
			with: { exercise: true, weightUnit: true, repetitionUnit: true },
		})
		.sync();
	const setsByGroupId = Map.groupBy(sets, (set) => set.setGroupId);

	const groupsByOwnerId = new Map<string | null, ExportSetGroup[]>();
	const loadTypes = new Map<string, ExportLoadType>();
	const groups = db.query.workoutSetGroups
		.findMany({
			where: eq(schema.workoutSetGroups.userId, userId),
			orderBy: asc(schema.workoutSetGroups.order),
		})
		.sync();
	for (const group of groups) {
		const groupSets = setsByGroupId.get(group.id) ?? [];
		const visibleSets = groupSets.filter((set) =>
			isLoadedExerciseVisible({ userId }, set.exercise),
		);
		if (groupSets.length > 0 && visibleSets.length === 0) {
			continue;
		}
		const ownerId = group.sessionId ?? group.routineDayId;
		const ownerGroups = groupsByOwnerId.get(ownerId) ?? [];
		groupsByOwnerId.set(ownerId, ownerGroups);
		for (const { exercise } of visibleSets) {
			loadTypes.set(exercise.name, exercise.loadType);
		}
		ownerGroups.push({
			type: group.type,
			comment: group.comment,
			sets: visibleSets.map((set) => ({
				exerciseName: set.exercise.name,
				type: set.type,
				reps: set.reps,
				repetitionUnit: set.repetitionUnit.name,
				weight: set.weight,
				weightUnit: set.weightUnit.name,
				restTime: set.restTime,
				rpe: set.rpe,
				completed: set.completed,
			})),
		});
	}
	const exerciseLoadTypes = Array.from(loadTypes, ([name, loadType]) => ({
		name,
		loadType,
	})).sort((a, b) => a.name.localeCompare(b.name));
	return { setGroups: groupsByOwnerId, exerciseLoadTypes };
}

/**
 * The file content of a user's data. It never awaits, so no other request can
 * write between its queries.
 */
export function exportUserData(userId: string, format: DataFormat): string {
	const { setGroups, exerciseLoadTypes } = loadSetGroups(userId);
	const sessions = db.query.workoutSessions
		.findMany({
			where: eq(schema.workoutSessions.userId, userId),
			orderBy: desc(schema.workoutSessions.startTime),
		})
		.sync()
		.map((session) => ({
			name: session.name,
			notes: session.notes,
			impression: session.impression,
			startTime: session.startTime.toISOString(),
			endTime: session.endTime?.toISOString() ?? null,
			bodyWeight: session.bodyWeight,
			bodyWeightUnit: session.bodyWeightUnit,
			setGroups: setGroups.get(session.id) ?? [],
		}));
	if (format === "csv") {
		return formatCsv({ sessions });
	}

	const profile = db.query.userProfiles
		.findFirst({
			where: eq(schema.userProfiles.userId, userId),
			with: { defaultWeightUnit: true, defaultRepetitionUnit: true },
		})
		.sync();
	const gyms = db.query.gyms
		.findMany({
			where: eq(schema.gyms.userId, userId),
			orderBy: asc(schema.gyms.name),
			with: { equipment: { with: { equipment: true } } },
		})
		.sync();
	const customExercises = db.query.exercises
		.findMany({
			where: eq(schema.exercises.createdByUserId, userId),
			orderBy: asc(schema.exercises.name),
			with: {
				category: true,
				equipment: true,
				primaryMuscles: { with: { muscleGroup: true } },
				secondaryMuscles: { with: { muscleGroup: true } },
				instructions: { orderBy: asc(schema.exerciseInstructions.order) },
				unassistedVersion: true,
			},
		})
		.sync();
	const routines = db.query.routines
		.findMany({
			where: eq(schema.routines.userId, userId),
			orderBy: asc(schema.routines.name),
			with: {
				days: {
					orderBy: asc(schema.routineDays.createdAt),
					with: { weekdays: true },
				},
			},
		})
		.sync();

	return formatJson({
		version: 1,
		exportedAt: new Date().toISOString(),
		profile: {
			theme: profile?.theme ?? "system",
			defaultWeightUnit: profile?.defaultWeightUnit?.name ?? null,
			defaultRepetitionUnit: profile?.defaultRepetitionUnit?.name ?? null,
			bodyWeight: profile?.bodyWeight ?? null,
			bodyWeightUnit: profile?.bodyWeightUnit ?? null,
		},
		gyms: gyms.map((gym) => ({
			name: gym.name,
			equipment: gym.equipment.map((entry) => entry.equipment.name),
		})),
		customExercises: customExercises.map((exercise) => ({
			name: exercise.name,
			category: exercise.category.name,
			level: exercise.level,
			equipment: exercise.equipment?.name ?? null,
			force: exercise.force,
			mechanic: exercise.mechanic,
			loadType: exercise.loadType,
			unassistedVersion: shownUnassistedVersion(exercise)?.name,
			primaryMuscles: exercise.primaryMuscles.map(
				(entry) => entry.muscleGroup.name,
			),
			secondaryMuscles: exercise.secondaryMuscles.map(
				(entry) => entry.muscleGroup.name,
			),
			instructions: exercise.instructions.map((entry) => entry.instruction),
		})),
		exerciseLoadTypes,
		routines: routines.map((routine) => ({
			name: routine.name,
			description: routine.description,
			days: routine.days.map((day) => ({
				description: day.description,
				weekdays: day.weekdays.map((entry) => entry.weekday),
				setGroups: setGroups.get(day.id) ?? [],
			})),
		})),
		sessions,
	});
}

const WEIGHT_UNIT_ALIASES = new Map<string, string>([
	["lbs", WEIGHT_UNIT.lb],
	["pound", WEIGHT_UNIT.lb],
	["pounds", WEIGHT_UNIT.lb],
	["kgs", WEIGHT_UNIT.kg],
	["kilogram", WEIGHT_UNIT.kg],
	["kilograms", WEIGHT_UNIT.kg],
]);

const REPETITION_UNIT_ALIASES = new Map<string, string>([
	["rep", REPETITION_UNIT.repetitions],
	["reps", REPETITION_UNIT.repetitions],
	["sec", REPETITION_UNIT.seconds],
	["secs", REPETITION_UNIT.seconds],
	["s", REPETITION_UNIT.seconds],
]);

function normalizeName(name: string): string {
	return name.trim().toLowerCase();
}

type ReferenceTable =
	| typeof schema.categories
	| typeof schema.equipment
	| typeof schema.muscleGroups
	| typeof schema.repetitionUnits
	| typeof schema.weightUnits;

/** Finds reference data by name or alias, ignoring case. */
function loadReferenceData(
	tx: Transaction,
	table: ReferenceTable,
	aliases?: Map<string, string>,
) {
	const rows = tx
		.select({ id: table.id, name: table.name })
		.from(table)
		.orderBy(asc(table.name))
		.all();
	const ids = new Map(rows.map((row) => [normalizeName(row.name), row.id]));
	return {
		firstId: rows[0]?.id,
		findId(name: string | null | undefined): string | undefined {
			if (!name) {
				return undefined;
			}
			const key = normalizeName(name);
			const alias = aliases?.get(key);
			return ids.get(key) ?? (alias && ids.get(normalizeName(alias)));
		},
	};
}

/** The units for a set whose own are unknown, or null when the database has none. */
function findDefaultUnits(tx: Transaction, userId: string) {
	try {
		return defaultUnitIds(tx, userId);
	} catch (error) {
		if (error instanceof ExpectedFailure && error.reason === "noUnits") {
			return null;
		}
		throw error;
	}
}

/** Turns the names in a file into ids, adding a Custom exercise for each unknown one. */
function createResolver(tx: Transaction, userId: string) {
	const categories = loadReferenceData(tx, schema.categories);
	const defaultCategoryId = categories.firstId;
	const defaultUnits = findDefaultUnits(tx, userId);
	if (!defaultCategoryId || !defaultUnits) {
		throw new DataImportError(
			"Reference data (categories and units) must be seeded before importing",
		);
	}

	const equipment = loadReferenceData(tx, schema.equipment);
	const muscles = loadReferenceData(tx, schema.muscleGroups);
	const weightUnits = loadReferenceData(
		tx,
		schema.weightUnits,
		WEIGHT_UNIT_ALIASES,
	);
	const repetitionUnits = loadReferenceData(
		tx,
		schema.repetitionUnits,
		REPETITION_UNIT_ALIASES,
	);
	const muscleIds = (names: string[] = []) =>
		names.map(muscles.findId).filter((id) => id !== undefined);

	const exerciseIds = new Map<string, string>();
	for (const { id, name } of listVisibleExerciseNames(tx, { userId })) {
		const key = normalizeName(name);
		// The first match is an active exercise (shared before custom), if there is one.
		if (!exerciseIds.has(key)) {
			exerciseIds.set(key, id);
		}
	}
	let createdExercises = 0;
	const requestedLinks: Array<{
		exercise: { id: string; loadType: ExportLoadType };
		targetName: string;
	}> = [];

	return {
		createdExercises: () => createdExercises,
		/** `details` describe a new exercise. An existing one keeps its own. */
		findOrCreateExercise(
			name: string,
			details?: Partial<ExportCustomExercise>,
		): string {
			const key = normalizeName(name);
			const existingId = exerciseIds.get(key);
			if (existingId) {
				return existingId;
			}
			const id = insertExercise(
				tx,
				{ role: "user", userId },
				{
					name: name.trim(),
					categoryId: categories.findId(details?.category) ?? defaultCategoryId,
					equipmentId: equipment.findId(details?.equipment),
					level: details?.level,
					force: details?.force,
					mechanic: details?.mechanic,
					loadType: details?.loadType,
					primaryMuscleIds: muscleIds(details?.primaryMuscles),
					secondaryMuscleIds: muscleIds(details?.secondaryMuscles),
					instructions: details?.instructions,
				},
			);
			exerciseIds.set(key, id);
			createdExercises += 1;
			if (details?.unassistedVersion && details.loadType) {
				requestedLinks.push({
					exercise: { id, loadType: details.loadType },
					targetName: details.unassistedVersion,
				});
			}
			return id;
		},
		/**
		 * Links the created exercises to their unassisted versions. Call it last,
		 * because anything in the file can create a target. This creates none.
		 */
		linkUnassistedVersions(): void {
			for (const { exercise, targetName } of requestedLinks) {
				const targetId = exerciseIds.get(normalizeName(targetName));
				if (targetId) {
					linkUnassistedVersionIfAllowed(
						tx,
						{ role: "user", userId },
						exercise,
						targetId,
					);
				}
			}
		},
		weightUnitId: (name: string | null | undefined) =>
			weightUnits.findId(name) ?? defaultUnits.weightUnitId,
		repetitionUnitId: (name: string | null | undefined) =>
			repetitionUnits.findId(name) ?? defaultUnits.repetitionUnitId,
	};
}

function parseDate(value: string | null | undefined): Date | null {
	const date = new Date(value ?? Number.NaN);
	return Number.isNaN(date.getTime()) ? null : date;
}

/** Whether the user already has a workout in progress. */
function hasWorkoutInProgress(tx: Transaction, userId: string): boolean {
	return Boolean(
		tx.query.workoutSessions
			.findFirst({
				columns: { id: true },
				where: and(
					eq(schema.workoutSessions.userId, userId),
					isNull(schema.workoutSessions.endTime),
				),
			})
			.sync(),
	);
}

/**
 * The index of the single open session to keep unfinished, or -1 if none
 * should stay open. On a tie, the first one in the file wins.
 */
function openSessionToKeep(
	sessions: ReadonlyArray<{ startTime: Date; endTime: Date | null }>,
	hasInProgress: boolean,
): number {
	if (hasInProgress) {
		return -1;
	}
	let keep = -1;
	for (const [index, session] of sessions.entries()) {
		if (session.endTime !== null) {
			continue;
		}
		if (
			keep === -1 ||
			session.startTime.getTime() > sessions[keep].startTime.getTime()
		) {
			keep = index;
		}
	}
	return keep;
}

/** Adds a file's records to a user's data, all or nothing. */
export function importUserData(
	userId: string,
	{ format, content }: { format: DataFormat; content: string },
): ImportDataResult {
	const data = format === "csv" ? parseCsv(content) : parseJson(content);

	return runTransaction((tx) => {
		const resolver = createResolver(tx, userId);
		for (const exercise of data.customExercises) {
			resolver.findOrCreateExercise(exercise.name, exercise);
		}

		const loadTypes = new Map(
			data.exerciseLoadTypes.map((entry) => [
				normalizeName(entry.name),
				entry.loadType,
			]),
		);

		const writeSetGroups = (to: WorkoutOwner, setGroups: ExportSetGroup[]) =>
			writePlan(tx, {
				userId,
				to,
				groups: setGroups.map((group) => ({
					type: group.type,
					comment: group.comment ?? null,
					sets: group.sets.map((set) => ({
						exerciseId: resolver.findOrCreateExercise(set.exerciseName, {
							loadType: loadTypes.get(normalizeName(set.exerciseName)),
						}),
						type: set.type,
						reps: set.reps,
						repetitionUnitId: resolver.repetitionUnitId(set.repetitionUnit),
						weight: set.weight,
						weightUnitId: resolver.weightUnitId(set.weightUnit),
						restTime: set.restTime,
						rpe: set.rpe ?? null,
						// A routine is a plan, so nothing in it is done yet.
						completed: to.type === "session" && set.completed,
					})),
				})),
			});

		for (const routine of data.routines) {
			const routineId = insertRoutine(tx, userId, routine);
			for (const day of routine.days) {
				const routineDayId = insertRoutineDay(tx, userId, {
					routineId,
					description: day.description,
					weekdays: day.weekdays,
				});
				writeSetGroups({ type: "routineDay", id: routineDayId }, day.setGroups);
			}
		}

		const now = new Date();
		const sessions = data.sessions.map((session) => ({
			...session,
			startTime: parseDate(session.startTime) ?? now,
			endTime: parseDate(session.endTime),
		}));
		const keepOpen = openSessionToKeep(
			sessions,
			hasWorkoutInProgress(tx, userId),
		);

		for (const [index, session] of sessions.entries()) {
			const id = nanoid();
			tx.insert(schema.workoutSessions)
				.values({
					id,
					userId,
					name: session.name,
					notes: session.notes ?? "",
					impression: session.impression,
					startTime: session.startTime,
					endTime:
						session.endTime ?? (index === keepOpen ? null : session.startTime),
					// Blank stays blank: the profile's body weight isn't this session's.
					bodyWeight: session.bodyWeight,
					bodyWeightUnit: session.bodyWeightUnit,
				})
				.run();
			writeSetGroups({ type: "session", id }, session.setGroups);
		}
		resolver.linkUnassistedVersions();

		return {
			importedSessions: data.sessions.length,
			importedRoutines: data.routines.length,
			createdExercises: resolver.createdExercises(),
		};
	});
}
