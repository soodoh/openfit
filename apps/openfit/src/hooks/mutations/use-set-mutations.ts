import type { UseMutationResult } from "@tanstack/react-query";
import {
	useIsMutating,
	useMutation,
	useQueryClient,
} from "@tanstack/react-query";
import type { MutationSuccessResult, WorkoutResult } from "@/lib/api-types";
import { queryKeys } from "@/lib/query-keys";
import { fetchJson } from "@/lib/request-helpers";
import type {
	WorkoutSessionWithData,
	WorkoutSet,
	WorkoutSetGroup,
} from "@/lib/types";
import type { WorkoutOwner } from "@/lib/workout-plan";

type CreateSetInput = {
	setGroupId: string;
} & (
	| { exerciseIds: string[] }
	| {
			exerciseId: string;
			type?: "NORMAL" | "WARMUP" | "DROPSET" | "FAILURE";
			reps?: number;
			repetitionUnitId?: string;
			weight?: number;
			weightUnitId?: string;
			restTime?: number;
			rpe?: number | null;
	  }
);
type UpdateSetInput = {
	id: string;
	type?: "NORMAL" | "WARMUP" | "DROPSET" | "FAILURE";
	reps?: number;
	repetitionUnitId?: string;
	weight?: number;
	weightUnitId?: string;
	restTime?: number;
	rpe?: number | null;
	completed?: boolean;
};
/** Where a set is in its workout, by position rather than saved order. */
export type SetOrigin = {
	owner: WorkoutOwner;
	setGroup: Pick<WorkoutSetGroup, "id" | "type"> & {
		comment: string | null;
		position: number;
	};
	/** The set's position in its set group. */
	position: number;
};
type RestoreSetInput = Pick<SetOrigin, "owner" | "setGroup"> & {
	set: Pick<
		WorkoutSet,
		| "id"
		| "exerciseId"
		| "type"
		| "reps"
		| "repetitionUnitId"
		| "weight"
		| "weightUnitId"
		| "restTime"
		| "completed"
	> & { rpe: number | null; position: number };
};
type ReorderSetsInput = {
	setGroupId: string;
	setIds: string[];
};
// Create sets, returning the full updated workout
async function createSet(input: CreateSetInput): Promise<WorkoutResult> {
	const response = await fetch("/api/sets", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(input),
	});
	return fetchJson<WorkoutResult>(response, "Failed to create set");
}
export const setUpdateMutationKey = ["update-set"] as const;
const setPositionMutationKey = ["set-position"] as const;

/** The set with `setId` in a returned workout, unless it has been deleted since. */
export function findWorkoutSet(workout: WorkoutResult, setId: string) {
	for (const group of workout.setGroups) {
		for (const set of group.sets) {
			if (set.id === setId) return set;
		}
	}
	return undefined;
}

// Update set, returning the full updated workout
async function updateSet({
	id,
	...input
}: UpdateSetInput): Promise<WorkoutResult> {
	const response = await fetch(`/api/sets/${id}`, {
		method: "PATCH",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(input),
	});
	return fetchJson<WorkoutResult>(response, "Failed to update set");
}
// Delete set, and its group if that empties it, returning the full updated workout
async function deleteSet(id: string): Promise<WorkoutResult> {
	const response = await fetch(`/api/sets/${id}`, {
		method: "DELETE",
	});
	return fetchJson<WorkoutResult>(response, "Failed to delete set");
}
// Put a deleted set back, returning the full updated workout
async function restoreSet(input: RestoreSetInput): Promise<WorkoutResult> {
	const response = await fetch("/api/sets/restore", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(input),
	});
	return fetchJson<WorkoutResult>(response, "Failed to restore set");
}
// Reorder sets
async function reorderSets(
	input: ReorderSetsInput,
): Promise<MutationSuccessResult> {
	const response = await fetch("/api/sets/reorder", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(input),
	});
	return fetchJson<MutationSuccessResult>(response, "Failed to reorder sets");
}
// Adds one set, or several at once, to a set group
export function useCreateSet(): UseMutationResult<
	WorkoutResult,
	Error,
	CreateSetInput
> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: createSet,
		// Retrying after a lost response would add the sets twice.
		retry: false,
		onSuccess: () => {
			void queryClient.invalidateQueries({ queryKey: queryKeys.sessions.all });
			void queryClient.invalidateQueries({
				queryKey: queryKeys.routineDays.all,
			});
			void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all });
			void queryClient.invalidateQueries({
				queryKey: queryKeys.exercises.historyAll(),
			});
			void queryClient.invalidateQueries({
				queryKey: queryKeys.exercises.lastPerformanceAll(),
			});
		},
	});
}
export function useUpdateSet(options?: {
	retry: false;
}): UseMutationResult<WorkoutResult, Error, UpdateSetInput> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: updateSet,
		...options,
		mutationKey: setUpdateMutationKey,
		onSuccess: async (workout, update) => {
			// Patch only the edited set: the rest of a response that arrives late
			// is older than what a quicker one has already put in the cache.
			const saved = findWorkoutSet(workout, update.id);
			if (update.completed !== undefined && saved) {
				const currentKey = queryKeys.sessions.current();
				await queryClient.cancelQueries({ queryKey: currentKey });
				queryClient.setQueryData<WorkoutSessionWithData | null>(
					currentKey,
					(session) => {
						if (
							!session?.setGroups.some((group) => group.id === saved.setGroupId)
						)
							return session;
						return {
							...session,
							setGroups: session.setGroups.map((group) =>
								group.id !== saved.setGroupId
									? group
									: {
											...group,
											sets: group.sets.map((set) =>
												set.id !== saved.id
													? set
													: {
															...set,
															completed: saved.completed,
															weight: saved.weight,
															reps: saved.reps,
														},
											),
										},
							),
						};
					},
				);
			}
			void queryClient.invalidateQueries({ queryKey: queryKeys.sessions.all });
			void queryClient.invalidateQueries({
				queryKey: queryKeys.routineDays.all,
			});
			void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all });
			void queryClient.invalidateQueries({
				queryKey: queryKeys.exercises.historyAll(),
			});
			void queryClient.invalidateQueries({
				queryKey: queryKeys.exercises.lastPerformanceAll(),
			});
		},
	});
}
/**
 * Whether a delete or restore is still changing where sets are, so the positions
 * on screen can't be relied on yet.
 */
export function useSetPositionsChanging(): boolean {
	return useIsMutating({ mutationKey: setPositionMutationKey }) > 0;
}
export function useDeleteSet(): UseMutationResult<
	WorkoutResult,
	Error,
	string
> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: deleteSet,
		mutationKey: setPositionMutationKey,
		// Pending until the workout on screen shows the new positions.
		onSuccess: async () => {
			const refreshedWorkout = Promise.all([
				queryClient.invalidateQueries({ queryKey: queryKeys.sessions.all }),
				queryClient.invalidateQueries({ queryKey: queryKeys.routineDays.all }),
			]);
			void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all });
			void queryClient.invalidateQueries({
				queryKey: queryKeys.exercises.historyAll(),
			});
			void queryClient.invalidateQueries({
				queryKey: queryKeys.exercises.lastPerformanceAll(),
			});
			await refreshedWorkout;
		},
	});
}
export function useRestoreSet(): UseMutationResult<
	WorkoutResult,
	Error,
	RestoreSetInput
> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: restoreSet,
		mutationKey: setPositionMutationKey,
		// Pending until the workout on screen shows the new positions.
		onSuccess: async () => {
			const refreshedWorkout = Promise.all([
				queryClient.invalidateQueries({ queryKey: queryKeys.sessions.all }),
				queryClient.invalidateQueries({ queryKey: queryKeys.routineDays.all }),
			]);
			void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all });
			void queryClient.invalidateQueries({
				queryKey: queryKeys.exercises.historyAll(),
			});
			void queryClient.invalidateQueries({
				queryKey: queryKeys.exercises.lastPerformanceAll(),
			});
			await refreshedWorkout;
		},
	});
}
export function useReorderSets(): UseMutationResult<
	MutationSuccessResult,
	Error,
	ReorderSetsInput
> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: reorderSets,
		onSuccess: async () => {
			const refreshedOrder = Promise.all([
				queryClient.invalidateQueries({ queryKey: queryKeys.sessions.all }),
				queryClient.invalidateQueries({ queryKey: queryKeys.routineDays.all }),
			]);
			void queryClient.invalidateQueries({
				queryKey: queryKeys.exercises.historyAll(),
			});
			void queryClient.invalidateQueries({
				queryKey: queryKeys.exercises.lastPerformanceAll(),
			});
			await refreshedOrder;
		},
	});
}
