import type { UseMutationResult } from "@tanstack/react-query";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { WorkoutResult } from "@/lib/api-types";
import type {
	BulkEditSetGroupInput,
	CreateSetGroupInput,
	ReorderSetGroupsInput,
	ReplaceExerciseInput,
	UpdateSetGroupInput,
} from "@/lib/contracts/set-group";
import { queryKeys } from "@/lib/query-keys";
import { fetchJson } from "@/lib/request-helpers";
import {
	saveAddedExercise,
	saveWorkoutChange,
	trackWorkoutChange,
} from "@/lib/workout-cache";
import type { WorkoutOwner } from "@/lib/workout-plan";
import {
	refreshSetPositions,
	setPositionMutationKey,
} from "./use-set-mutations";

type UpdateSetGroupVariables = { id: string } & UpdateSetGroupInput;
type ReplaceExerciseVariables = { id: string } & ReplaceExerciseInput;
type BulkEditSetGroupVariables = { id: string } & BulkEditSetGroupInput;
// Create set group, returning the full updated workout
async function createSetGroup(
	input: CreateSetGroupInput,
): Promise<WorkoutResult> {
	const response = await fetch("/api/set-groups", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(input),
	});
	return fetchJson<WorkoutResult>(response, "Failed to create set group");
}
/** The workout a new set group goes in; the request names exactly one. */
function ownerNamedBy({
	sessionId,
	routineDayId,
}: CreateSetGroupInput): WorkoutOwner {
	return sessionId
		? { type: "session", id: sessionId }
		: { type: "routineDay", id: routineDayId ?? "" };
}
// Update set group, returning the full updated workout
async function updateSetGroup({
	id,
	...input
}: UpdateSetGroupVariables): Promise<WorkoutResult> {
	const response = await fetch(`/api/set-groups/${id}`, {
		method: "PATCH",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(input),
	});
	return fetchJson<WorkoutResult>(response, "Failed to update set group");
}
// Delete set group, returning the full updated workout
async function deleteSetGroup(id: string): Promise<WorkoutResult> {
	const response = await fetch(`/api/set-groups/${id}`, {
		method: "DELETE",
	});
	return fetchJson<WorkoutResult>(response, "Failed to delete set group");
}
// Reorder set groups, returning the full updated workout
async function reorderSetGroups(
	input: ReorderSetGroupsInput,
): Promise<WorkoutResult> {
	const response = await fetch("/api/set-groups/reorder", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(input),
	});
	return fetchJson<WorkoutResult>(response, "Failed to reorder set groups");
}
// Replace exercise in set group, returning the full updated workout
async function replaceExercise({
	id,
	...input
}: ReplaceExerciseVariables): Promise<WorkoutResult> {
	const response = await fetch(`/api/set-groups/${id}/replace-exercise`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(input),
	});
	return fetchJson<WorkoutResult>(response, "Failed to replace exercise");
}
// Bulk edit sets in set group, returning the full updated workout
async function bulkEditSetGroup({
	id,
	...input
}: BulkEditSetGroupVariables): Promise<WorkoutResult> {
	const response = await fetch(`/api/set-groups/${id}/bulk-edit`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(input),
	});
	return fetchJson<WorkoutResult>(response, "Failed to bulk edit");
}
export function useCreateSetGroup(): UseMutationResult<
	WorkoutResult,
	Error,
	CreateSetGroupInput
> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (input: CreateSetGroupInput) =>
			saveAddedExercise(queryClient, ownerNamedBy(input), () =>
				createSetGroup(input),
			),
		// Offline, fail now rather than hold the request with nothing on screen.
		networkMode: "always",
	});
}
export function useUpdateSetGroup(): UseMutationResult<
	WorkoutResult,
	Error,
	UpdateSetGroupVariables
> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (input: UpdateSetGroupVariables) =>
			saveWorkoutChange(queryClient, () => updateSetGroup(input)),
	});
}
export function useDeleteSetGroup(): UseMutationResult<
	WorkoutResult,
	Error,
	string
> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (id: string) =>
			trackWorkoutChange(queryClient, () => deleteSetGroup(id)),
		mutationKey: setPositionMutationKey,
		onSuccess: () => refreshSetPositions(queryClient),
	});
}
export function useReorderSetGroups(): UseMutationResult<
	WorkoutResult,
	Error,
	ReorderSetGroupsInput
> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (input: ReorderSetGroupsInput) =>
			trackWorkoutChange(queryClient, () => reorderSetGroups(input)),
		onSuccess: async () => {
			await Promise.all([
				queryClient.invalidateQueries({ queryKey: queryKeys.sessions.all }),
				queryClient.invalidateQueries({ queryKey: queryKeys.routineDays.all }),
			]);
		},
	});
}
export function useReplaceExercise(): UseMutationResult<
	WorkoutResult,
	Error,
	ReplaceExerciseVariables
> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (input: ReplaceExerciseVariables) =>
			saveWorkoutChange(queryClient, () => replaceExercise(input)),
	});
}
export function useBulkEditSetGroup(): UseMutationResult<
	WorkoutResult,
	Error,
	BulkEditSetGroupVariables
> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (input: BulkEditSetGroupVariables) =>
			saveWorkoutChange(queryClient, () => bulkEditSetGroup(input)),
	});
}
