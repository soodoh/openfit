import type { QueryClient, QueryKey } from "@tanstack/react-query";
import { fetchRoutineDay } from "@/hooks/queries/use-routine-days";
import { fetchSession } from "@/hooks/queries/use-sessions";
import type { WorkoutResult } from "@/lib/api-types";
import type { UpdateSetInput } from "@/lib/contracts/set";
import { queryKeys } from "@/lib/query-keys";
import { RequestError } from "@/lib/request-helpers";
import type { WorkoutSet, WorkoutSetGroup } from "@/lib/types";
import type { WorkoutOwner } from "@/lib/workout-plan";

/**
 * Knows how a workout (a session or a routine day) is cached, and which queries
 * depend on it. A mutation hook passes its request here and says what kind of
 * change it is. Hooks that use `trackWorkoutChange` still refresh the cache
 * themselves.
 */

/** The workout changes one query client knows about. */
type WorkoutChanges = {
	/** Changes still waiting for their response. */
	inFlight: Set<{ overlapped: boolean }>;
	/** Each workout's latest refetch, until it ends or a newer change is saved. */
	refetches: Map<string, { done: Promise<void> }>;
	/**
	 * Workouts whose cached copies may not show a saved deletion or restore yet.
	 * Each wait ends once the whole workout is written, which only ever happens
	 * with a newer one, or can't be loaded any more.
	 */
	waits: Map<string, PromiseWithResolvers<void>>;
};

/** How long to wait before refetching a workout again after a failure. */
const REFETCH_DELAY_MS = 2000;

const changesByClient = new WeakMap<QueryClient, WorkoutChanges>();

function changesOf(queryClient: QueryClient): WorkoutChanges {
	let changes = changesByClient.get(queryClient);
	if (!changes) {
		changes = { inFlight: new Set(), refetches: new Map(), waits: new Map() };
		changesByClient.set(queryClient, changes);
	}
	return changes;
}

function endWait(queryClient: QueryClient, workoutId: string): void {
	const { waits } = changesOf(queryClient);
	waits.get(workoutId)?.resolve();
	waits.delete(workoutId);
}

/**
 * Sends a change, and tells whether another one was in flight at any time during
 * its request. If so, the returned workout may be older than what is cached.
 */
async function sendChange(
	queryClient: QueryClient,
	request: () => Promise<WorkoutResult>,
): Promise<{
	workout: WorkoutResult;
	overlapped: boolean;
	droppedRefetch: boolean;
}> {
	const { inFlight, refetches } = changesOf(queryClient);
	const change = { overlapped: inFlight.size > 0 };
	for (const other of inFlight) other.overlapped = true;
	inFlight.add(change);
	try {
		const workout = await request();
		// A refetch still running may have missed this change, whose hook updates
		// or refreshes the workout next.
		const droppedRefetch = refetches.delete(workout.id);
		return { workout, overlapped: change.overlapped, droppedRefetch };
	} finally {
		inFlight.delete(change);
	}
}

/**
 * Sends a reorder, whose hook still refreshes the cache itself, so that
 * overlapping changes know their response may be out of date.
 */
export async function trackWorkoutChange(
	queryClient: QueryClient,
	request: () => Promise<WorkoutResult>,
): Promise<WorkoutResult> {
	const { workout, droppedRefetch } = await sendChange(queryClient, request);
	// A change may be waiting on the dropped refetch, so another takes its place.
	if (droppedRefetch) void refetchWorkout(queryClient, ownerOf(workout));
	return workout;
}

/**
 * Sends a change and writes the returned workout to the cache, or lets `refetch`
 * update the cache if the change overlapped another one. A failed change changes
 * nothing.
 */
async function saveChange(
	queryClient: QueryClient,
	request: () => Promise<WorkoutResult>,
	refetch: (owner: WorkoutOwner) => Promise<void>,
): Promise<WorkoutResult> {
	const { workout, overlapped } = await sendChange(queryClient, request);
	const owner = ownerOf(workout);
	markDependentsStale(queryClient, owner, [workout]);
	if (overlapped) {
		await refetch(owner);
	} else {
		writeWorkout(queryClient, workout);
	}
	return workout;
}

