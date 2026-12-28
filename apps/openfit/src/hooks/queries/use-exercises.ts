import type {
	InfiniteData,
	UseInfiniteQueryResult,
	UseQueryResult,
} from "@tanstack/react-query";
import { hashKey, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import type { CursorPage } from "@/lib/api-types";
import type {
	ExerciseDetail,
	ExerciseScope,
	ExerciseSummary,
} from "@/lib/contracts/exercise";
import { queryKeys } from "@/lib/query-keys";
import { fetchJson } from "@/lib/request-helpers";
import type {
	ExerciseHistoryResponse,
	LastPerformanceResponse,
} from "@/lib/types";

type ExerciseFilters = Record<string, unknown> & {
	search?: string;
	equipmentId?: string;
	equipmentIds?: string[];
	level?: "beginner" | "intermediate" | "expert";
	categoryId?: string;
	primaryMuscleId?: string;
};
// Helper to build query string
export function buildExerciseQueryString(
	filters: ExerciseFilters,
	cursor?: string,
	limit?: number,
): string {
	const params = new URLSearchParams();
	if (filters.search) {
		params.set("search", filters.search);
	}
	if (filters.equipmentId) {
		params.set("equipmentId", filters.equipmentId);
	}
	if (filters.equipmentIds) {
		for (const id of filters.equipmentIds) {
			params.append("equipmentIds", id);
		}
	}
	if (filters.level) {
		params.set("level", filters.level);
	}
	if (filters.categoryId) {
		params.set("categoryId", filters.categoryId);
	}
	if (filters.primaryMuscleId) {
		params.set("primaryMuscleId", filters.primaryMuscleId);
	}
	if (cursor) {
		params.set("cursor", cursor);
	}
	if (limit) {
		params.set("limit", String(limit));
	}
	return params.toString();
}
// Fetch paginated exercises
async function fetchExercises(
	filters: ExerciseFilters = {},
	cursor?: string,
	limit = 20,
	signal?: AbortSignal,
): Promise<CursorPage<ExerciseSummary>> {
	const queryString = buildExerciseQueryString(filters, cursor, limit);
	const response = await fetch(`/api/exercises?${queryString}`, { signal });
	return fetchJson<CursorPage<ExerciseSummary>>(
		response,
		"Failed to fetch exercises",
	);
}
// Fetch single exercise
async function fetchExercise(id: string): Promise<ExerciseDetail | null> {
	const response = await fetch(`/api/exercises/${id}`);
	if (response.status === 404) {
		return null;
	}
	return fetchJson<ExerciseDetail>(response, "Failed to fetch exercise");
}
type ExerciseSearchFilters = {
	equipmentIds?: string[];
	limit: number;
	/** Only exercises that a custom, or a shared, exercise can have as its unassisted version. */
	unassistedVersionFor?: ExerciseScope;
	excludeExerciseId?: string;
};
// Search exercises (simple list, not paginated)
async function searchExercises(
	term: string,
	{
		equipmentIds,
		limit,
		unassistedVersionFor,
		excludeExerciseId,
	}: ExerciseSearchFilters,
	signal?: AbortSignal,
): Promise<ExerciseSummary[]> {
	const params = new URLSearchParams();
	if (term) {
		params.set("q", term);
	}
	if (equipmentIds) {
		for (const id of equipmentIds) {
			params.append("equipmentIds", id);
		}
	}
	if (unassistedVersionFor) {
		params.set("unassistedVersionFor", unassistedVersionFor);
	}
	if (excludeExerciseId) {
		params.set("exclude", excludeExerciseId);
	}
	params.set("limit", String(limit));
	const response = await fetch(`/api/exercises/search?${params}`, { signal });
	return fetchJson<ExerciseSummary[]>(response, "Failed to search exercises");
}
// Search similar exercises
async function searchSimilarExercises(
	primaryMuscleIds: string[],
	options: {
		search?: string;
		equipmentIds?: string[];
		excludeExerciseId?: string;
		limit?: number;
	} = {},
): Promise<ExerciseSummary[]> {
	const params = new URLSearchParams();
	if (options.search) {
		params.set("q", options.search);
	}
	if (options.equipmentIds) {
		for (const id of options.equipmentIds) {
			params.append("equipmentIds", id);
		}
	}
	for (const id of primaryMuscleIds) {
		params.append("primaryMuscleIds", id);
	}
	if (options.excludeExerciseId) {
		params.set("exclude", options.excludeExerciseId);
	}
	if (options.limit) {
		params.set("limit", String(options.limit));
	}
	const response = await fetch(`/api/exercises/similar?${params}`);
	return fetchJson<ExerciseSummary[]>(
		response,
		"Failed to search similar exercises",
	);
}
// Hook for paginated exercise list
export function useExercises(
	filters: ExerciseFilters = {},
	options?: { enabled?: boolean },
): UseInfiniteQueryResult<
	InfiniteData<CursorPage<ExerciseSummary>, string | undefined>
> {
	return useInfiniteQuery({
		queryKey: queryKeys.exercises.list(filters),
		queryFn: async ({ pageParam, signal }) =>
			fetchExercises(filters, pageParam, 20, signal),
		getNextPageParam: (lastPage) =>
			lastPage.isDone ? undefined : (lastPage.continueCursor ?? undefined),
		initialPageParam: undefined as string | undefined,
		enabled: options?.enabled ?? true,
	});
}
// Hook for single exercise
export function useExercise(
	id: string | undefined,
	options?: { enabled?: boolean },
): UseQueryResult<ExerciseDetail | undefined> {
	return useQuery({
		queryKey: queryKeys.exercises.detail(id ?? ""),
		queryFn: async () => {
			if (!id) {
				throw new Error("Exercise id is required");
			}
			return fetchExercise(id);
		},
		select: (exercise) => exercise ?? undefined,
		enabled: Boolean(id) && (options?.enabled ?? true),
	});
}
// Hook for exercise search (simple list)
export function useExerciseSearch(
	term: string,
	equipmentIds?: string[],
	{
		enabled = true,
		limit = 20,
		...options
	}: { enabled?: boolean } & Partial<
		Omit<ExerciseSearchFilters, "equipmentIds">
	> = {},
): UseQueryResult<ExerciseSummary[]> {
	const filters = { ...options, equipmentIds, limit };
	const queryKey = queryKeys.exercises.search(term, filters);
	return useQuery({
		queryKey,
		queryFn: async ({ signal }) => searchExercises(term, filters, signal),
		enabled,
		// Hold the results while only the term changes. Another filter
		// must not show them: they could include exercises it rules out
		placeholderData: (previousData, previousQuery) =>
			hashKey(previousQuery?.queryKey.slice(-1) ?? []) ===
			hashKey(queryKey.slice(-1))
				? previousData
				: undefined,
	});
}
// Hook for similar exercises
export function useSimilarExercises(
	primaryMuscleIds: string[] | undefined,
	options: {
		search?: string;
		equipmentIds?: string[];
		excludeExerciseId?: string;
		limit?: number;
	} = {},
): UseQueryResult<ExerciseSummary[]> {
	const muscleIds = primaryMuscleIds ?? [];
	return useQuery({
		queryKey: queryKeys.exercises.similar({
			primaryMuscleIds: muscleIds,
			...options,
		}),
		queryFn: async () => searchSimilarExercises(muscleIds, options),
		enabled: muscleIds.length > 0,
	});
}

async function fetchExerciseHistory(
	exerciseId: string,
	signal?: AbortSignal,
): Promise<ExerciseHistoryResponse> {
	const response = await fetch(
		`/api/exercises/${encodeURIComponent(exerciseId)}/history`,
		{ signal },
	);
	return fetchJson<ExerciseHistoryResponse>(
		response,
		"Failed to fetch exercise history",
	);
}

async function fetchLastPerformance(
	exerciseIds: string[],
	excludeSessionId?: string,
	signal?: AbortSignal,
): Promise<LastPerformanceResponse> {
	const params = new URLSearchParams();
	params.set("exerciseIds", exerciseIds.join(","));
	if (excludeSessionId) {
		params.set("excludeSessionId", excludeSessionId);
	}
	const response = await fetch(`/api/exercises/last-performance?${params}`, {
		signal,
	});
	return fetchJson<LastPerformanceResponse>(
		response,
		"Failed to fetch last performance",
	);
}

// Hook for exercise history & personal bests
export function useExerciseHistory(
	exerciseId: string | undefined,
	options?: { enabled?: boolean },
): UseQueryResult<ExerciseHistoryResponse> {
	return useQuery({
		queryKey: queryKeys.exercises.history(exerciseId ?? ""),
		queryFn: async ({ signal }) => {
			if (!exerciseId) {
				throw new Error("Exercise id is required");
			}
			return fetchExerciseHistory(exerciseId, signal);
		},
		enabled: Boolean(exerciseId) && (options?.enabled ?? true),
	});
}

// Hook for last completed performance per exercise
export function useLastPerformance(
	exerciseIds: string[],
	excludeSessionId?: string,
	options?: { enabled?: boolean },
): UseQueryResult<LastPerformanceResponse> {
	const uniqueIds = Array.from(new Set(exerciseIds.filter(Boolean))).sort();
	return useQuery({
		queryKey: queryKeys.exercises.lastPerformance(uniqueIds, excludeSessionId),
		queryFn: async ({ signal }) =>
			fetchLastPerformance(uniqueIds, excludeSessionId, signal),
		enabled: uniqueIds.length > 0 && (options?.enabled ?? true),
	});
}
