import type { UseMutationResult } from "@tanstack/react-query";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { MutationSuccessResult } from "@/lib/api-types";
import type {
	CreateRoutineDayInput,
	RoutineDay,
	UpdateRoutineDayInput,
} from "@/lib/contracts/routine-day";
import { fetchJson } from "@/lib/request-helpers";
import { saveRoutineDay, saveRoutineDayDeletion } from "@/lib/workout-cache";

type UpdateRoutineDayVariables = { id: string } & UpdateRoutineDayInput;
// Create routine day
async function createRoutineDay(
	input: CreateRoutineDayInput,
): Promise<RoutineDay> {
	const response = await fetch("/api/routine-days", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(input),
	});
	return fetchJson<RoutineDay>(response, "Failed to create routine day");
}
// Update routine day
async function updateRoutineDay({
	id,
	...input
}: UpdateRoutineDayVariables): Promise<RoutineDay> {
	const response = await fetch(`/api/routine-days/${id}`, {
		method: "PATCH",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(input),
	});
	return fetchJson<RoutineDay>(response, "Failed to update routine day");
}
// Delete routine day
async function deleteRoutineDay(id: string): Promise<MutationSuccessResult> {
	const response = await fetch(`/api/routine-days/${id}`, {
		method: "DELETE",
	});
	return fetchJson<MutationSuccessResult>(
		response,
		"Failed to delete routine day",
	);
}
export function useCreateRoutineDay(): UseMutationResult<
	RoutineDay,
	Error,
	CreateRoutineDayInput
> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (input: CreateRoutineDayInput) =>
			saveRoutineDay(queryClient, () => createRoutineDay(input)),
	});
}
export function useUpdateRoutineDay(): UseMutationResult<
	RoutineDay,
	Error,
	UpdateRoutineDayVariables
> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (input: UpdateRoutineDayVariables) =>
			saveRoutineDay(queryClient, () => updateRoutineDay(input)),
	});
}
export function useDeleteRoutineDay(): UseMutationResult<
	MutationSuccessResult,
	Error,
	string
> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (id: string) =>
			saveRoutineDayDeletion(queryClient, id, () => deleteRoutineDay(id)),
	});
}
