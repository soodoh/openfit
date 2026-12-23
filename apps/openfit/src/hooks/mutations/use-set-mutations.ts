import type { UseMutationResult } from "@tanstack/react-query";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type {
	MutationSuccessResult,
	SetDeleteResult,
	WorkoutResult,
	WorkoutSetMutationResult,
} from "@/lib/api-types";
import { queryKeys } from "@/lib/query-keys";
import { fetchJson } from "@/lib/request-helpers";
import type { WorkoutSessionWithData } from "@/lib/types";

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

// Update set
async function updateSet({
	id,
	...input
}: UpdateSetInput): Promise<WorkoutSetMutationResult> {
	const response = await fetch(`/api/sets/${id}`, {
		method: "PATCH",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(input),
	});
	return fetchJson<WorkoutSetMutationResult>(response, "Failed to update set");
}
// Delete set
async function deleteSet(id: string): Promise<SetDeleteResult> {
	const response = await fetch(`/api/sets/${id}`, {
		method: "DELETE",
	});
	return fetchJson<SetDeleteResult>(response, "Failed to delete set");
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
/**
 * Adds sets to a set group. Pass `retry: false` when adding several: retrying
 * after a lost response would add them twice.
 */
export function useCreateSet(options?: {
	retry: false;
}): UseMutationResult<WorkoutResult, Error, CreateSetInput> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: createSet,
		...options,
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
}): UseMutationResult<WorkoutSetMutationResult, Error, UpdateSetInput> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: updateSet,
		...options,
		mutationKey: setUpdateMutationKey,
		onSuccess: async (saved, update) => {
			if (update.completed !== undefined) {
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
export function useDeleteSet(): UseMutationResult<
	SetDeleteResult,
	Error,
	string
> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: deleteSet,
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