/**
 * Sends a change that adds to a workout or edits a set group, and resolves once
 * the cache holds the result. A failed change changes nothing.
 */
export function saveWorkoutChange(
	queryClient: QueryClient,
	request: () => Promise<WorkoutResult>,
): Promise<WorkoutResult> {
	return saveChange(queryClient, request, (owner) =>
		refetchWorkout(queryClient, owner),
	);
}

/**
 * Like `saveWorkoutChange`, for adding an exercise to `owner`. A failed request
 * may still have saved it, if only the response was lost, so a failure refetches
 * the workout.
 */
export async function saveAddedExercise(
	queryClient: QueryClient,
	owner: WorkoutOwner,
	request: () => Promise<WorkoutResult>,
): Promise<WorkoutResult> {
	try {
		return await saveWorkoutChange(queryClient, request);
	} catch (error) {
		markDependentsStale(queryClient, owner, cachedCopies(queryClient, owner));
		// Not awaited: the failure should show now.
		void refetchWorkout(queryClient, owner);
		throw error;
	}
}

/**
 * Sends an edit of one set and puts the result in the cache before it resolves.
 * A failed edit changes nothing.
 */
export async function saveSetEdit(
	queryClient: QueryClient,
	{ id, ...edited }: { id: string } & UpdateSetInput,
	request: () => Promise<WorkoutResult>,
): Promise<WorkoutResult> {
	const { workout, overlapped } = await sendChange(queryClient, request);
	if (overlapped) {
		const saved = findWorkoutSet(workout, id);
		if (saved) {
			updateCopies(queryClient, ownerOf(workout), (copy) =>
				withEditedSet(copy, saved, edited),
			);
		}
		// Not awaited: the edit is already on screen, and a slow or offline
		// refetch would keep it "saving".
		void refetchWorkout(queryClient, ownerOf(workout));
	} else {
		writeWorkout(queryClient, workout);
	}
	markDependentsStale(queryClient, ownerOf(workout), [workout]);
	return workout;
}

/**
 * Sends the deletion of the set or set group with `id`, and resolves once the
 * cache holds the new positions. A failed deletion changes nothing.
 */
export function saveDeletion(
	queryClient: QueryClient,
	id: string,
	request: () => Promise<WorkoutResult>,
): Promise<WorkoutResult> {
	return saveChange(queryClient, request, (owner) => {
		// Removed before the refetch, however long that takes: the confirmation for
		// a set group can't be closed until this resolves, but goes with its group.
		updateCopies(queryClient, owner, (copy) => withoutDeleted(copy, id));
		return refetchUntilCurrent(queryClient, owner);
	});
}

/**
 * Sends the restore of a deleted set, and resolves once the cache holds the new
 * positions. A failed restore changes nothing.
 */
export function saveRestoredSet(
	queryClient: QueryClient,
	request: () => Promise<WorkoutResult>,
): Promise<WorkoutResult> {
	return saveChange(queryClient, request, (owner) =>
		refetchUntilCurrent(queryClient, owner),
	);
}

/** A set and its set group as last saved, if a copy of the workout is cached. */
export function findSavedSet(
	queryClient: QueryClient,
	owner: WorkoutOwner,
	setId: string,
): { set: WorkoutSet; setGroup: WorkoutSetGroup } | undefined {
	const [newest] = cachedCopies(queryClient, owner);
	return newest && locateSet(newest, setId);
}

/** The set with `setId` in a returned workout, unless it has been deleted since. */
export function findWorkoutSet(
	workout: WorkoutResult,
	setId: string,
): WorkoutSet | undefined {
	return locateSet(workout, setId)?.set;
}

function locateSet(
	workout: WorkoutResult,
	setId: string,
): { set: WorkoutSet; setGroup: WorkoutSetGroup } | undefined {
	for (const setGroup of workout.setGroups) {
		const set = setGroup.sets.find(({ id }) => id === setId);
		if (set) return { set, setGroup };
	}
	return undefined;
}

