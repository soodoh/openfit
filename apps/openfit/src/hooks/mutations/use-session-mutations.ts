import type { QueryClient, UseMutationResult } from "@tanstack/react-query";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type {
	MutationSuccessResult,
	SaveSessionAsRoutineResult,
	SessionResult,
	SyncSessionTemplateResult,
} from "@/lib/api-types";
import { queryKeys } from "@/lib/query-keys";
import { fetchJson } from "@/lib/request-helpers";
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
type SaveSessionAsRoutineInput = {
	sessionId: string;
	routineName?: string;
	dayDescription?: string;
};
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
// Delete session
async function deleteSession(id: string): Promise<MutationSuccessResult> {
	const response = await fetch(`/api/sessions/${id}`, {
		method: "DELETE",
	});
	return fetchJson<MutationSuccessResult>(response, "Failed to delete session");
}
// Sync session changes back to its routine template
async function syncSessionToTemplate(
	sessionId: string,
): Promise<SyncSessionTemplateResult> {
	const response = await fetch(`/api/sessions/${sessionId}/sync-template`, {
		method: "POST",
	});
	return fetchJson<SyncSessionTemplateResult>(
		response,
		"Failed to sync routine template",
	);
}
// Save session as a new routine
async function saveSessionAsRoutine({
	sessionId,
	...input
}: SaveSessionAsRoutineInput): Promise<SaveSessionAsRoutineResult> {
	const response = await fetch(`/api/sessions/${sessionId}/save-as-routine`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(input),
	});
	return fetchJson<SaveSessionAsRoutineResult>(
		response,
		"Failed to save session as routine",
	);
}
export function useCreateSession(): UseMutationResult<
	SessionResult,
	Error,
	CreateSessionInput
> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: createSession,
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

export function useUpdateSession(options?: {
	retry: false;
}): UseMutationResult<SessionResult, Error, UpdateSessionInput> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: updateSession,
		...options,
		onSuccess: async (session, variables) => {
			if (session?.endTime != null) {
				clearCurrentSession(queryClient, session.id);
			}
			void queryClient.invalidateQueries({
				queryKey: queryKeys.sessions.detail(variables.id),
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
export function useSyncSessionToTemplate(): UseMutationResult<
	SyncSessionTemplateResult,
	Error,
	string
> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: syncSessionToTemplate,
		onSuccess: () => {
			void queryClient.invalidateQueries({ queryKey: queryKeys.routines.all });
			void queryClient.invalidateQueries({
				queryKey: queryKeys.routineDays.all,
			});
			void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all });
		},
	});
}
export function useSaveSessionAsRoutine(): UseMutationResult<
	SaveSessionAsRoutineResult,
	Error,
	SaveSessionAsRoutineInput
> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: saveSessionAsRoutine,
		onSuccess: () => {
			void queryClient.invalidateQueries({ queryKey: queryKeys.routines.all });
			void queryClient.invalidateQueries({
				queryKey: queryKeys.routineDays.all,
			});
			void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all });
		},
	});
}
