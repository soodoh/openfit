import type { UseMutationResult } from "@tanstack/react-query";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { MutationSuccessResult } from "@/lib/api-types";
import type {
	CreateSessionInput,
	FinishSessionInput,
	UpdateSessionInput,
} from "@/lib/contracts/session";
import { fetchJson } from "@/lib/request-helpers";
import type { WorkoutSession } from "@/lib/types";
import {
	saveFinishedSession,
	saveNewSession,
	saveSessionDeletion,
	saveSessionEdit,
} from "@/lib/workout-cache";

type UpdateSessionVariables = { id: string } & UpdateSessionInput;
type FinishSessionVariables = { id: string } & FinishSessionInput;
// Create session
async function createSession(
	input: CreateSessionInput,
): Promise<WorkoutSession> {
	const response = await fetch("/api/sessions", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(input),
	});
	return fetchJson<WorkoutSession>(response, "Failed to create session");
}
// Update session
async function updateSession({
	id,
	...input
}: UpdateSessionVariables): Promise<WorkoutSession> {
	const response = await fetch(`/api/sessions/${id}`, {
		method: "PATCH",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(input),
	});
	return fetchJson<WorkoutSession>(response, "Failed to update session");
}
// Finish session, optionally updating or saving its routine
async function finishSession({
	id,
	...input
}: FinishSessionVariables): Promise<WorkoutSession> {
	const response = await fetch(`/api/sessions/${id}/finish`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(input),
	});
	return fetchJson<WorkoutSession>(response, "Failed to finish session");
}
// Delete session
async function deleteSession(id: string): Promise<MutationSuccessResult> {
	const response = await fetch(`/api/sessions/${id}`, {
		method: "DELETE",
	});
	return fetchJson<MutationSuccessResult>(response, "Failed to delete session");
}
export function useCreateSession(): UseMutationResult<
	WorkoutSession,
	Error,
	CreateSessionInput
> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (input: CreateSessionInput) =>
			saveNewSession(queryClient, () => createSession(input)),
	});
}
export function useUpdateSession(): UseMutationResult<
	WorkoutSession,
	Error,
	UpdateSessionVariables
> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (input: UpdateSessionVariables) =>
			saveSessionEdit(queryClient, () => updateSession(input)),
	});
}
export function useFinishSession(): UseMutationResult<
	WorkoutSession,
	Error,
	FinishSessionVariables
> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (input: FinishSessionVariables) =>
			saveFinishedSession(queryClient, () => finishSession(input)),
	});
}
export function useDeleteSession(): UseMutationResult<
	MutationSuccessResult,
	Error,
	string
> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (id: string) =>
			saveSessionDeletion(queryClient, id, () => deleteSession(id)),
	});
}
