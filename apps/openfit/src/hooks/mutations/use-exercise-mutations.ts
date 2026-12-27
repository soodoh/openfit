import type { UseMutationResult } from "@tanstack/react-query";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { MutationIdResult, MutationSuccessResult } from "@/lib/api-types";
import type {
	CreateCustomExerciseInput,
	UpdateCustomExerciseInput,
} from "@/lib/contracts/exercise";
import { queryKeys } from "@/lib/query-keys";
import { fetchJson } from "@/lib/request-helpers";

type UpdateExerciseVariables = { id: string } & UpdateCustomExerciseInput;

async function createUserExercise(
	input: CreateCustomExerciseInput,
): Promise<MutationIdResult> {
	const response = await fetch("/api/exercises", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(input),
	});
	return fetchJson<MutationIdResult>(response, "Failed to create exercise");
}

async function updateUserExercise({
	id,
	...input
}: UpdateExerciseVariables): Promise<MutationSuccessResult> {
	const response = await fetch(`/api/exercises/${id}`, {
		method: "PATCH",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(input),
	});
	return fetchJson<MutationSuccessResult>(
		response,
		"Failed to update exercise",
	);
}

async function deleteUserExercise(id: string): Promise<MutationSuccessResult> {
	const response = await fetch(`/api/exercises/${id}`, {
		method: "DELETE",
	});
	return fetchJson<MutationSuccessResult>(
		response,
		"Failed to delete exercise",
	);
}

export function useCreateUserExercise(): UseMutationResult<
	MutationIdResult,
	Error,
	CreateCustomExerciseInput
> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: createUserExercise,
		onSuccess: () => {
			void queryClient.invalidateQueries({ queryKey: queryKeys.exercises.all });
		},
	});
}

export function useUpdateUserExercise(): UseMutationResult<
	MutationSuccessResult,
	Error,
	UpdateExerciseVariables
> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: updateUserExercise,
		onSuccess: () => {
			void queryClient.invalidateQueries({ queryKey: queryKeys.exercises.all });
			// Its load type decides records and volume, live in a workout too.
			void queryClient.invalidateQueries({ queryKey: queryKeys.sessions.all });
			void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all });
		},
	});
}

export function useDeleteUserExercise(): UseMutationResult<
	MutationSuccessResult,
	Error,
	string
> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: deleteUserExercise,
		onSuccess: () => {
			void queryClient.invalidateQueries({ queryKey: queryKeys.exercises.all });
			void queryClient.invalidateQueries({ queryKey: queryKeys.sessions.all });
			void queryClient.invalidateQueries({ queryKey: queryKeys.routines.all });
			void queryClient.invalidateQueries({
				queryKey: queryKeys.routineDays.all,
			});
			void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all });
		},
	});
}
