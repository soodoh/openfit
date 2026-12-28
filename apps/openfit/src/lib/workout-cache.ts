import {
	notifyManager,
	type QueryClient,
	type QueryKey,
} from "@tanstack/react-query";
import { fetchRoutineDay } from "@/hooks/queries/use-routine-days";
import { fetchSession } from "@/hooks/queries/use-sessions";
import type { MutationSuccessResult, WorkoutResult } from "@/lib/api-types";
import type { RoutineDay } from "@/lib/contracts/routine-day";
import type { UpdateSetInput } from "@/lib/contracts/set";
import { queryKeys } from "@/lib/query-keys";
import { RequestError } from "@/lib/request-helpers";
import type { WorkoutSession, WorkoutSet, WorkoutSetGroup } from "@/lib/types";
import type { WorkoutOwner } from "@/lib/workout-plan";

/**
 * Knows how a workout (a session or a routine day) is cached, and which queries
 * depend on it. A mutation hook passes its request here and says what kind of
 * change it is.
 */

/** The workout changes one query client knows about. */
type WorkoutChanges = {
	/** Changes still waiting for their response. */
	inFlight: Set<{ overlapped: boolean }>;
	/** Each workout's latest refetch, until it ends or a newer change is saved. */
	refetches: Map<string, { done: Promise<void> }>;
	/**
	 * Per-workout revision counter bumped on saved changes, deletions, routine day
	 * updates, full writes, missing-workout detections, and refetch starts so
	 * read-only reconciliation probes can tell whether a write would be stale
	 * without touching `refetches`.
	 */
	versions: Map<string, number>;
	/**
	 * Per-workout full-sync counter bumped only when a full-workout mutation
	 * succeeds (`trySendChange`) or a `refetchWorkout` starts, so a failed
	 * reconciliation probe skips invalidation only when a newer full sync covers
	 * the workout.
	 */
	syncVersions: Map<string, number>;
	/**
	 * Workouts whose cached copies may not show where a saved change put sets yet.
	 * Each wait ends once the whole workout is written, which only ever happens
	 * with a newer one, or can't be loaded any more.
	 */
	waits: Map<string, PromiseWithResolvers<void>>;
	/** Workouts deleted here, which nothing in this module may fetch or write again. */
	deleted: Set<string>;
};

/** How long to wait before refetching a workout again after a failure. */
const REFETCH_DELAY_MS = 2000;

const changesByClient = new WeakMap<QueryClient, WorkoutChanges>();

function changesOf(queryClient: QueryClient): WorkoutChanges {
	let changes = changesByClient.get(queryClient);
	if (!changes) {
		changes = {
			inFlight: new Set(),
			refetches: new Map(),
			versions: new Map(),
			syncVersions: new Map(),
			waits: new Map(),
			deleted: new Set(),
		};
		changesByClient.set(queryClient, changes);
	}
	return changes;
}

function versionOf(queryClient: QueryClient, workoutId: string): number {
	return changesOf(queryClient).versions.get(workoutId) ?? 0;
}

function bumpVersion(queryClient: QueryClient, workoutId: string): void {
	const { versions } = changesOf(queryClient);
	versions.set(workoutId, (versions.get(workoutId) ?? 0) + 1);
}

function syncVersionOf(queryClient: QueryClient, workoutId: string): number {
	return changesOf(queryClient).syncVersions.get(workoutId) ?? 0;
}

function bumpSyncVersion(queryClient: QueryClient, workoutId: string): void {
	const { syncVersions } = changesOf(queryClient);
	syncVersions.set(workoutId, (syncVersions.get(workoutId) ?? 0) + 1);
}

function endWait(queryClient: QueryClient, workoutId: string): void {
	const { waits } = changesOf(queryClient);
	waits.get(workoutId)?.resolve();
	waits.delete(workoutId);
}

/** Stops this module from fetching or writing a deleted workout again. */
function forgetWorkout(queryClient: QueryClient, workoutId: string): void {
	const { deleted, refetches } = changesOf(queryClient);
	deleted.add(workoutId);
	refetches.delete(workoutId);
	bumpVersion(queryClient, workoutId);
	endWait(queryClient, workoutId);
}

/**
 * Counts a change as in flight during its request, and tells whether another one
 * was at any time meanwhile.
 */
