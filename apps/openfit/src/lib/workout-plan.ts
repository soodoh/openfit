import { and, asc, desc, eq, inArray, ne, type SQL, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import { schema } from "@/db/schema";
import type {
	NewWorkoutSet,
	SetGroupType,
	WorkoutSession,
	WorkoutSet,
	WorkoutSetGroup,
} from "@/db/schema/workouts";
import { runTransaction, type Transaction } from "@/db/transaction";
import { getRoutineDayWithData, getSessionWithData } from "@/lib/data-loaders";
import { isExerciseVisible } from "@/lib/exercise-catalog";
import type {
	BulkEditSetGroupInput,
	CreateSessionInput,
	FinishSessionInput,
	UpdateSessionInput,
	UpdateSetGroupInput,
	UpdateSetInput,
} from "@/lib/request-schemas";

/**
 * The rules for a workout's set groups and sets, for sessions and routine days.
 *
 * - **Steps** take the current transaction and are synchronous, so an operation
 *   can combine several in one `runTransaction`. They trust their caller to
 *   have checked who owns the workout.
 * - **Operations** check ownership, and that the user may use any exercise they
 *   are given, then commit or change nothing. Those that leave a workout behind
 *   return it in full, loaded after commit. They throw `WorkoutPlanError` for
 *   expected failures.
 */

/** What a workout's set groups belong to. */
export type WorkoutOwner = { type: "session" | "routineDay"; id: string };

export type WorkoutPlanFailure =
	| "notFound"
	| "notOwner"
	| "invalid"
	/** The database has no repetition or weight units to give a new set. */
	| "noUnits";

/** An expected failure. Thrown inside a transaction, it also rolls back. */
export class WorkoutPlanError extends Error {
	readonly reason: WorkoutPlanFailure;

	constructor(reason: WorkoutPlanFailure, message: string) {
		super(message);
		this.name = "WorkoutPlanError";
		this.reason = reason;
	}
}

function requireOwned<T extends { userId: string }>(
	row: T | undefined,
	userId: string,
	notFoundMessage: string,
): T {
	if (!row) {
		throw new WorkoutPlanError("notFound", notFoundMessage);
	}
	if (row.userId !== userId) {
		throw new WorkoutPlanError("notOwner", "Unauthorized");
	}
	return row;
}

function requireOwnedSession(tx: Transaction, userId: string, id: string) {
	return requireOwned(
		tx.query.workoutSessions
			.findFirst({ where: eq(schema.workoutSessions.id, id) })
			.sync(),
		userId,
		"Session not found",
	);
}

function requireOwnedRoutineDay(
	tx: Transaction,
	userId: string,
	id: string,
	notFoundMessage = "Routine day not found",
) {
	return requireOwned(
		tx.query.routineDays
			.findFirst({ where: eq(schema.routineDays.id, id) })
			.sync(),
		userId,
		notFoundMessage,
	);
}

/** Only a session can be finished; a routine day never is. */
function requireOwnedWorkout(
	tx: Transaction,
	userId: string,
	{ type, id }: WorkoutOwner,
): { finished: boolean } {
	if (type === "session") {
		return { finished: requireOwnedSession(tx, userId, id).endTime !== null };
	}
	requireOwnedRoutineDay(tx, userId, id);
	return { finished: false };
}

const OWNER_COLUMN = {
	session: "sessionId",
	routineDay: "routineDayId",
} as const;

/**
 * Another user's custom exercise is reported like one that doesn't exist, so
 * that its existence is not revealed.
 */
function requireVisibleExercise(tx: Transaction, userId: string, id: string) {
	if (!isExerciseVisible(tx, { userId }, id)) {
		throw new WorkoutPlanError("notFound", "Exercise not found");
	}
}

/** The session or routine day that a set group, or a request to add one, names. */
export function workoutOwner({
	sessionId,
	routineDayId,
}: {
	sessionId?: string | null;
	routineDayId?: string | null;
}): WorkoutOwner {
	if (sessionId) {
		return { type: "session", id: sessionId };
	}
	if (routineDayId) {
		return { type: "routineDay", id: routineDayId };
	}
	throw new WorkoutPlanError(
		"invalid",
		"Either sessionId or routineDayId is required",
	);
}

/** The full workout, as its own GET returns it. */
function loadWorkout({ type, id }: WorkoutOwner) {
	return type === "session"
		? getSessionWithData(id)
		: getRoutineDayWithData(id);
}

/** Every value a set holds, so that a new column must be handled wherever a plan is built. */
type PlanSet = Omit<
	WorkoutSet,
	"id" | "userId" | "setGroupId" | "order" | "createdAt" | "updatedAt"
>;

/** A set group to write, with its sets in order. */
export type PlanGroup = Pick<WorkoutSetGroup, "type" | "comment"> & {
	sets: PlanSet[];
};

/**
 * Step: writes set groups and sets to `to`, which must have none yet. They
 * belong to `userId` and are numbered from 0 in the given order.
 */
export function writePlan(
	tx: Transaction,
	{
		userId,
		to,
		groups,
	}: { userId: string; to: WorkoutOwner; groups: PlanGroup[] },
): void {
	for (const [groupOrder, { sets, ...group }] of groups.entries()) {
		const setGroupId = nanoid();
		tx.insert(schema.workoutSetGroups)
			.values({
				...group,
				id: setGroupId,
				userId,
				[OWNER_COLUMN[to.type]]: to.id,
				order: groupOrder,
			})
			.run();
		for (const [order, set] of sets.entries()) {
			tx.insert(schema.workoutSets)
				.values({ ...set, id: nanoid(), userId, setGroupId, order })
				.run();
		}
	}
}

/**
 * Step: copies every set group and set of `from` to `to`, which must have none
 * yet. Copies belong to `userId`, start as not completed, and are numbered from
 * 0 without gaps in the source's order.
 */
export function copyPlan(
	tx: Transaction,
	{
		userId,
		from,
		to,
	}: { userId: string; from: WorkoutOwner; to: WorkoutOwner },
): void {
	const { workoutSetGroups, workoutSets } = schema;
	const groups = tx
		.select({
			id: workoutSetGroups.id,
			type: workoutSetGroups.type,
			comment: workoutSetGroups.comment,
		})
		.from(workoutSetGroups)
		.where(eq(workoutSetGroups[OWNER_COLUMN[from.type]], from.id))
		.orderBy(asc(workoutSetGroups.order))
		.all()
		.map(({ id, ...group }) => ({
			...group,
			sets: tx
				.select({
					exerciseId: workoutSets.exerciseId,
					type: workoutSets.type,
					reps: workoutSets.reps,
					repetitionUnitId: workoutSets.repetitionUnitId,
					weight: workoutSets.weight,
					weightUnitId: workoutSets.weightUnitId,
					restTime: workoutSets.restTime,
					rpe: workoutSets.rpe,
				})
				.from(workoutSets)
				.where(eq(workoutSets.setGroupId, id))
				.orderBy(asc(workoutSets.order))
				.all()
				.map((set) => ({ ...set, completed: false })),
		}));
	writePlan(tx, { userId, to, groups });
}

/** The last set matching `where`, by group order and then set order. */
function findLastSet(
	tx: Transaction,
	where: SQL | undefined,
): WorkoutSet | undefined {
	const { workoutSetGroups, workoutSets } = schema;
	return tx
		.select({ set: workoutSets })
		.from(workoutSets)
		.innerJoin(
			workoutSetGroups,
			eq(workoutSets.setGroupId, workoutSetGroups.id),
		)
		.where(where)
		.orderBy(desc(workoutSetGroups.order), desc(workoutSets.order))
		.limit(1)
		.get()?.set;
}

/**
 * Step: the profile's default units, or where it has none the first ones added
 * to the database, which are `lb` and `Repetitions` on a seeded instance.
 */
export function defaultUnitIds(tx: Transaction, userId: string) {
	const profile = tx.query.userProfiles
		.findFirst({ where: eq(schema.userProfiles.userId, userId) })
		.sync();
	const firstAdded = (
		table: typeof schema.repetitionUnits | typeof schema.weightUnits,
	) =>
		tx.select({ id: table.id }).from(table).orderBy(sql`rowid`).limit(1).get()
			?.id;
	const repetitionUnitId =
		profile?.defaultRepetitionUnitId ?? firstAdded(schema.repetitionUnits);
	const weightUnitId =
		profile?.defaultWeightUnitId ?? firstAdded(schema.weightUnits);
	if (!repetitionUnitId || !weightUnitId) {
		throw new WorkoutPlanError(
			"noUnits",
			"Units not found - please seed the database first",
		);
	}
	return { repetitionUnitId, weightUnitId };
}

/** A set to add: its exercise, and any values that replace the defaults. */
export type NewSet = Pick<NewWorkoutSet, "exerciseId"> &
	Partial<
		Pick<
			NewWorkoutSet,
			| "type"
			| "reps"
			| "repetitionUnitId"
			| "weight"
			| "weightUnitId"
			| "restTime"
			| "rpe"
		>
	>;

/** Step: adds one set to the end of a set group of `owner`, filling in its defaults. */
function addSet(
	tx: Transaction,
	{
		userId,
		owner,
		setGroupId,
		completed,
		set,
	}: {
		userId: string;
		owner: WorkoutOwner;
		setGroupId: string;
		completed: boolean;
		set: NewSet;
	},
): void {
	const { workoutSetGroups, workoutSets } = schema;
	const inGroup = eq(workoutSets.setGroupId, setGroupId);
	const sameExercise = eq(workoutSets.exerciseId, set.exerciseId);
	const lastInGroup = findLastSet(tx, inGroup);
	const lastOfExerciseInGroup = findLastSet(tx, and(inGroup, sameExercise));
	const lastOfExercise = findLastSet(
		tx,
		and(eq(workoutSetGroups[OWNER_COLUMN[owner.type]], owner.id), sameExercise),
	) ?? { reps: 10, weight: 0, ...defaultUnitIds(tx, userId) };

	tx.insert(workoutSets)
		.values({
			id: nanoid(),
			userId,
			setGroupId,
			exerciseId: set.exerciseId,
			order: lastInGroup ? lastInGroup.order + 1 : 0,
			reps: set.reps ?? lastOfExercise.reps,
			repetitionUnitId: set.repetitionUnitId ?? lastOfExercise.repetitionUnitId,
			weight: set.weight ?? lastOfExercise.weight,
			weightUnitId: set.weightUnitId ?? lastOfExercise.weightUnitId,
			type: set.type ?? lastOfExerciseInGroup?.type ?? "NORMAL",
			restTime: set.restTime ?? lastOfExerciseInGroup?.restTime ?? 0,
			// Null is a given value: no RPE.
			rpe: set.rpe === undefined ? lastOfExerciseInGroup?.rpe : set.rpe,
			completed,
		})
		.run();
}

/** Step: marks a set group that holds more than one exercise as a superset. */
function markSuperset(tx: Transaction, setGroupId: string): void {
	const { workoutSetGroups, workoutSets } = schema;
	const exercises = tx
		.selectDistinct({ exerciseId: workoutSets.exerciseId })
		.from(workoutSets)
		.where(eq(workoutSets.setGroupId, setGroupId))
		.limit(2)
		.all();
	if (exercises.length < 2) {
		return;
	}
	tx.update(workoutSetGroups)
		.set({ type: "SUPERSET", updatedAt: new Date() })
		.where(
			and(
				eq(workoutSetGroups.id, setGroupId),
				ne(workoutSetGroups.type, "SUPERSET"),
			),
		)
		.run();
}

/** Step: adds an empty set group to the end of `owner` and returns its id. */
function addSetGroup(
	tx: Transaction,
	userId: string,
	owner: WorkoutOwner,
	type: SetGroupType,
): string {
	const { workoutSetGroups } = schema;
	const ownerColumn = OWNER_COLUMN[owner.type];
	const last = tx
		.select({ order: workoutSetGroups.order })
		.from(workoutSetGroups)
		.where(eq(workoutSetGroups[ownerColumn], owner.id))
		.orderBy(desc(workoutSetGroups.order))
		.limit(1)
		.get();
	const id = nanoid();
	tx.insert(workoutSetGroups)
		.values({
			id,
			userId,
			[ownerColumn]: owner.id,
			type,
			order: last ? last.order + 1 : 0,
		})
		.run();
	return id;
}

/** Checks that `userId` owns a set group and its workout. */
function requireOwnedSetGroup(tx: Transaction, userId: string, id: string) {
	const group = requireOwned(
		tx.query.workoutSetGroups
			.findFirst({ where: eq(schema.workoutSetGroups.id, id) })
			.sync(),
		userId,
		"Set group not found",
	);
	const workout = workoutOwner(group);
	const { finished } = requireOwnedWorkout(tx, userId, workout);
	return { workout, finished };
}

/** Checks that `userId` owns a set, its set group and its workout. */
function requireOwnedSet(tx: Transaction, userId: string, id: string) {
	const { setGroupId } = requireOwned(
		tx.query.workoutSets
			.findFirst({ where: eq(schema.workoutSets.id, id) })
			.sync(),
		userId,
		"Set not found",
	);
	return requireOwnedSetGroup(tx, userId, setGroupId);
}

/**
 * Operation: throws unless `userId` may edit the set. A route calls it before it
 * reads the body, so a missing or foreign set is reported ahead of a bad body.
 */
export function assertCanEditSet(userId: string, id: string): void {
	runTransaction((tx) => {
		requireOwnedSet(tx, userId, id);
	});
}

/** Operation: `assertCanEditSet`, for a set group. */
export function assertCanEditSetGroup(userId: string, id: string): void {
	runTransaction((tx) => {
		requireOwnedSetGroup(tx, userId, id);
	});
}

/** Where to add sets: an existing set group, or a new one at the end of a workout. */
type AddTarget =
	{ setGroupId: string } | { owner: WorkoutOwner; type?: SetGroupType };

/** Checks that `userId` owns the target's workout and returns the set group to add to. */
function openTarget(tx: Transaction, userId: string, target: AddTarget) {
	if ("setGroupId" in target) {
		const { setGroupId } = target;
		return { ...requireOwnedSetGroup(tx, userId, setGroupId), setGroupId };
	}
	const { owner: workout, type = "NORMAL" } = target;
	const { finished } = requireOwnedWorkout(tx, userId, workout);
	const setGroupId = addSetGroup(tx, userId, workout, type);
	return { workout, finished, setGroupId };
}

/**
 * Operation: adds one set per entry of `sets`, in order, to the end of a set
 * group, or to a new group at the end of a workout. For each value an entry
 * leaves out:
 *
 * - reps, weight and units come from the last set of that exercise anywhere in
 *   the workout, or else are 10 × 0 in the user's default units;
 * - type, rest and RPE come from the last set of that exercise in the same
 *   group, or else are normal, 0 and none.
 *
 * A group left holding more than one exercise becomes a superset. Sets added to
 * a finished session are completed.
 */
export async function addSets(
	userId: string,
	target: AddTarget,
	sets: NewSet[],
) {
	const owner = runTransaction((tx) => {
		const { workout, setGroupId, finished } = openTarget(tx, userId, target);
		for (const set of sets) {
			requireVisibleExercise(tx, userId, set.exerciseId);
			addSet(tx, {
				userId,
				owner: workout,
				setGroupId,
				completed: finished,
				set,
			});
		}
		markSuperset(tx, setGroupId);
		return workout;
	});
	return loadWorkout(owner);
}

/**
 * Runs `edit` once `open` has checked that the user may change the workout, and
 * returns that workout in full.
 */
async function editWorkout(
	open: (tx: Transaction) => { workout: WorkoutOwner },
	edit: (tx: Transaction) => void,
) {
	const owner = runTransaction((tx) => {
		const { workout } = open(tx);
		edit(tx);
		return workout;
	});
	return loadWorkout(owner);
}

/** Operation: changes the given fields of a set. A `rpe` of null clears it. */
export async function updateSet(
	userId: string,
	id: string,
	{
		type,
		reps,
		repetitionUnitId,
		weight,
		weightUnitId,
		restTime,
		rpe,
		completed,
	}: UpdateSetInput,
) {
	return editWorkout(
		(tx) => requireOwnedSet(tx, userId, id),
		(tx) => {
			// Drizzle leaves out fields that are undefined.
			tx.update(schema.workoutSets)
				.set({
					type,
					reps,
					repetitionUnitId,
					weight,
					weightUnitId,
					restTime,
					rpe,
					completed,
					updatedAt: new Date(),
				})
				.where(eq(schema.workoutSets.id, id))
				.run();
		},
	);
}

/** Operation: changes the given fields of a set group. */
export async function updateSetGroup(
	userId: string,
	id: string,
	{ type, comment }: UpdateSetGroupInput,
) {
	return editWorkout(
		(tx) => requireOwnedSetGroup(tx, userId, id),
		(tx) => {
			tx.update(schema.workoutSetGroups)
				.set({ type, comment, updatedAt: new Date() })
				.where(eq(schema.workoutSetGroups.id, id))
				.run();
		},
	);
}

/**
 * Operation: changes the given fields of every set in a set group. A `rpe` of
 * null clears it.
 */
export async function bulkEditSets(
	userId: string,
	setGroupId: string,
	{
		reps,
		repetitionUnitId,
		weight,
		weightUnitId,
		restTime,
		rpe,
	}: BulkEditSetGroupInput,
) {
	return editWorkout(
		(tx) => requireOwnedSetGroup(tx, userId, setGroupId),
		(tx) => {
			tx.update(schema.workoutSets)
				.set({
					reps,
					repetitionUnitId,
					weight,
					weightUnitId,
					restTime,
					rpe,
					updatedAt: new Date(),
				})
				.where(eq(schema.workoutSets.setGroupId, setGroupId))
				.run();
		},
	);
}

/** Operation: changes the exercise of every set in a set group, and nothing else. */
export async function replaceExercise(
	userId: string,
	setGroupId: string,
	exerciseId: string,
) {
	return editWorkout(
		(tx) => requireOwnedSetGroup(tx, userId, setGroupId),
		(tx) => {
			requireVisibleExercise(tx, userId, exerciseId);
			tx.update(schema.workoutSets)
				.set({ exerciseId, updatedAt: new Date() })
				.where(eq(schema.workoutSets.setGroupId, setGroupId))
				.run();
		},
	);
}

/**
 * Operation: starts a session, copying the plan of the routine day
 * `input.templateId` when there is one. The session's name falls back to that
 * routine day's description.
 */
export async function createSession(userId: string, input: CreateSessionInput) {
	const id = nanoid();
	runTransaction((tx) => {
		const template = input.templateId
			? requireOwnedRoutineDay(
					tx,
					userId,
					input.templateId,
					"Template not found",
				)
			: null;
		const name = (input.name ?? template?.description ?? "").trim();
		if (!name) {
			throw new WorkoutPlanError(
				"invalid",
				"Name is required when no template is provided",
			);
		}
		tx.insert(schema.workoutSessions)
			.values({
				id,
				userId,
				name,
				notes: input.notes?.trim(),
				startTime: input.startTime ? new Date(input.startTime) : new Date(),
				endTime: input.endTime ? new Date(input.endTime) : null,
				impression: input.impression,
				templateId: template?.id,
			})
			.run();
		if (template) {
			copyPlan(tx, {
				userId,
				from: { type: "routineDay", id: template.id },
				to: { type: "session", id },
			});
		}
	});
	return getSessionWithData(id);
}

/** Operation: changes the given fields. An `endTime` of 0 reopens the session. */
export async function updateSession(
	userId: string,
	id: string,
	{ name, notes, impression, startTime, endTime }: UpdateSessionInput,
) {
	runTransaction((tx) => {
		requireOwnedSession(tx, userId, id);
		// Drizzle leaves out fields that are undefined.
		tx.update(schema.workoutSessions)
			.set({
				name: name?.trim(),
				notes: notes?.trim(),
				impression,
				startTime: startTime === undefined ? undefined : new Date(startTime),
				endTime:
					endTime === undefined
						? undefined
						: endTime
							? new Date(endTime)
							: null,
				updatedAt: new Date(),
			})
			.where(eq(schema.workoutSessions.id, id))
			.run();
	});
	return getSessionWithData(id);
}

/** Step: replaces a routine day's plan with the session's. */
function updateRoutineDay(
	tx: Transaction,
	{ id, userId }: WorkoutSession,
	routineDayId: string,
): void {
	tx.delete(schema.workoutSetGroups)
		.where(eq(schema.workoutSetGroups.routineDayId, routineDayId))
		.run();
	copyPlan(tx, {
		userId,
		from: { type: "session", id },
		to: { type: "routineDay", id: routineDayId },
	});
	tx.update(schema.routineDays)
		.set({ updatedAt: new Date() })
		.where(eq(schema.routineDays.id, routineDayId))
		.run();
}

/** Step: creates a routine whose one day holds the session's plan. */
function createRoutineFromSession(
	tx: Transaction,
	session: WorkoutSession,
	name: string | undefined,
): void {
	const { id, userId } = session;
	const sessionName = session.name.trim();
	const routineId = nanoid();
	const routineDayId = nanoid();
	tx.insert(schema.routines)
		.values({
			id: routineId,
			userId,
			name: name?.trim() || sessionName || "Custom Routine",
		})
		.run();
	tx.insert(schema.routineDays)
		.values({
			id: routineDayId,
			routineId,
			userId,
			description: sessionName || "Day 1",
		})
		.run();
	copyPlan(tx, {
		userId,
		from: { type: "session", id },
		to: { type: "routineDay", id: routineDayId },
	});
}

/**
 * Operation: finishes a session and, when `routine` is given, updates the
 * routine day it came from or saves its plan as a new routine.
 *
 * Safe to retry: finishing a finished session saves the notes and rating again,
 * but keeps its end time and skips the routine step, which the attempt that
 * finished it already took.
 */
export async function finishSession(
	userId: string,
	id: string,
	{ endTime, notes, impression, routine }: FinishSessionInput,
) {
	runTransaction((tx) => {
		const session = requireOwnedSession(tx, userId, id);
		tx.update(schema.workoutSessions)
			.set({
				endTime: session.endTime ?? new Date(endTime),
				notes: notes.trim(),
				impression,
				updatedAt: new Date(),
			})
			.where(eq(schema.workoutSessions.id, id))
			.run();
		if (session.endTime || !routine) {
			return;
		}
		if (routine.action === "update") {
			if (!session.templateId) {
				throw new WorkoutPlanError(
					"invalid",
					"Session is not linked to a routine template",
				);
			}
			const day = requireOwnedRoutineDay(tx, userId, session.templateId);
			updateRoutineDay(tx, session, day.id);
		} else {
			createRoutineFromSession(tx, session, routine.name);
		}
	});
	return getSessionWithData(id);
}

/** Operation: deletes a session; its set groups and sets go with it. */
export function deleteSession(userId: string, id: string): void {
	runTransaction((tx) => {
		requireOwnedSession(tx, userId, id);
		tx.delete(schema.workoutSessions)
			.where(eq(schema.workoutSessions.id, id))
			.run();
	});
}

/** Rejects a request that lists an id twice. */
function requireDistinct(ids: string[]): void {
	if (new Set(ids).size !== ids.length) {
		throw new WorkoutPlanError("invalid", "Ids must not repeat");
	}
}

/**
 * Step: numbers `current` from 0, the rows named in `ids` first and in that
 * order, then the rest in their current order. Ids that `current` doesn't have
 * are skipped.
 */
function renumber(
	tx: Transaction,
	table: typeof schema.workoutSetGroups | typeof schema.workoutSets,
	current: Array<{ id: string }>,
	ids: string[],
): void {
	const unlisted = new Set(current.map(({ id }) => id));
	const listed = ids.filter((id) => unlisted.delete(id));
	for (const [order, id] of [...listed, ...unlisted].entries()) {
		tx.update(table)
			.set({ order, updatedAt: new Date() })
			.where(eq(table.id, id))
			.run();
	}
}

/**
 * Operation: puts a workout's set groups in the order of `setGroupIds`, followed
 * by any it leaves out, and numbers them from 0. The listed groups name the
 * workout, so at least one of them must exist, and all must share it.
 */
export async function reorderSetGroups(userId: string, setGroupIds: string[]) {
	requireDistinct(setGroupIds);
	const owner = runTransaction((tx) => {
		const { workoutSetGroups } = schema;
		const listed = tx
			.select()
			.from(workoutSetGroups)
			.where(inArray(workoutSetGroups.id, setGroupIds))
			.all()
			.map((group) => requireOwned(group, userId, "Set group not found"));
		const [first, ...others] = listed.map(workoutOwner);
		if (!first) {
			throw new WorkoutPlanError("notFound", "Set groups not found");
		}
		if (others.some((o) => o.type !== first.type || o.id !== first.id)) {
			throw new WorkoutPlanError(
				"invalid",
				"Set groups must share the same parent",
			);
		}
		requireOwnedWorkout(tx, userId, first);

		const current = tx
			.select({ id: workoutSetGroups.id })
			.from(workoutSetGroups)
			.where(eq(workoutSetGroups[OWNER_COLUMN[first.type]], first.id))
			.orderBy(asc(workoutSetGroups.order))
			.all();
		renumber(tx, workoutSetGroups, current, setGroupIds);
		return first;
	});
	return loadWorkout(owner);
}

/**
 * Operation: puts a set group's sets in the order of `setIds`, followed by any
 * it leaves out, and numbers them from 0.
 */
export async function reorderSets(
	userId: string,
	setGroupId: string,
	setIds: string[],
) {
	requireDistinct(setIds);
	const owner = runTransaction((tx) => {
		const { workoutSetGroups, workoutSets } = schema;
		const group = tx.query.workoutSetGroups
			.findFirst({ where: eq(workoutSetGroups.id, setGroupId) })
			.sync();
		// A missing group is refused like another user's, not reported as missing.
		if (!group || group.userId !== userId) {
			throw new WorkoutPlanError("notOwner", "Unauthorized");
		}
		const workout = workoutOwner(group);
		requireOwnedWorkout(tx, userId, workout);

		const listed = tx
			.select()
			.from(workoutSets)
			.where(inArray(workoutSets.id, setIds))
			.all();
		if (
			listed.some(
				(set) => set.userId !== userId || set.setGroupId !== setGroupId,
			)
		) {
			throw new WorkoutPlanError("notOwner", "Unauthorized");
		}

		const current = tx
			.select({ id: workoutSets.id })
			.from(workoutSets)
			.where(eq(workoutSets.setGroupId, setGroupId))
			.orderBy(asc(workoutSets.order))
			.all();
		renumber(tx, workoutSets, current, setIds);
		return workout;
	});
	return loadWorkout(owner);
}
