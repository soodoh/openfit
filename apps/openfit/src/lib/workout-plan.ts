import {
	and,
	asc,
	desc,
	eq,
	inArray,
	isNull,
	ne,
	type SQL,
	sql,
} from "drizzle-orm";
import { nanoid } from "nanoid";
import { schema } from "@/db/schema";
import type { SetGroupType } from "@/db/schema/workout-types";
import type {
	NewWorkoutSet,
	WorkoutSession,
	WorkoutSet,
	WorkoutSetGroup,
} from "@/db/schema/workouts";
import { runTransaction, type Transaction } from "@/db/transaction";
import type { BodyWeight } from "@/lib/body-weight";
import type {
	CreateSessionInput,
	FinishSessionInput,
	UpdateSessionInput,
} from "@/lib/contracts/session";
import type { RestoreSetInput, UpdateSetInput } from "@/lib/contracts/set";
import type {
	BulkEditSetGroupInput,
	UpdateSetGroupInput,
} from "@/lib/contracts/set-group";
import { getRoutineDayWithData, getSessionWithData } from "@/lib/data-loaders";
import { isExerciseVisible } from "@/lib/exercise-catalog";
import { ExpectedFailure, requireOwned } from "@/lib/expected-failure";
import {
	insertRoutine,
	insertRoutineDay,
	requireOwnedRoutineDay,
} from "@/lib/routines";

/**
 * The rules for a workout's set groups and sets, for sessions and routine days.
 *
 * - **Steps** take the current transaction and are synchronous, so an operation
 *   can combine several in one `runTransaction`. They trust their caller to
 *   have checked who owns the workout.
 * - **Operations** check ownership, and that the user may use any exercise they
 *   are given, then commit or change nothing. Those that leave a workout behind
 *   return it in full, loaded after commit. They throw `ExpectedFailure` for
 *   expected failures.
 */

/** What a workout's set groups belong to. */
export type WorkoutOwner = { type: "session" | "routineDay"; id: string };