async function trackChange<Result>(
	queryClient: QueryClient,
	request: () => Promise<Result>,
): Promise<{ result: Result; overlapped: boolean }> {
	const { inFlight } = changesOf(queryClient);
	const change = { overlapped: inFlight.size > 0 };
	for (const other of inFlight) other.overlapped = true;
	inFlight.add(change);
	try {
		const result = await request();
		return { result, overlapped: change.overlapped };
	} finally {
		inFlight.delete(change);
	}
}

/**
 * Sends a change to a workout while preserving `overlapped` on rejection. If it
 * overlapped another change, the returned workout may be older than what is cached.
 */
async function trySendChange<Workout extends WorkoutResult>(
	queryClient: QueryClient,
	request: () => Promise<Workout>,
): Promise<{
	attempt: { ok: true; workout: Workout } | { ok: false; error: unknown };
	overlapped: boolean;
}> {
	const { result: attempt, overlapped } = await trackChange(
		queryClient,
		async (): Promise<
			{ ok: true; workout: Workout } | { ok: false; error: unknown }
		> => {
			try {
				const workout = await request();
				// A refetch still running may have missed this change, which is written
				// or refetched next.
				changesOf(queryClient).refetches.delete(workout.id);
				bumpVersion(queryClient, workout.id);
				bumpSyncVersion(queryClient, workout.id);
				return { ok: true, workout };
			} catch (error) {
				return { ok: false, error };
			}
		},
	);
	return { attempt, overlapped };
}

/**
 * Sends a change to a workout. If it overlapped another one, the returned workout
 * may be older than what is cached.
 */
