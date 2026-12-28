import { afterEach, assert, describe, expect, it, vi } from "vitest";
import { renderHook } from "vitest-browser-react";
import { queryKeys } from "@/lib/query-keys";
import { mockJsonError, mockJsonSuccess } from "@/test/fetch";
import { createExerciseDetail, createExerciseSummary } from "@/test/fixtures";
import { createTestQueryWrapper } from "@/test/query-client";
import {
	buildExerciseQueryString,
	useExercise,
	useExerciseHistory,
	useExerciseSearch,
	useExercises,
	useLastPerformance,
	useSimilarExercises,
} from "./use-exercises";

type FetchMock = {
	mock: {
		calls: unknown[][];
	};
};

function getFetchRequest(fetchMock: FetchMock) {
	const [input, init] = fetchMock.mock.calls[0] ?? [];

	assert(typeof input === "string", "fetch input should be a URL string");

	return {
		url: new URL(input, "http://localhost"),
		init,
	};
}

function createDeferred<T>() {
	let resolve!: (value: T | PromiseLike<T>) => void;
	const promise = new Promise<T>((res) => {
		resolve = res;
	});

	return { promise, resolve };
}

const exercise = createExerciseSummary({
	equipmentId: "equipment-1",
	force: "push",
	mechanic: "compound",
	primaryMuscleIds: ["muscle-1"],
	imageUrl: "/bench.jpg",
});

const originalFetch = globalThis.fetch;