/** `workout` with the `edited` fields of one set taken from `saved`. */
function withEditedSet(
	workout: WorkoutResult,
	saved: WorkoutSet,
	edited: UpdateSetInput,
): WorkoutResult {
	const patch = (set: WorkoutSet): WorkoutSet => {
		const patched = { ...set };
		const take = <Field extends keyof WorkoutSet>(field: Field) => {
			patched[field] = saved[field];
		};
		for (const field of Object.keys(edited) as (keyof UpdateSetInput)[]) {
			take(field);
		}
		if (edited.repetitionUnitId !== undefined) take("repetitionUnit");
		if (edited.weightUnitId !== undefined) take("weightUnit");
		return patched;
	};
	return {
		...workout,
		setGroups: workout.setGroups.map((group) => ({
			...group,
			sets: group.sets.map((set) => (set.id === saved.id ? patch(set) : set)),
		})),
	};
}

/** `workout` without the set or set group with `id`, or a group that empties. */
function withoutDeleted(workout: WorkoutResult, id: string): WorkoutResult {
	return {
		...workout,
		setGroups: workout.setGroups.flatMap((group) => {
			if (group.id === id) return [];
			const sets = group.sets.filter((set) => set.id !== id);
			if (sets.length === group.sets.length) return [group];
			return sets.length > 0 ? [{ ...group, sets }] : [];
		}),
	};
}

function ownerOf(workout: WorkoutResult): WorkoutOwner {
	return {
		type: "routineId" in workout ? "routineDay" : "session",
		id: workout.id,
	};
}

function detailKey({ type, id }: WorkoutOwner): QueryKey {
	return type === "session"
		? queryKeys.sessions.detail(id)
		: queryKeys.routineDays.detail(id);
}

/** Every entry that can hold a copy of the workout, by itself or in a list. */
function copyKeys(owner: WorkoutOwner): QueryKey[] {
	return owner.type === "session"
		? [
				detailKey(owner),
				queryKeys.sessions.current(),
				queryKeys.sessions.lists(),
			]
		: [detailKey(owner)];
}

/** The copies of the workout that are cached now, the last fetched one first. */
function cachedCopies(
	queryClient: QueryClient,
	owner: WorkoutOwner,
): WorkoutResult[] {
	const queryCache = queryClient.getQueryCache();
	return copyKeys(owner)
		.flatMap((queryKey) => queryCache.findAll({ queryKey }))
		.sort((a, b) => b.state.dataUpdatedAt - a.state.dataUpdatedAt)
		.flatMap(
			({ state }) =>
				(state.data as WorkoutResult | WorkoutResult[] | null | undefined) ??
				[],
		)
		.filter((copy) => copy.id === owner.id);
}

/** Puts the whole workout in its detail entry and in every other cached copy. */
function writeWorkout(queryClient: QueryClient, workout: WorkoutResult): void {
	const owner = ownerOf(workout);
	const replace = (queryKey: QueryKey) => {
		// These entries hold only this workout, so a running fetch isn't needed
		// any more. Cancelling takes effect at once.
		void queryClient.cancelQueries({ queryKey, exact: true });
		queryClient.setQueryData(queryKey, workout);
	};
	replace(detailKey(owner));
	if (owner.type === "session") {
		const currentKey = queryKeys.sessions.current();
		const current = queryClient.getQueryData<WorkoutResult | null>(currentKey);
		if (current?.id === owner.id) replace(currentKey);
	}
	updateCopies(queryClient, owner, () => workout);
	endWait(queryClient, owner.id);
}

/**
 * Changes every cached copy of a workout. A fetch already running for one of the
 * entries may bring back older data, so it starts over.
 */
