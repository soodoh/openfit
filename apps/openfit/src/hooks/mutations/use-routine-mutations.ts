import type { UseMutationResult } from "@tanstack/react-query";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { MutationSuccessResult } from "@/lib/api-types";
import type {
	CreateRoutineInput,
	Routine,
	UpdateRoutineInput,
} from "@/lib/contracts/routine";
import { queryKeys } from "@/lib/query-keys";
import { fetchJson } from "@/lib/request-helpers";
import { refreshRoutineDaySearches } from "@/lib/workout-cache";

type UpdateRoutineVariables = { id: string } & UpdateRoutineInput;
// Create routine
async function createRoutine(input: CreateRoutineInput): Promise<Routine> {
	const response = await fetch("/api/routines", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(input),
	});
	return fetchJson<Routine>(response, "Failed to create routine");
}
// Update routine
async function updateRoutine({
	id,
	...input
}: UpdateRoutineVariables): Promise<Routine> {
	const response = await fetch(`/api/routines/${id}`, {
		method: "PATCH",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(input),
	});
	return fetchJson<Routine>(response, "Failed to update routine");
}
// Delete routine
async function deleteRoutine(id: string): Promise<MutationSuccessResult> {
	const response = await fetch(`/api/routines/${id}`, {
		method: "DELETE",
	});
	return fetchJson<MutationSuccessResult>(response, "Failed to delete routine");
}
export function useCreateRoutine(): UseMutationResult<
	Routine,
	Error,
	CreateRoutineInput
> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: createRoutine,
		onSuccess: () => {
			void queryClient.invalidateQueries({ queryKey: queryKeys.routines.all });
			void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all });
		},
	});
}
export function useUpdateRoutine(): UseMutationResult<
	Routine,
	Error,
	UpdateRoutineVariables
> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: updateRoutine,
		onSuccess: (_data, variables) => {
			void queryClient.invalidateQueries({
				queryKey: queryKeys.routines.detail(variables.id),
			});
			void queryClient.invalidateQueries({
				queryKey: queryKeys.routines.lists(),
			});
			void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all });
			refreshRoutineDaySearches(queryClient);
		},
	});
}
export function useDeleteRoutine(): UseMutationResult<
	MutationSuccessResult,
	Error,
	string
> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: deleteRoutine,
		onSuccess: () => {
			void queryClient.invalidateQueries({ queryKey: queryKeys.routines.all });
			void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all });
			refreshRoutineDaySearches(queryClient);
			// The response doesn't name the removed days, so every cached day is
			// marked stale. None is refetched now: one still on screen would get a 404.
			void queryClient.invalidateQueries({
				queryKey: queryKeys.routineDays.details(),
				refetchType: "none",
			});
		},
	});
}