describe("use-exercises queries", () => {
	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
		expect(globalThis.fetch).toBe(originalFetch);
	});

	it("does not fetch a single exercise when the id is undefined", async () => {
		const fetchMock = mockJsonSuccess(exercise);
		vi.stubGlobal("fetch", fetchMock);
		const { wrapper } = createTestQueryWrapper();

		const { result } = await renderHook(() => useExercise(undefined), {
			wrapper,
		});

		await vi.waitFor(() => {
			expect(result.current.fetchStatus).toBe("idle");
		});

		expect(result.current.data).toBeUndefined();
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it("fetches a single exercise in full", async () => {
		const detail = createExerciseDetail({
			id: "exercise-1",
			primaryMuscleIds: ["muscle-1"],
			secondaryMuscleIds: ["muscle-2"],
			instructions: ["Press"],
			imageUrls: ["/bench-1.jpg", "/bench-2.jpg"],
		});
		const fetchMock = mockJsonSuccess(detail);
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper();

		const { result } = await renderHook(() => useExercise("exercise-1"), {
			wrapper,
		});

		await vi.waitFor(() => {
			expect(result.current.isSuccess).toBe(true);
		});

		expect(result.current.data).toEqual(detail);
		expect(getFetchRequest(fetchMock).url.pathname).toBe(
			"/api/exercises/exercise-1",
		);
		expect(
			queryClient.getQueryData(queryKeys.exercises.detail("exercise-1")),
		).toEqual(detail);
	});

	it("returns undefined for a missing exercise", async () => {
		const fetchMock = vi.fn(() =>
			Promise.resolve(
				Response.json({ error: "Exercise not found" }, { status: 404 }),
			),
		);
		vi.stubGlobal("fetch", fetchMock);
		const { wrapper } = createTestQueryWrapper();

		const { result } = await renderHook(() => useExercise("missing-exercise"), {
			wrapper,
		});

		await vi.waitFor(() => {
			expect(result.current.isSuccess).toBe(true);
		});

		expect(result.current.data).toBeUndefined();
	});

	it("requests a filtered exercise page with the expected query semantics", async () => {
		const page = {
			page: [exercise],
			isDone: true,
		};
		const fetchMock = mockJsonSuccess(page);
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper();

		const filters = {
			search: "bench",
			equipmentIds: ["equipment-1", "equipment-2"],
			level: "beginner" as const,
			categoryId: "category-1",
			primaryMuscleId: "muscle-1",
		};

		const { result } = await renderHook(() => useExercises(filters), {
			wrapper,
		});

		await vi.waitFor(() => {
			expect(result.current.isSuccess).toBe(true);
		});

		expect(result.current.data?.pages[0]).toEqual(page);
		const request = getFetchRequest(fetchMock);
		expect(request.url.pathname).toBe("/api/exercises");
		expect(request.url.searchParams.get("search")).toBe("bench");
		expect(request.url.searchParams.getAll("equipmentIds")).toEqual([
			"equipment-1",
			"equipment-2",
		]);
		expect(request.url.searchParams.get("level")).toBe("beginner");
		expect(request.url.searchParams.get("categoryId")).toBe("category-1");
		expect(request.url.searchParams.get("primaryMuscleId")).toBe("muscle-1");
		expect(request.url.searchParams.get("limit")).toBe("20");
		expect(request.init).toEqual(
			expect.objectContaining({ signal: expect.any(AbortSignal) }),
		);
		expect(
			queryClient.getQueryData(queryKeys.exercises.list(filters)),
		).toBeDefined();
	});

	it("requests an unfiltered exercise page without optional filters", async () => {
		const page = {
			page: [exercise],
			isDone: true,
		};
		const fetchMock = mockJsonSuccess(page);
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper();

		const { result } = await renderHook(() => useExercises(), { wrapper });

		await vi.waitFor(() => {
			expect(result.current.isSuccess).toBe(true);
		});

		expect(result.current.data?.pages[0]).toEqual(page);
		const request = getFetchRequest(fetchMock);
		expect(request.url.pathname).toBe("/api/exercises");
		expect(request.url.searchParams.get("search")).toBeNull();
		expect(request.url.searchParams.get("equipmentId")).toBeNull();
		expect(request.url.searchParams.getAll("equipmentIds")).toEqual([]);
		expect(request.url.searchParams.get("level")).toBeNull();
		expect(request.url.searchParams.get("categoryId")).toBeNull();
		expect(request.url.searchParams.get("primaryMuscleId")).toBeNull();
		expect(request.url.searchParams.get("limit")).toBe("20");
		expect(
			queryClient.getQueryData(queryKeys.exercises.list({})),
		).toBeDefined();
	});

	it("builds exercise query strings with a cursor, singular equipment filter, and gym equipmentIds", async () => {
		const queryString = buildExerciseQueryString(
			{
				equipmentId: "equipment-1",
				equipmentIds: ["equipment-2", "equipment-3"],
			},
			"cursor-2",
			20,
		);
		const params = new URLSearchParams(queryString);

		expect(params.get("equipmentId")).toBe("equipment-1");
		expect(params.getAll("equipmentIds")).toEqual([
			"equipment-2",
			"equipment-3",
		]);
		expect(params.get("cursor")).toBe("cursor-2");
		expect(params.get("limit")).toBe("20");
	});

	it("omits the limit parameter when none is provided", async () => {
		const queryString = buildExerciseQueryString(
			{ equipmentId: "equipment-1" },
			undefined,
			0,
		);
		const params = new URLSearchParams(queryString);

		expect(params.get("equipmentId")).toBe("equipment-1");
		expect(params.get("cursor")).toBeNull();
		expect(params.get("limit")).toBeNull();
	});

	it("uses the continue cursor to fetch the next exercise page", async () => {
		const firstPage = {
			page: [exercise],
			isDone: false,
			continueCursor: "cursor-2",
		};
		const secondPage = {
			page: [{ ...exercise, id: "exercise-2", name: "Incline Press" }],
			isDone: true,
		};
		const fetchMock = vi
			.fn()
			.mockResolvedValueOnce(Response.json(firstPage))
			.mockResolvedValueOnce(Response.json(secondPage));
		vi.stubGlobal("fetch", fetchMock);
		const { wrapper } = createTestQueryWrapper();

		const { result } = await renderHook(() => useExercises(), { wrapper });

		await vi.waitFor(() => {
			expect(result.current.isSuccess).toBe(true);
		});

		expect(result.current.hasNextPage).toBe(true);

		await result.current.fetchNextPage();

		await vi.waitFor(() => {
			expect(result.current.data?.pages).toHaveLength(2);
		});

		const secondRequest = fetchMock.mock.calls[1]?.[0];
		expect(typeof secondRequest).toBe("string");

		const nextUrl = new URL(secondRequest as string, "http://localhost");
		expect(nextUrl.pathname).toBe("/api/exercises");
		expect(nextUrl.searchParams.get("cursor")).toBe("cursor-2");
		expect(nextUrl.searchParams.get("limit")).toBe("20");
		expect(result.current.data?.pages[1]).toEqual(secondPage);
	});

	it("requests exercise searches with the limit in the cache key", async () => {
		const results = [exercise];
		const fetchMock = mockJsonSuccess(results);
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper();

		const { result } = await renderHook(
			() => useExerciseSearch("bench", ["equipment-1"], { limit: 5 }),
			{ wrapper },
		);

		await vi.waitFor(() => {
			expect(result.current.isSuccess).toBe(true);
		});

		expect(result.current.data).toEqual(results);
		const request = getFetchRequest(fetchMock);
		expect(request.url.pathname).toBe("/api/exercises/search");
		expect(request.url.searchParams.get("q")).toBe("bench");
		expect(request.url.searchParams.getAll("equipmentIds")).toEqual([
			"equipment-1",
		]);
		expect(request.url.searchParams.get("limit")).toBe("5");
		expect(
			queryClient.getQueryData(
				queryKeys.exercises.search("bench", {
					equipmentIds: ["equipment-1"],
					limit: 5,
				}),
			),
		).toEqual(results);
	});

	it("searches for an unassisted version", async () => {
		const fetchMock = mockJsonSuccess([exercise]);
		vi.stubGlobal("fetch", fetchMock);
		const { wrapper } = createTestQueryWrapper();

		const { result } = await renderHook(
			() =>
				useExerciseSearch("", undefined, {
					unassistedVersionFor: "shared",
					excludeExerciseId: "band",
				}),
			{ wrapper },
		);
		await vi.waitFor(() => expect(result.current.isSuccess).toBe(true));

		const { searchParams } = getFetchRequest(fetchMock).url;
		expect(searchParams.get("unassistedVersionFor")).toBe("shared");
		expect(searchParams.get("exclude")).toBe("band");
	});

	it("keeps exercise search enabled even when the search term is empty", async () => {
		const results = [exercise];
		const fetchMock = mockJsonSuccess(results);
		vi.stubGlobal("fetch", fetchMock);
		const { wrapper } = createTestQueryWrapper();

		const { result } = await renderHook(
			() => useExerciseSearch("", undefined),
			{
				wrapper,
			},
		);

		await vi.waitFor(() => {
			expect(result.current.isSuccess).toBe(true);
		});

		expect(result.current.data).toEqual(results);
		const request = getFetchRequest(fetchMock);
		expect(request.url.pathname).toBe("/api/exercises/search");
		expect(request.url.searchParams.get("q")).toBeNull();
		expect(request.url.searchParams.get("limit")).toBe("20");
	});

	it("keeps previous search results visible while a new exercise search is loading", async () => {
		const firstResults = [exercise];
		const nextResults = createDeferred<Response>();
		const fetchMock = vi
			.fn()
			.mockResolvedValueOnce(Response.json(firstResults))
			.mockReturnValueOnce(nextResults.promise);
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper();

		const { result, rerender } = await renderHook(
			(props?: { term: string }) =>
				useExerciseSearch(props?.term ?? "bench", ["equipment-1"], {
					limit: 5,
				}),
			{
				initialProps: { term: "bench" },
				wrapper,
			},
		);

		await vi.waitFor(() => {
			expect(result.current.isSuccess).toBe(true);
		});

		await rerender({ term: "press" });

		await vi.waitFor(() => {
			expect(result.current.isPlaceholderData).toBe(true);
		});

		expect(result.current.data).toEqual(firstResults);
		expect(fetchMock).toHaveBeenCalledTimes(2);
		expect(
			queryClient.getQueryData(
				queryKeys.exercises.search("press", {
					equipmentIds: ["equipment-1"],
					limit: 5,
				}),
			),
		).toBeUndefined();

		nextResults.resolve(Response.json([exercise]));

		await vi.waitFor(() => {
			expect(result.current.isPlaceholderData).toBe(false);
			expect(result.current.data).toEqual([exercise]);
		});
	});

	it("drops previous search results while another equipment filter is loading", async () => {
		const fetchMock = vi
			.fn()
			.mockResolvedValueOnce(Response.json([exercise]))
			.mockReturnValueOnce(createDeferred<Response>().promise);
		vi.stubGlobal("fetch", fetchMock);
		const { wrapper } = createTestQueryWrapper();

		const { result, rerender } = await renderHook(
			(props?: { equipmentIds: string[] }) =>
				useExerciseSearch("", props?.equipmentIds),
			{ wrapper },
		);

		await vi.waitFor(() => {
			expect(result.current.isSuccess).toBe(true);
		});

		await rerender({ equipmentIds: ["equipment-1"] });

		await vi.waitFor(() => {
			expect(fetchMock).toHaveBeenCalledTimes(2);
		});
		expect(result.current.data).toBeUndefined();
	});

	it("does not fetch similar exercises without primary muscle ids", async () => {
		const fetchMock = mockJsonSuccess([exercise]);
		vi.stubGlobal("fetch", fetchMock);
		const { wrapper } = createTestQueryWrapper();

		const { result } = await renderHook(() => useSimilarExercises(undefined), {
			wrapper,
		});

		await vi.waitFor(() => {
			expect(result.current.fetchStatus).toBe("idle");
		});

		expect(result.current.data).toBeUndefined();
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it("requests similar exercises when muscle ids are present", async () => {
		const similarExercises = [exercise];
		const fetchMock = mockJsonSuccess(similarExercises);
		vi.stubGlobal("fetch", fetchMock);
		const { wrapper } = createTestQueryWrapper();

		const { result } = await renderHook(
			() =>
				useSimilarExercises(["muscle-1", "muscle-2"], {
					search: "press",
					equipmentIds: ["equipment-1"],
					excludeExerciseId: "exercise-9",
					limit: 5,
				}),
			{ wrapper },
		);

		await vi.waitFor(() => {
			expect(result.current.isSuccess).toBe(true);
		});

		expect(result.current.data).toEqual(similarExercises);
		const request = getFetchRequest(fetchMock);
		expect(request.url.pathname).toBe("/api/exercises/similar");
		expect(request.url.searchParams.get("q")).toBe("press");
		expect(request.url.searchParams.getAll("equipmentIds")).toEqual([
			"equipment-1",
		]);
		expect(request.url.searchParams.getAll("primaryMuscleIds")).toEqual([
			"muscle-1",
			"muscle-2",
		]);
		expect(request.url.searchParams.get("exclude")).toBe("exercise-9");
		expect(request.url.searchParams.get("limit")).toBe("5");
	});

	it("requests similar exercises without optional search filters", async () => {
		const similarExercises = [exercise];
		const fetchMock = mockJsonSuccess(similarExercises);
		vi.stubGlobal("fetch", fetchMock);
		const { wrapper } = createTestQueryWrapper();

		const { result } = await renderHook(
			() => useSimilarExercises(["muscle-1"]),
			{
				wrapper,
			},
		);

		await vi.waitFor(() => {
			expect(result.current.isSuccess).toBe(true);
		});

		expect(result.current.data).toEqual(similarExercises);
		const request = getFetchRequest(fetchMock);
		expect(request.url.pathname).toBe("/api/exercises/similar");
		expect(request.url.searchParams.get("q")).toBeNull();
		expect(request.url.searchParams.getAll("equipmentIds")).toEqual([]);
		expect(request.url.searchParams.getAll("primaryMuscleIds")).toEqual([
			"muscle-1",
		]);
		expect(request.url.searchParams.get("exclude")).toBeNull();
		expect(request.url.searchParams.get("limit")).toBeNull();
	});

	it("surfaces search failures for single exercises", async () => {
		const fetchMock = mockJsonError("Exercise request failed", { status: 500 });
		vi.stubGlobal("fetch", fetchMock);
		const { wrapper } = createTestQueryWrapper();

		const { result } = await renderHook(() => useExercise("exercise-1"), {
			wrapper,
		});

		await vi.waitFor(() => {
			expect(result.current.isError).toBe(true);
		});

		expect((result.current.error as Error).message).toBe(
			"Exercise request failed",
		);
	});

	it("fetches exercise history when enabled and skips when disabled or id is missing", async () => {
		const historyPayload = {
			exerciseId: "exercise-1",
			personalBests: {
				maxWeight: {
					value: 205,
					unit: "lbs",
					date: "2026-04-12T10:00:00.000Z",
					sessionId: "session-1",
				},
				bestE1rm: {
					value: 239.2,
					unit: "lbs",
					date: "2026-04-12T10:00:00.000Z",
					sessionId: "session-1",
				},
				bestSetVolume: {
					value: 1025,
					unit: "lbs",
					date: "2026-04-12T10:00:00.000Z",
					sessionId: "session-1",
				},
				totalSessions: 1,
			},
			sessions: [],
		};
		const fetchMock = mockJsonSuccess(historyPayload);
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper();

		const { result: disabledResult } = await renderHook(
			() => useExerciseHistory("exercise-1", { enabled: false }),
			{ wrapper },
		);
		await vi.waitFor(() => {
			expect(disabledResult.current.fetchStatus).toBe("idle");
		});
		expect(fetchMock).not.toHaveBeenCalled();

		const { result: missingResult } = await renderHook(
			() => useExerciseHistory(undefined),
			{ wrapper },
		);
		await vi.waitFor(() => {
			expect(missingResult.current.fetchStatus).toBe("idle");
		});
		expect(fetchMock).not.toHaveBeenCalled();

		const { result } = await renderHook(
			() => useExerciseHistory("exercise-1"),
			{ wrapper },
		);
		await vi.waitFor(() => {
			expect(result.current.isSuccess).toBe(true);
		});

		expect(result.current.data).toEqual(historyPayload);
		const request = getFetchRequest(fetchMock);
		expect(request.url.pathname).toBe("/api/exercises/exercise-1/history");
		expect(
			queryClient.getQueryData(queryKeys.exercises.history("exercise-1")),
		).toEqual(historyPayload);
	});

	it("fetches last performance with deduplicated ids and optional excludeSessionId", async () => {
		const lastPerfPayload = {
			"exercise-1": {
				sessionId: "session-0",
				sessionName: "Push Day",
				date: "2026-04-12T10:00:00.000Z",
				sets: [
					{
						order: 0,
						type: "NORMAL",
						reps: 8,
						weight: 185,
						weightUnit: "lbs",
						repetitionUnit: "Reps",
					},
				],
			},
		};
		const fetchMock = mockJsonSuccess(lastPerfPayload);
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper();

		const { result: emptyResult } = await renderHook(
			() => useLastPerformance([], "session-1"),
			{ wrapper },
		);
		await vi.waitFor(() => {
			expect(emptyResult.current.fetchStatus).toBe("idle");
		});
		expect(fetchMock).not.toHaveBeenCalled();

		const { result: disabledResult } = await renderHook(
			() => useLastPerformance(["exercise-1"], "session-1", { enabled: false }),
			{ wrapper },
		);
		await vi.waitFor(() => {
			expect(disabledResult.current.fetchStatus).toBe("idle");
		});
		expect(fetchMock).not.toHaveBeenCalled();

		const { result } = await renderHook(
			() =>
				useLastPerformance(
					["exercise-2", "exercise-1", "exercise-2"],
					"session-1",
				),
			{ wrapper },
		);
		await vi.waitFor(() => {
			expect(result.current.isSuccess).toBe(true);
		});

		expect(result.current.data).toEqual(lastPerfPayload);
		const request = getFetchRequest(fetchMock);
		expect(request.url.pathname).toBe("/api/exercises/last-performance");
		expect(request.url.searchParams.get("exerciseIds")).toBe(
			"exercise-1,exercise-2",
		);
		expect(request.url.searchParams.get("excludeSessionId")).toBe("session-1");
		expect(
			queryClient.getQueryData(
				queryKeys.exercises.lastPerformance(
					["exercise-1", "exercise-2"],
					"session-1",
				),
			),
		).toEqual(lastPerfPayload);
	});

	it("omits excludeSessionId when requesting last performance without an active session", async () => {
		const fetchMock = mockJsonSuccess({});
		vi.stubGlobal("fetch", fetchMock);
		const { wrapper } = createTestQueryWrapper();

		const { result } = await renderHook(
			() => useLastPerformance(["exercise-1"]),
			{ wrapper },
		);

		await vi.waitFor(() => {
			expect(result.current.isSuccess).toBe(true);
		});

		const request = getFetchRequest(fetchMock);
		expect(request.url.searchParams.get("exerciseIds")).toBe("exercise-1");
		expect(request.url.searchParams.get("excludeSessionId")).toBeNull();
	});
});