function updateCopies(
	queryClient: QueryClient,
	owner: WorkoutOwner,
	update: (copy: WorkoutResult) => WorkoutResult,
): void {
	const updateData = (
		data: WorkoutResult | WorkoutResult[] | null | undefined,
	) => {
		if (Array.isArray(data)) {
			return data.map((copy) => (copy.id === owner.id ? update(copy) : copy));
		}
		return data?.id === owner.id ? update(data) : data;
	};
	const queryCache = queryClient.getQueryCache();
	for (const queryKey of copyKeys(owner)) {
		for (const query of queryCache.findAll({ queryKey })) {
			const { dataUpdatedAt, isInvalidated } = query.state;
			// The rest of the entry is no fresher than it was.
			queryClient.setQueryData(query.queryKey, updateData, {
				updatedAt: dataUpdatedAt,
			});
			if (isInvalidated) query.invalidate();
			if (query.state.fetchStatus === "fetching") {
				// Silent, so that whoever waits for the old fetch gets the new one.
				void query.cancel({ silent: true });
				query.fetch().catch(() => {
					// The query's own state reports the failure.
				});
			}
		}
	}
}

/**
 * Fetches one workout and writes it to every copy, unless a newer change is saved
 * first. Resolves once the cache is up to date, or stale if the workout can't be
 * fetched. If a newer refetch has taken over, waits for that one too.
 */
function refetchWorkout(
	queryClient: QueryClient,
	owner: WorkoutOwner,
): Promise<void> {
	const { refetches } = changesOf(queryClient);
	const refetch = { done: Promise.resolve() };
	refetches.set(owner.id, refetch);
	const isLatest = () => refetches.get(owner.id) === refetch;
	const run = async () => {
		try {
			const workout =
				owner.type === "session"
					? await fetchSession(owner.id)
					: await fetchRoutineDay(owner.id);
			if (!workout) endWait(queryClient, owner.id);
			else if (isLatest()) writeWorkout(queryClient, workout);
		} catch (error) {
			// The workout is gone or the user signed out: trying again won't help.
			if (
				error instanceof RequestError &&
				[401, 403, 404].includes(error.status)
			) {
				endWait(queryClient, owner.id);
			}
			if (isLatest()) {
				// Leave it to the queries, which retry and wait for a connection.
				await Promise.all(
					copyKeys(owner).map((queryKey) =>
						queryClient.invalidateQueries({ queryKey }),
					),
				);
			}
		}
		if (isLatest()) refetches.delete(owner.id);
		await refetches.get(owner.id)?.done;
	};
	refetch.done = run();
	return refetch.done;
}

/**
 * Keeps refetching a workout until the cache holds one that is newer than the
 * change just saved, or it can't be loaded any more. Resolves as soon as that is
 * so, even if an older refetch is still running. A query that is refetched or
 * cancelled meanwhile doesn't end the wait.
 */
function refetchUntilCurrent(
	queryClient: QueryClient,
	owner: WorkoutOwner,
): Promise<void> {
	const { waits } = changesOf(queryClient);
	const wait = waits.get(owner.id) ?? Promise.withResolvers<void>();
	waits.set(owner.id, wait);
	const keepTrying = async () => {
		while (waits.get(owner.id) === wait) {
			await refetchWorkout(queryClient, owner);
			await new Promise((resolve) => setTimeout(resolve, REFETCH_DELAY_MS));
		}
	};
	void keepTrying();
	return wait.promise;
}

/**
 * Refreshes what is calculated from the workout, given the copies of it that are
 * known. A session known to be unfinished affects nothing.
 */
function markDependentsStale(
	queryClient: QueryClient,
	{ type }: WorkoutOwner,
	copies: WorkoutResult[],
): void {
	const dependents: QueryKey[] = [];
	const unfinished =
		copies.length > 0 &&
		copies.every((copy) => "endTime" in copy && copy.endTime === null);
	if (type === "routineDay") {
		// They show the day's exercise and set counts.
		dependents.push(queryKeys.dashboard.todayWorkouts());
	} else if (!unfinished) {
		dependents.push(
			queryKeys.dashboard.all,
			queryKeys.exercises.historyAll(),
			queryKeys.exercises.lastPerformanceAll(),
		);
	}
	for (const queryKey of dependents) {
		// A fetch already running may bring back older results, and would clear the
		// stale mark. Cancelled first, because cancelling restores the earlier state.
		void queryClient.cancelQueries({ queryKey });
		void queryClient.invalidateQueries({ queryKey });
	}
}
