import type { QueryClient, UseMutationResult } from "@tanstack/react-query";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { MutationSuccessResult, SessionResult } from "@/lib/api-types";
import { queryKeys } from "@/lib/query-keys";
import { fetchJson } from "@/lib/request-helpers";
import type { FinishSessionInput } from "@/lib/request-schemas";
import type { WorkoutSessionWithData } from "@/lib/types";

type CreateSessionInput = {
	name?: string;
	notes?: string;
	startTime?: number;
	endTime?: number;
	impression?: number;
	templateId?: string;
};
type UpdateSessionInput = {
	id: string;
	name?: string;
	notes?: string;
	impression?: number;
	startTime?: number;
	endTime?: number | undefined;
};
type FinishSessionVariables = { id: string } & FinishSessionInput;
// Create session
async function createSession(
	input: CreateSessionInput,
): Promise<SessionResult> {
	const response = await fetch("/api/sessions", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(input),
	});
	return fetchJson<SessionResult>(response, "Failed to create session");
}
// Update session
async function updateSession({
	id,
	...input
}: UpdateSessionInput): Promise<SessionResult> {
	const response = await fetch(`/api/sessions/${id}`, {
		method: "PATCH",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(input),
	});
	return fetchJson<SessionResult>(response, "Failed to update session");
}
// Finish session, optionally updating or saving its routine
async function finishSession({
	id,
	...input
}: FinishSessionVariables): Promise<SessionResult> {
	const response = await fetch(`/api/sessions/${id}/finish`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(input),
	});
	return fetchJson<SessionResult>(response, "Failed to finish session");
}
// Delete session
async function deleteSession(id: string): Promise<MutationSuccessResult> {
	const response = await fetch(`/api/sessions/${id}`, {
		method: "DELETE",
	});
	return fetchJson<MutationSuccessResult>(response, "Failed to delete session");
}
export function useCreateSession(): UseMutationResult<
	SessionResult,
	Error,
	CreateSessionInput
> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: createSession,
		// Retrying after a lost response could save it twice.
		retry: false,
		onSuccess: () => {
			void queryClient.invalidateQueries({ queryKey: queryKeys.sessions.all });
			void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all });
		},
	});
}
// Hide Resume immediately, without clearing a different current workout.
function clearCurrentSession(queryClient: QueryClient, id: string) {
	queryClient.setQueryData<WorkoutSessionWithData | null>(
		queryKeys.sessions.current(),
		(current) => (current?.id === id ? null : current),
	);
}

/** Refreshes everything that shows a session's details. Resolves once Logs is up to date. */
async function refreshSession(
	queryClient: QueryClient,
	id: string,
): Promise<void> {
	void queryClient.invalidateQueries({
		queryKey: queryKeys.sessions.detail(id),
	});
	void queryClient.invalidateQueries({
		queryKey: queryKeys.sessions.current(),
	});
	// Logs restores focus once the browsing results reflect the edit.
	const browsingRefresh = Promise.all([
		queryClient.invalidateQueries({
			queryKey: queryKeys.sessions.lists(),
		}),
		queryClient.invalidateQueries({
			queryKey: queryKeys.sessions.dateRanges(),
		}),
	]);
	void queryClient.invalidateQueries({
		queryKey: queryKeys.dashboard.all,
	});
	void queryClient.invalidateQueries({
		queryKey: queryKeys.exercises.historyAll(),
	});
	void queryClient.invalidateQueries({
		queryKey: queryKeys.exercises.lastPerformanceAll(),
	});
	await browsingRefresh;
}

export function useUpdateSession(): UseMutationResult<
	SessionResult,
	Error,
	UpdateSessionInput
> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: updateSession,
		onSuccess: async (session, variables) => {
			if (session?.endTime != null) {
				clearCurrentSession(queryClient, session.id);
			}
			await refreshSession(queryClient, variables.id);
		},
	});
}
export function useFinishSession(): UseMutationResult<
	SessionResult,
	Error,
	FinishSessionVariables
> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: finishSession,
		// The dialog shows the failure and lets the lifter decide to try again.
		retry: false,
		onSuccess: async (_session, { id }) => {
			clearCurrentSession(queryClient, id);
			// Even without a routine step: an earlier attempt whose response was lost may have had one.
			void queryClient.invalidateQueries({ queryKey: queryKeys.routines.all });
			void queryClient.invalidateQueries({
				queryKey: queryKeys.routineDays.all,
			});
			await refreshSession(queryClient, id);
		},
	});
}
export function useDeleteSession(): UseMutationResult<
	MutationSuccessResult,
	Error,
	string
> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: deleteSession,
		onSuccess: async (_result, id) => {
			clearCurrentSession(queryClient, id);
			const sessionsRefresh = queryClient.invalidateQueries({
				queryKey: queryKeys.sessions.all,
			});
			void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all });
			void queryClient.invalidateQueries({
				queryKey: queryKeys.exercises.historyAll(),
			});
			void queryClient.invalidateQueries({
				queryKey: queryKeys.exercises.lastPerformanceAll(),
			});
			await sessionsRefresh;
		},
	});
}