async function sendChange<Workout extends WorkoutResult>(
	queryClient: QueryClient,
	request: () => Promise<Workout>,
): Promise<{ workout: Workout; overlapped: boolean }> {
	const { attempt, overlapped } = await trySendChange(queryClient, request);
	if (!attempt.ok) throw attempt.error;
	return { workout: attempt.workout, overlapped };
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
 * Sends the deletion of the set or set group with `id` in `owner`, and resolves
 * once the cache holds the new positions. If the request fails in a way that may
 * still have saved (such as a lost response or a 404), refetches `owner` and
 * finishes the deletion when `id` is gone. Calls `onDeleted` once the deletion
 * is confirmed, before an overlapping refetch settles.
 */
export async function saveDeletion(
	queryClient: QueryClient,
	owner: WorkoutOwner,
	id: string,
	request: () => Promise<WorkoutResult>,
	onDeleted?: () => void,
): Promise<WorkoutResult> {
	const { attempt, overlapped } = await trySendChange(queryClient, request);
	let workout: WorkoutResult;
	let isLatest = true;
	if (attempt.ok) {
		workout = attempt.workout;
	} else {
		({ workout, isLatest } = await reconcileDeletedItem(
			queryClient,
			owner,
			id,
			attempt.error,
		));
	}
	onDeleted?.();
	markDependentsStale(queryClient, owner, [workout]);
	const { refetches, waits } = changesOf(queryClient);
	const mustRefetch =
		overlapped ||
		(!isLatest &&
			(cachedCopies(queryClient, owner).some((copy) =>
				containsItem(copy, id),
			) ||
				refetches.has(owner.id) ||
				waits.has(owner.id)));
	if (mustRefetch) {
		// Removed before the refetch, however long that takes: the confirmation for
		// a set group can't be closed until this resolves, but goes with its group.
		updateCopies(queryClient, owner, (copy) => withoutDeleted(copy, id));
		await refetchUntilCurrent(queryClient, owner);
	} else if (isLatest) {
		// Drop any older in-flight refetch so it cannot overwrite this write.
		refetches.delete(owner.id);
		writeWorkout(queryClient, workout);
	}
	return workout;
}

/**
 * Sends a change that moves sets or set groups without removing any (a reorder,
 * or the restore of a deleted set), and resolves once the cache holds the new
 * positions and components have been told. A failed change changes nothing.
 */
export async function savePositionChange(
	queryClient: QueryClient,
	request: () => Promise<WorkoutResult>,
): Promise<WorkoutResult> {
	const workout = await saveChange(queryClient, request, (owner) =>
		refetchUntilCurrent(queryClient, owner),
	);
	// Components hear of a cache write in a later task. Resolving after them lets
	// an optimistic order stay up until they have the saved one.
	await new Promise<void>((resolve) => notifyManager.schedule(resolve));
	return workout;
}

/**
 * Sends the request for a new session, and opens it if it is unfinished. A failed
 * request changes nothing.
 */
export async function saveNewSession(
	queryClient: QueryClient,
	request: () => Promise<WorkoutSession>,
): Promise<WorkoutSession> {
	const { result: session } = await trackChange(queryClient, request);
	const owner = ownerOf(session);
	// A fetch may have brought the session in before this response. Then it may have
	// been changed, finished or even deleted since.
	if (!changesOf(queryClient).deleted.has(session.id)) {
		const newest = cachedCopies(queryClient, owner)[0] ?? session;
		replaceEntry(queryClient, detailKey(owner), newest);
		if (!isFinished(newest)) {
			const currentKey = queryKeys.sessions.current();
			const current = queryClient.getQueryData<WorkoutSession | null>(
				currentKey,
			);
			if (current && current.id !== session.id) {
				void refresh(queryClient, [currentKey]);
			} else {
				replaceEntry(queryClient, currentKey, newest);
			}
		}
	}
	void refreshLogs(queryClient);
	// The dashboard's total counts every session, finished or not.
	void refresh(queryClient, [queryKeys.dashboard.all]);
	return session;
}

/**
 * Sends an edit of a session's details, and resolves once Logs shows it. A failed
 * edit changes nothing.
 */
export async function saveSessionEdit(
	queryClient: QueryClient,
	request: () => Promise<WorkoutSession>,
): Promise<WorkoutSession> {
	const { workout: session, overlapped } = await sendChange(
		queryClient,
		request,
	);
	const owner = ownerOf(session);
	const { endTime } = session;
	markDependentsStale(queryClient, owner, [session]);
	let refetched: Promise<void> | undefined;
	if (overlapped) {
		if (endTime !== null) {
			// Certain before the refetch: the app never reopens a session.
			updateCopies(queryClient, owner, (copy) => ({ ...copy, endTime }));
		}
		refetched = refetchWorkout(queryClient, owner);
	} else {
		writeWorkout(queryClient, session);
	}
	if (endTime !== null) endCurrentSession(queryClient, session.id);
	await Promise.all([refetched, refreshLogs(queryClient)]);
	return session;
}

/**
 * Sends a new body weight for the user's profile. The server also gives it to
 * the workout in progress if that has none, so that workout is fetched again. A
 * change to it sent meanwhile may be answered without the body weight, which
 * makes the two overlap. A failed save changes nothing.
 */
export async function saveProfileBodyWeight<Result>(
	queryClient: QueryClient,
	request: () => Promise<Result>,
): Promise<Result> {
	const { result } = await trackChange(queryClient, request);
	const current = queryClient.getQueryData<WorkoutSession | null>(
		queryKeys.sessions.current(),
	);
	// Not awaited: the profile is saved, however long the workout takes.
	if (current) void refetchWorkout(queryClient, ownerOf(current));
	return result;
}

/**
 * Like `saveSessionEdit`, for finishing a workout, which can also change routines
 * and give the profile a body weight.
 */
export function saveFinishedSession(
	queryClient: QueryClient,
	request: () => Promise<WorkoutSession>,
): Promise<WorkoutSession> {
	return saveSessionEdit(queryClient, async () => {
		const session = await request();
		// Here, so that it doesn't wait for Logs. Even if this request had no routine
		// step or body weight: an earlier attempt whose response was lost may have.
		void refresh(queryClient, [
			queryKeys.routines.all,
			queryKeys.routineDays.all,
			queryKeys.userProfile.all,
		]);
		return session;
	});
}

/**
 * Sends the deletion of the session with `id`, and resolves once Logs shows it is
 * gone. If the request fails in a way that may still have saved (such as a lost
 * response or a 404), checks whether the session is gone and completes the
 * deletion if so.
 */
export async function saveSessionDeletion(
	queryClient: QueryClient,
	id: string,
	request: () => Promise<MutationSuccessResult>,
): Promise<MutationSuccessResult> {
	let result: MutationSuccessResult;
	try {
		({ result } = await trackChange(queryClient, async () => {
			const success = await request();
			forgetWorkout(queryClient, id);
			return success;
		}));
	} catch (error) {
		const owner: WorkoutOwner = { type: "session", id };
		if (changesOf(queryClient).deleted.has(id) || !mightHaveSaved(error)) {
			throw error;
		}
		let session: WorkoutSession | null;
		try {
			session = await fetchSession(id);
		} catch (fetchError) {
			if (
				!isAuthRefusal(fetchError) &&
				!changesOf(queryClient).deleted.has(id)
			) {
				// Not awaited: the failure should show now; queries retry and refetch
				// once the server can be reached.
				void invalidateCopies(queryClient, owner, [
					queryKeys.sessions.dateRanges(),
				]);
				markDependentsStale(queryClient, owner, []);
			}
			throw error;
		}
		if (session !== null) throw error;
		forgetWorkout(queryClient, id);
		result = { success: true };
	}
	await finishSessionDeletion(queryClient, id);
	return result;
}

function finishSessionDeletion(
	queryClient: QueryClient,
	id: string,
): Promise<void> {
	// Not removed: a dialog that still shows the session would fetch it again.
	replaceEntry(queryClient, queryKeys.sessions.detail(id), null);
	for (const queryKey of logsKeys()) {
		// First, because cancelling later would restore the list with the session.
		void queryClient.cancelQueries({ queryKey }, { silent: true });
		queryClient.setQueriesData<{ id: string }[]>({ queryKey }, (sessions) =>
			sessions?.filter((session) => session.id !== id),
		);
	}
	endCurrentSession(queryClient, id);
	// Whether or not it was finished: the dashboard's total counts every session.
	markDependentsStale(queryClient, { type: "session", id }, []);
	return refreshLogs(queryClient);
}

/**
 * Sends the creation of a routine day, or an edit of its name or schedule. The
 * response has no set groups, so its fields are merged into the cached day, if
 * there is one. A failed change changes nothing.
 */
export async function saveRoutineDay(
	queryClient: QueryClient,
	request: () => Promise<RoutineDay>,
): Promise<RoutineDay> {
	const { result, overlapped } = await trackChange(queryClient, async () => {
		const day = await request();
		// A refetch still running may have read the day before this change.
		const dropped = changesOf(queryClient).refetches.delete(day.id);
		bumpVersion(queryClient, day.id);
		return { day, dropped };
	});
	const { day, dropped } = result;
	const owner: WorkoutOwner = { type: "routineDay", id: day.id };
	if (!overlapped) {
		updateCopies(queryClient, owner, (copy) => ({ ...copy, ...day }));
	}
	// A set change may be waiting for the refetch that was dropped. After an
	// overlap the response may be older than the cached day.
	if (dropped || (overlapped && queryClient.getQueryState(detailKey(owner)))) {
		void refetchWorkout(queryClient, owner);
	}
	refreshRoutineDayDependents(queryClient, [
		queryKeys.routines.detail(day.routineId),
		queryKeys.routines.lists(),
	]);
	return day;
}

/**
 * Sends the deletion of the routine day with `id`. If the request fails in a
 * way that may still have saved (such as a lost response or a 404), checks
 * whether the day is gone and completes the deletion if so.
 */
export async function saveRoutineDayDeletion(
	queryClient: QueryClient,
	id: string,
	request: () => Promise<MutationSuccessResult>,
): Promise<MutationSuccessResult> {
	let result: MutationSuccessResult;
	try {
		({ result } = await trackChange(queryClient, async () => {
			const success = await request();
			forgetWorkout(queryClient, id);
			return success;
		}));
	} catch (error) {
		const owner: WorkoutOwner = { type: "routineDay", id };
		if (changesOf(queryClient).deleted.has(id) || !mightHaveSaved(error)) {
			throw error;
		}
		let confirmedDeleted = false;
		try {
			await fetchRoutineDay(id);
		} catch (fetchError) {
			if (changesOf(queryClient).deleted.has(id)) {
				throw error;
			}
			if (isNotFound(fetchError)) {
				confirmedDeleted = true;
			} else {
				if (!isAuthRefusal(fetchError)) {
					// Not awaited: the failure should show now; queries retry and refetch
					// once the server can be reached.
					void invalidateCopies(queryClient, owner);
					refreshRoutineDayDependents(queryClient, [queryKeys.routines.all]);
				}
				throw error;
			}
		}
		if (!confirmedDeleted) throw error;
		forgetWorkout(queryClient, id);
		result = { success: true };
	}
	// Not removed: an editor that still shows the day would fetch it again.
	replaceEntry(queryClient, queryKeys.routineDays.detail(id), null);
	// The request doesn't say which routine the day was in.
	refreshRoutineDayDependents(queryClient, [queryKeys.routines.all]);
	return result;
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

/** Whether a workout is a session with an end time. */
function isFinished(workout: WorkoutResult): boolean {
	return "endTime" in workout && workout.endTime !== null;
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

/** Fills an entry that holds only one workout. */
function replaceEntry(
	queryClient: QueryClient,
	queryKey: QueryKey,
	workout: WorkoutResult | null,
): void {
	// A running fetch isn't needed any more. Cancelling takes effect at once.
	void queryClient.cancelQueries({ queryKey, exact: true });
	queryClient.setQueryData(queryKey, workout);
}

/**
 * Takes a session that was finished or deleted off the screen as the current one.
 * Another one may be unfinished, so the server is asked which is current now.
 */
function endCurrentSession(queryClient: QueryClient, id: string): void {
	const queryKey = queryKeys.sessions.current();
	const current = queryClient.getQueryData<WorkoutSession | null>(queryKey);
	if (current?.id === id) replaceEntry(queryClient, queryKey, null);
	void refresh(queryClient, [queryKey]);
}

/** Puts the whole workout in its detail entry and in every other cached copy. */
function writeWorkout(queryClient: QueryClient, workout: WorkoutResult): void {
	const owner = ownerOf(workout);
	replaceEntry(queryClient, detailKey(owner), workout);
	if (owner.type === "session") {
		const currentKey = queryKeys.sessions.current();
		const current = queryClient.getQueryData<WorkoutResult | null>(currentKey);
		if (current?.id === owner.id) {
			const finished = isFinished(workout);
			replaceEntry(queryClient, currentKey, finished ? null : workout);
			// Another session may be the current one. The next fetch will tell.
			if (finished) {
				void queryClient.invalidateQueries({
					queryKey: currentKey,
					refetchType: "none",
				});
			}
		}
	}
	updateCopies(queryClient, owner, () => workout);
	bumpVersion(queryClient, owner.id);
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

function containsItem(workout: WorkoutResult, id: string): boolean {
	return workout.setGroups.some(
		(group) => group.id === id || group.sets.some((set) => set.id === id),
	);
}

/** Whether a failed delete may still have committed (or hit an already-gone item). */
function mightHaveSaved(error: unknown): boolean {
	return (
		!(error instanceof RequestError) ||
		error.status === 404 ||
		error.status === 408 ||
		error.status >= 500
	);
}

function isNotFound(error: unknown): boolean {
	return error instanceof RequestError && error.status === 404;
}

function isAuthRefusal(error: unknown): boolean {
	return error instanceof RequestError && [401, 403].includes(error.status);
}

function isTerminalFetchError(error: unknown): boolean {
	return isAuthRefusal(error) || isNotFound(error);
}

function handleMissingWorkout(
	queryClient: QueryClient,
	owner: WorkoutOwner,
): void {
	const { deleted, refetches } = changesOf(queryClient);
	refetches.delete(owner.id);
	bumpVersion(queryClient, owner.id);
	endWait(queryClient, owner.id);
	if (!deleted.has(owner.id)) {
		void invalidateCopies(queryClient, owner);
	}
}

function fetchWorkout(owner: WorkoutOwner): Promise<WorkoutResult | null> {
	return owner.type === "session"
		? fetchSession(owner.id)
		: fetchRoutineDay(owner.id);
}

async function invalidateCopies(
	queryClient: QueryClient,
	owner: WorkoutOwner,
	extraKeys: QueryKey[] = [],
): Promise<void> {
	await Promise.all(
		[...copyKeys(owner), ...extraKeys].map((queryKey) =>
			queryClient.invalidateQueries({ queryKey }),
		),
	);
}

/**
 * After a delete failed in a way that may still have saved, checks `owner` on
 * the server without displacing any running `refetchWorkout`. Resolves with the
 * fetched workout and whether no newer revision superseded the probe when `id`
 * is gone; otherwise leaves the cache untouched if `id` is still there, or
 * marks copies stale when the server cannot be reached, and rethrows `error`.
 */
async function reconcileDeletedItem(
	queryClient: QueryClient,
	owner: WorkoutOwner,
	id: string,
	error: unknown,
): Promise<{ workout: WorkoutResult; isLatest: boolean }> {
	const { deleted } = changesOf(queryClient);
	if (deleted.has(owner.id) || !mightHaveSaved(error)) {
		throw error;
	}
	const startVersion = versionOf(queryClient, owner.id);
	const startSyncVersion = syncVersionOf(queryClient, owner.id);
	let workout: WorkoutResult | null;
	try {
		workout = await fetchWorkout(owner);
	} catch (fetchError) {
		if (isNotFound(fetchError)) {
			handleMissingWorkout(queryClient, owner);
		} else if (isAuthRefusal(fetchError)) {
			endWait(queryClient, owner.id);
		} else if (
			syncVersionOf(queryClient, owner.id) === startSyncVersion &&
			!deleted.has(owner.id)
		) {
			// Not awaited: the failure should show now; queries retry and refetch
			// once the server can be reached.
			void invalidateCopies(queryClient, owner);
			markDependentsStale(queryClient, owner, cachedCopies(queryClient, owner));
		}
		throw error;
	}
	if (deleted.has(owner.id)) throw error;
	if (!workout) {
		handleMissingWorkout(queryClient, owner);
		throw error;
	}
	if (!containsItem(workout, id)) {
		return {
			workout,
			isLatest: versionOf(queryClient, owner.id) === startVersion,
		};
	}
	throw error;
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
	const { refetches, deleted } = changesOf(queryClient);
	if (deleted.has(owner.id)) {
		endWait(queryClient, owner.id);
		return Promise.resolve();
	}
	const refetch = { done: Promise.resolve() };
	refetches.set(owner.id, refetch);
	bumpVersion(queryClient, owner.id);
	bumpSyncVersion(queryClient, owner.id);
	const isLatest = () => refetches.get(owner.id) === refetch;
	const run = async () => {
		try {
			const workout = await fetchWorkout(owner);
			if (!workout) endWait(queryClient, owner.id);
			else if (isLatest()) writeWorkout(queryClient, workout);
		} catch (error) {
			// The workout is gone or the user signed out: trying again won't help.
			if (isTerminalFetchError(error)) endWait(queryClient, owner.id);
			if (isLatest()) {
				// Leave it to the queries, which retry and wait for a connection.
				await invalidateCopies(queryClient, owner);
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
 * known. A change to a session known to be unfinished affects nothing.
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
	void refresh(queryClient, dependents);
}

/**
 * Refreshes what lists routine days: the given routine queries, the "Start from a
 * Routine" picker and the dashboard's scheduled workouts.
 */
function refreshRoutineDayDependents(
	queryClient: QueryClient,
	routineKeys: QueryKey[],
): void {
	void refresh(queryClient, [
		...routineKeys,
		queryKeys.routineDays.searches(),
		queryKeys.dashboard.todayWorkouts(),
	]);
}

/**
 * Refreshes the "Start from a Routine" picker, which lists routine days under
 * their routine's name.
 */
export function refreshRoutineDaySearches(queryClient: QueryClient): void {
	void refresh(queryClient, [queryKeys.routineDays.searches()]);
}

/**
 * Takes a deleted routine's days out of the picker, and marks cached days stale.
 * The response doesn't say which days went, so all are marked and none is
 * refetched now: one still on screen would get a 404.
 */
export function refreshDeletedRoutineDays(queryClient: QueryClient): void {
	refreshRoutineDaySearches(queryClient);
	const queryKey = queryKeys.routineDays.details();
	// A refetch already running may have read the day before the deletion, and
	// would clear the mark. A first load stays: nothing would start it again.
	void queryClient.cancelQueries({
		queryKey,
		predicate: ({ state }) => state.data !== undefined,
	});
	void queryClient.invalidateQueries({ queryKey, refetchType: "none" });
}

/** The Logs list and calendar. */
function logsKeys(): QueryKey[] {
	return [queryKeys.sessions.lists(), queryKeys.sessions.dateRanges()];
}

/**
 * Refreshes the Logs list and calendar. Logs restores focus once they show the
 * change, so a change made from there waits for this.
 */
function refreshLogs(queryClient: QueryClient): Promise<void> {
	return refresh(queryClient, logsKeys());
}

/** Marks queries stale, and resolves once those on screen have been refetched. */
async function refresh(
	queryClient: QueryClient,
	keys: QueryKey[],
): Promise<void> {
	await Promise.all(
		keys.map((queryKey) => {
			// A fetch already running may bring back older results, and would clear the
			// stale mark. Cancelled first, because cancelling restores the earlier
			// state. Silent, so that whoever waits for the old fetch gets the new one.
			void queryClient.cancelQueries({ queryKey }, { silent: true });
			return queryClient.invalidateQueries({ queryKey });
		}),
	);
}
