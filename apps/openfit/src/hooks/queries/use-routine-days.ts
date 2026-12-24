import type { UseQueryResult } from "@tanstack/react-query";
import { useQuery } from "@tanstack/react-query";
import type { RoutineDay, RoutineDayDetail } from "@/lib/contracts/routine-day";
import { queryKeys } from "@/lib/query-keys";
import { fetchJson, RequestError } from "@/lib/request-helpers";

// Fetch routine day with full data
export async function fetchRoutineDay(id: string): Promise<RoutineDayDetail> {
	const response = await fetch(`/api/routine-days/${id}`);
	if (response.status === 404) {
		throw new RequestError("Routine day not found", response.status);
	}
	return fetchJson<RoutineDayDetail>(response, "Failed to fetch routine day");
}
// Search routine days
async function searchRoutineDays(
	term: string,
	limit = 10,
): Promise<RoutineDay[]> {
	const params = new URLSearchParams();
	if (term) {
		params.set("search", term);
	}
	params.set("limit", String(limit));
	const response = await fetch(`/api/routine-days?${params}`);
	return fetchJson<RoutineDay[]>(response, "Failed to search routine days");
}

function routineDaySearchQueryKey(term: string, limit: number) {
	return [...queryKeys.routineDays.search(term), { limit }] as const;
}
// Hook for single routine day with full data
export function useRoutineDay(
	id: string | undefined,
): UseQueryResult<RoutineDayDetail> {
	return useQuery({
		queryKey: queryKeys.routineDays.detail(id ?? ""),
		queryFn: async () => {
			if (!id) {
				throw new Error("Routine day id is required");
			}
			return fetchRoutineDay(id);
		},
		enabled: Boolean(id),
	});
}
// Hook for searching routine days
export function useRoutineDaySearch(
	term: string,
	limit = 10,
): UseQueryResult<RoutineDay[]> {
	return useQuery({
		queryKey: routineDaySearchQueryKey(term, limit),
		queryFn: async () => searchRoutineDays(term, limit),
	});
}