function requireOwnedSession(tx: Transaction, userId: string, id: string) {
	return requireOwned(
		tx.query.workoutSessions
			.findFirst({ where: eq(schema.workoutSessions.id, id) })
			.sync(),
		userId,
		"Session not found",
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
		throw new ExpectedFailure("notFound", "Exercise not found");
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
	throw new ExpectedFailure(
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
 * 0 without gaps in the source's order. Sets whose exercise `userId` may not use
 * are not copied, nor is a group that leaves empty.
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
		.flatMap(({ id, ...group }) => {
			const sets = tx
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
				.all();
			const usable = sets.filter((set) =>
				isExerciseVisible(tx, { userId }, set.exerciseId),
			);
			if (sets.length > 0 && usable.length === 0) {
				return [];
			}
			return [
				{
					...group,
					sets: usable.map((set) => ({ ...set, completed: false })),
				},
			];
		});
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
		throw new ExpectedFailure(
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

/**
 * Checks that `userId` owns a set, its set group and its workout. Also returns
 * the set group's id.
 */
function requireOwnedSet(tx: Transaction, userId: string, id: string) {
	const { setGroupId } = requireOwned(
		tx.query.workoutSets
			.findFirst({ where: eq(schema.workoutSets.id, id) })
			.sync(),
		userId,
		"Set not found",
	);
	return { ...requireOwnedSetGroup(tx, userId, setGroupId), setGroupId };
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
 * returns that workout in full. `edit` receives what `open` found.
 */
async function editWorkout<Opened extends { workout: WorkoutOwner }>(
	open: (tx: Transaction) => Opened,
	edit: (tx: Transaction, opened: Opened) => void,
) {
	const owner = runTransaction((tx) => {
		const opened = open(tx);
		edit(tx, opened);
		return opened.workout;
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

/**
 * Step: sets the weight to 0 on each set in a group whose exercise has another
 * load type than `exerciseId`, where the number would mean something else. A
 * session keeps the weight of a completed set; a routine day keeps none. Runs
 * before the exercise changes, while the sets still name their old ones.
 */
function resetWeightsForLoadType(
	tx: Transaction,
	{
		owner,
		setGroupId,
		exerciseId,
	}: { owner: WorkoutOwner; setGroupId: string; exerciseId: string },
): void {
	const { exercises, workoutSets } = schema;
	const newLoadType = tx
		.select({ loadType: exercises.loadType })
		.from(exercises)
		.where(eq(exercises.id, exerciseId));
	const otherLoadType = tx
		.select({ id: exercises.id })
		.from(exercises)
		.where(ne(exercises.loadType, newLoadType));
	tx.update(workoutSets)
		.set({ weight: 0, updatedAt: new Date() })
		.where(
			and(
				eq(workoutSets.setGroupId, setGroupId),
				inArray(workoutSets.exerciseId, otherLoadType),
				owner.type === "session" ? eq(workoutSets.completed, false) : undefined,
			),
		)
		.run();
}

/**
 * Operation: changes the exercise of every set in a set group. Where the load
 * type changes with it, weights are reset as `resetWeightsForLoadType` says.
 * Every other value stays.
 */
export async function replaceExercise(
	userId: string,
	setGroupId: string,
	exerciseId: string,
) {
	return editWorkout(
		(tx) => requireOwnedSetGroup(tx, userId, setGroupId),
		(tx, { workout }) => {
			requireVisibleExercise(tx, userId, exerciseId);
			resetWeightsForLoadType(tx, {
				owner: workout,
				setGroupId,
				exerciseId,
			});
			tx.update(schema.workoutSets)
				.set({ exerciseId, updatedAt: new Date() })
				.where(eq(schema.workoutSets.setGroupId, setGroupId))
				.run();
		},
	);
}

/** The ids of a workout's set groups, in order. */
function setGroupIds(tx: Transaction, { type, id }: WorkoutOwner): string[] {
	const { workoutSetGroups } = schema;
	return tx
		.select({ id: workoutSetGroups.id })
		.from(workoutSetGroups)
		.where(eq(workoutSetGroups[OWNER_COLUMN[type]], id))
		.orderBy(asc(workoutSetGroups.order))
		.all()
		.map((group) => group.id);
}

/** The ids of a set group's sets, in order. */
function setIds(tx: Transaction, setGroupId: string): string[] {
	const { workoutSets } = schema;
	return tx
		.select({ id: workoutSets.id })
		.from(workoutSets)
		.where(eq(workoutSets.setGroupId, setGroupId))
		.orderBy(asc(workoutSets.order))
		.all()
		.map((set) => set.id);
}

/** Step: numbers set groups or sets from 0 in the order of `ids`. */
function renumber(
	tx: Transaction,
	table: typeof schema.workoutSetGroups | typeof schema.workoutSets,
	ids: string[],
): void {
	for (const [order, id] of ids.entries()) {
		tx.update(table)
			.set({ order, updatedAt: new Date() })
			.where(and(eq(table.id, id), ne(table.order, order)))
			.run();
	}
}

/** Step: deletes a set group of `owner` with its sets, and closes the gap it leaves. */
function removeSetGroup(
	tx: Transaction,
	owner: WorkoutOwner,
	id: string,
): void {
	tx.delete(schema.workoutSetGroups)
		.where(eq(schema.workoutSetGroups.id, id))
		.run();
	renumber(tx, schema.workoutSetGroups, setGroupIds(tx, owner));
}

/** Operation: deletes a set, and its set group when no sets are left in it. */
export async function deleteSet(userId: string, id: string) {
	return editWorkout(
		(tx) => requireOwnedSet(tx, userId, id),
		(tx, { workout, setGroupId }) => {
			tx.delete(schema.workoutSets).where(eq(schema.workoutSets.id, id)).run();
			const remaining = setIds(tx, setGroupId);
			if (remaining.length === 0) {
				removeSetGroup(tx, workout, setGroupId);
			} else {
				renumber(tx, schema.workoutSets, remaining);
			}
		},
	);
}

/** Operation: deletes a set group with its sets. */
export async function deleteSetGroup(userId: string, id: string) {
	return editWorkout(
		(tx) => requireOwnedSetGroup(tx, userId, id),
		(tx, { workout }) => removeSetGroup(tx, workout, id),
	);
}

/** Throws unless the set group or set was found in the workout `owner`. */
function requireSameWorkout(
	{ workout }: { workout: WorkoutOwner },
	owner: WorkoutOwner,
): void {
	if (workout.type !== owner.type || workout.id !== owner.id) {
		throw new ExpectedFailure("invalid", "Belongs to another workout");
	}
}

/**
 * Operation: puts a deleted set back with the values it had, at its position in
 * its set group. If the group is gone too, recreates it with the same id at its
 * position in the workout. A position past the end means the end.
 *
 * Safe to retry: a set that is already in the workout stays as it is.
 */
export async function restoreSet(
	userId: string,
	{
		owner,
		setGroup: { position: groupPosition, ...group },
		set: { position, ...set },
	}: RestoreSetInput,
) {
	const { workoutSetGroups, workoutSets } = schema;
	return editWorkout(
		(tx) => ({ ...requireOwnedWorkout(tx, userId, owner), workout: owner }),
		(tx) => {
			const existingGroup = tx.query.workoutSetGroups
				.findFirst({ where: eq(workoutSetGroups.id, group.id) })
				.sync();
			if (existingGroup) {
				requireSameWorkout(requireOwnedSetGroup(tx, userId, group.id), owner);
			}
			const existingSet = tx.query.workoutSets
				.findFirst({ where: eq(workoutSets.id, set.id) })
				.sync();
			if (existingSet) {
				requireSameWorkout(requireOwnedSet(tx, userId, set.id), owner);
				return;
			}

			requireVisibleExercise(tx, userId, set.exerciseId);
			if (!existingGroup) {
				const ids = setGroupIds(tx, owner);
				tx.insert(workoutSetGroups)
					.values({
						...group,
						userId,
						[OWNER_COLUMN[owner.type]]: owner.id,
						order: ids.length,
					})
					.run();
				renumber(
					tx,
					workoutSetGroups,
					ids.toSpliced(groupPosition, 0, group.id),
				);
			}
			const ids = setIds(tx, group.id);
			const values: PlanSet = set;
			tx.insert(workoutSets)
				.values({
					...values,
					id: set.id,
					userId,
					setGroupId: group.id,
					order: ids.length,
				})
				.run();
			renumber(tx, workoutSets, ids.toSpliced(position, 0, set.id));
		},
	);
}

/**
 * The end time to store for a requested one. `null` leaves the session in
 * progress, which is also what 0 or text that isn't a date asks for.
 */
function toEndTime(value: number | string | undefined): Date | null {
	const date = value ? new Date(value) : null;
	return date && !Number.isNaN(date.getTime()) ? date : null;
}

/** Step: whether the user already has a workout in progress. */
export function hasWorkoutInProgress(tx: Transaction, userId: string): boolean {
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

/** A user has one workout in progress at a time. */
function requireNoWorkoutInProgress(tx: Transaction, userId: string): void {
	if (hasWorkoutInProgress(tx, userId)) {
		throw new ExpectedFailure("conflict", "A workout is already in progress");
	}
}

/** The body weight on the user's profile now, which a new session copies. */
function profileBodyWeight(
	tx: Transaction,
	userId: string,
): BodyWeight | undefined {
	return tx.query.userProfiles
		.findFirst({
			columns: { bodyWeight: true, bodyWeightUnit: true },
			where: eq(schema.userProfiles.userId, userId),
		})
		.sync();
}

/**
 * Operation: starts a session, copying the plan of the routine day
 * `input.templateId` when there is one. The session's name falls back to that
 * routine day's description, and its body weight to the profile's. A session
 * without an end time is rejected while the user has one in progress.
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
			throw new ExpectedFailure(
				"invalid",
				"Name is required when no template is provided",
			);
		}
		const endTime = toEndTime(input.endTime);
		if (!endTime) {
			requireNoWorkoutInProgress(tx, userId);
		}
		// `null` is a given body weight: none.
		const { bodyWeight, bodyWeightUnit } =
			input.bodyWeight === undefined
				? (profileBodyWeight(tx, userId) ?? {})
				: input;
		tx.insert(schema.workoutSessions)
			.values({
				id,
				userId,
				name,
				notes: input.notes?.trim(),
				startTime: input.startTime ? new Date(input.startTime) : new Date(),
				endTime,
				impression: input.impression,
				templateId: template?.id,
				bodyWeight,
				bodyWeightUnit,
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

/**
 * Operation: changes the given fields. An `endTime` of 0 reopens the session,
 * which is rejected while the user has another in progress.
 */
export async function updateSession(
	userId: string,
	id: string,
	{
		name,
		notes,
		impression,
		startTime,
		endTime,
		bodyWeight,
		bodyWeightUnit,
	}: UpdateSessionInput,
) {
	runTransaction((tx) => {
		const session = requireOwnedSession(tx, userId, id);
		const storedEndTime =
			endTime === undefined ? undefined : toEndTime(endTime);
		// Only reopening adds a workout in progress.
		if (session.endTime && storedEndTime === null) {
			requireNoWorkoutInProgress(tx, userId);
		}
		// Drizzle leaves out fields that are undefined.
		tx.update(schema.workoutSessions)
			.set({
				name: name?.trim(),
				notes: notes?.trim(),
				impression,
				startTime: startTime === undefined ? undefined : new Date(startTime),
				endTime: storedEndTime,
				bodyWeight,
				bodyWeightUnit,
				updatedAt: new Date(),
			})
			.where(eq(schema.workoutSessions.id, id))
			.run();
	});
	return getSessionWithData(id);
}

/**
 * Step: gives the user's active session this body weight if it has none. With
 * several unfinished sessions, the active one is the last started, as in
 * `GET /api/sessions/current`.
 */
export function fillActiveSessionBodyWeight(
	tx: Transaction,
	userId: string,
	{ bodyWeight, bodyWeightUnit }: BodyWeight,
): void {
	const active = tx.query.workoutSessions
		.findFirst({
			columns: { id: true, bodyWeight: true },
			where: and(
				eq(schema.workoutSessions.userId, userId),
				isNull(schema.workoutSessions.endTime),
			),
			orderBy: desc(schema.workoutSessions.startTime),
		})
		.sync();
	if (active?.bodyWeight !== null) return;
	tx.update(schema.workoutSessions)
		.set({ bodyWeight, bodyWeightUnit, updatedAt: new Date() })
		.where(eq(schema.workoutSessions.id, active.id))
		.run();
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
	const routineId = insertRoutine(tx, userId, {
		name: name?.trim() || sessionName || "Custom Routine",
	});
	const routineDayId = insertRoutineDay(tx, userId, {
		routineId,
		description: sessionName || "Day 1",
	});
	copyPlan(tx, {
		userId,
		from: { type: "session", id },
		to: { type: "routineDay", id: routineDayId },
	});
}

/** Step: gives the user's profile this body weight if it has none. */
function fillProfileBodyWeight(
	tx: Transaction,
	userId: string,
	{ bodyWeight, bodyWeightUnit }: BodyWeight,
): void {
	tx.update(schema.userProfiles)
		.set({ bodyWeight, bodyWeightUnit, updatedAt: new Date() })
		.where(
			and(
				eq(schema.userProfiles.userId, userId),
				isNull(schema.userProfiles.bodyWeight),
			),
		)
		.run();
}

/**
 * Operation: finishes a session and, when `routine` is given, updates the
 * routine day it came from or saves its plan as a new routine. A given body
 * weight also goes on a profile that has none.
 *
 * Safe to retry: finishing a finished session saves the notes, rating and body
 * weight again, but keeps its end time and skips the routine step, which the
 * attempt that finished it already took.
 */
export async function finishSession(
	userId: string,
	id: string,
	{
		endTime,
		notes,
		impression,
		routine,
		bodyWeight,
		bodyWeightUnit,
	}: FinishSessionInput,
) {
	runTransaction((tx) => {
		const session = requireOwnedSession(tx, userId, id);
		tx.update(schema.workoutSessions)
			.set({
				endTime: session.endTime ?? new Date(endTime),
				notes: notes.trim(),
				impression,
				bodyWeight,
				bodyWeightUnit,
				updatedAt: new Date(),
			})
			.where(eq(schema.workoutSessions.id, id))
			.run();
		if (bodyWeight && bodyWeightUnit) {
			fillProfileBodyWeight(tx, userId, { bodyWeight, bodyWeightUnit });
		}
		if (session.endTime || !routine) {
			return;
		}
		if (routine.action === "update") {
			if (!session.templateId) {
				throw new ExpectedFailure(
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
		throw new ExpectedFailure("invalid", "Ids must not repeat");
	}
}

/**
 * The ids in `current` that `listed` names, in its order, then the rest of
 * `current` in theirs. Ids that `current` doesn't have are skipped.
 */
function arrange(current: string[], listed: string[]): string[] {
	const unlisted = new Set(current);
	const first = listed.filter((id) => unlisted.delete(id));
	return [...first, ...unlisted];
}

/**
 * Operation: puts a workout's set groups in the order of `listedIds`, followed
 * by any it leaves out, and numbers them from 0. The listed groups name the
 * workout, so at least one of them must exist, and all must share it.
 */
export async function reorderSetGroups(userId: string, listedIds: string[]) {
	requireDistinct(listedIds);
	return editWorkout(
		(tx) => {
			const { workoutSetGroups } = schema;
			const [workout, ...others] = tx
				.select()
				.from(workoutSetGroups)
				.where(inArray(workoutSetGroups.id, listedIds))
				.all()
				.map((group) => requireOwned(group, userId, "Set group not found"))
				.map(workoutOwner);
			if (!workout) {
				throw new ExpectedFailure("notFound", "Set groups not found");
			}
			if (others.some((o) => o.type !== workout.type || o.id !== workout.id)) {
				throw new ExpectedFailure(
					"invalid",
					"Set groups must share the same parent",
				);
			}
			requireOwnedWorkout(tx, userId, workout);
			return { workout };
		},
		(tx, { workout }) => {
			const ids = arrange(setGroupIds(tx, workout), listedIds);
			renumber(tx, schema.workoutSetGroups, ids);
		},
	);
}

/**
 * Operation: puts a set group's sets in the order of `listedIds`, followed by
 * any it leaves out, and numbers them from 0.
 */
export async function reorderSets(
	userId: string,
	setGroupId: string,
	listedIds: string[],
) {
	requireDistinct(listedIds);
	return editWorkout(
		(tx) => {
			const { workoutSetGroups, workoutSets } = schema;
			const group = tx.query.workoutSetGroups
				.findFirst({ where: eq(workoutSetGroups.id, setGroupId) })
				.sync();
			// A missing group is refused like another user's, not reported as missing.
			if (!group || group.userId !== userId) {
				throw new ExpectedFailure("notOwner", "Unauthorized");
			}
			const workout = workoutOwner(group);
			requireOwnedWorkout(tx, userId, workout);

			const listed = tx
				.select()
				.from(workoutSets)
				.where(inArray(workoutSets.id, listedIds))
				.all();
			if (
				listed.some(
					(set) => set.userId !== userId || set.setGroupId !== setGroupId,
				)
			) {
				throw new ExpectedFailure("notOwner", "Unauthorized");
			}
			return { workout };
		},
		(tx) => {
			const ids = arrange(setIds(tx, setGroupId), listedIds);
			renumber(tx, schema.workoutSets, ids);
		},
	);
}
