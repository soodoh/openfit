import type { UseMutationResult } from "@tanstack/react-query";
import {
	useIsMutating,
	useMutation,
	useQueryClient,
} from "@tanstack/react-query";
import type { WorkoutResult } from "@/lib/api-types";
import type {
	CreateSetInput,
	ReorderSetsInput,
	RestoreSetInput,
	UpdateSetInput,
} from "@/lib/contracts/set";
import { queryKeys } from "@/lib/query-keys";
import { fetchJson } from "@/lib/request-helpers";
import type { WorkoutSet, WorkoutSetGroup } from "@/lib/types";
import {
	findSavedSet,
	saveDeletion,
	saveRestoredSet,
	saveSetEdit,
	saveWorkoutChange,
	trackWorkoutChange,
} from "@/lib/workout-cache";
import type { WorkoutOwner } from "@/lib/workout-plan";

type UpdateSetVariables = { id: string } & UpdateSetInput;
type DeleteSetVariables = {
	id: string;
	/**
	 * Called as soon as the server has deleted the set. The mutation can stay
	 * pending after that, until the cache holds the new positions.
	 */
	onDeleted?: () => void;
};
/** Where a set is in its workout, by position rather than saved order. */
export type SetOrigin = {
	owner: WorkoutOwner;
	setGroup: WorkoutSetGroup;
	/** The set group's position in the workout. */
	groupPosition: number;
	/** The set's position in its set group. */
	position: number;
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
/** For changes that move sets or set groups; see `useSetPositionsChanging`. */
export const setPositionMutationKey = ["set-position"] as const;

// Update set, returning the full updated workout
async function updateSet({
	id,
	...input
}: UpdateSetVariables): Promise<WorkoutResult> {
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
// Reorder sets, returning the full updated workout
async function reorderSets(input: ReorderSetsInput): Promise<WorkoutResult> {
	const response = await fetch("/api/sets/reorder", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(input),
	});
	return fetchJson<WorkoutResult>(response, "Failed to reorder sets");
}
// Adds one set, or several at once, to a set group
export function useCreateSet(): UseMutationResult<
	WorkoutResult,
	Error,
	CreateSetInput
> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (input: CreateSetInput) =>
			saveWorkoutChange(queryClient, () => createSet(input)),
	});
}
export function useUpdateSet(): UseMutationResult<
	WorkoutResult,
	Error,
	UpdateSetVariables
> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (edit: UpdateSetVariables) =>
			saveSetEdit(queryClient, edit, () => updateSet(edit)),
		mutationKey: setUpdateMutationKey,
	});
}
/**
 * Gets a set and its group as last saved, plus the edits of the set that are still
 * being saved: leaving a field by pressing Delete set sends both together.
 */
export function useLatestSaved() {
	const queryClient = useQueryClient();
	return (shownSet: WorkoutSet, { owner, setGroup }: SetOrigin) => {
		const latest = findSavedSet(queryClient, owner, shownSet.id) ?? {
			set: shownSet,
			setGroup,
		};
		for (const { state } of queryClient.getMutationCache().findAll({
			mutationKey: setUpdateMutationKey,
			status: "pending",
		})) {
			const edit = state.variables as UpdateSetVariables;
			if (edit.id === shownSet.id) latest.set = { ...latest.set, ...edit };
		}
		return latest;
	};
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
	DeleteSetVariables
> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: ({ id, onDeleted }: DeleteSetVariables) =>
			saveDeletion(queryClient, id, async () => {
				const workout = await deleteSet(id);
				onDeleted?.();
				return workout;
			}),
		mutationKey: setPositionMutationKey,
	});
}
export function useRestoreSet(): UseMutationResult<
	WorkoutResult,
	Error,
	RestoreSetInput
> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (input: RestoreSetInput) =>
			saveRestoredSet(queryClient, () => restoreSet(input)),
		mutationKey: setPositionMutationKey,
	});
}
export function useReorderSets(): UseMutationResult<
	WorkoutResult,
	Error,
	ReorderSetsInput
> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (input: ReorderSetsInput) =>
			trackWorkoutChange(queryClient, () => reorderSets(input)),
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
