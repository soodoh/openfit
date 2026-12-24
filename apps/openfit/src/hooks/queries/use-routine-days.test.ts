import { afterEach, assert, describe, expect, it, vi } from "vitest";
import { renderHook } from "vitest-browser-react";
import { queryKeys } from "@/lib/query-keys";
import { mockJsonError, mockJsonSuccess } from "@/test/fetch";
import { createRoutineDay, createRoutineDayDetail } from "@/test/fixtures";
import { createTestQueryWrapper } from "@/test/query-client";
import { useRoutineDay, useRoutineDaySearch } from "./use-routine-days";

const originalFetch = globalThis.fetch;

type FetchMock = {
	mock: {
		calls: unknown[][];
	};
};

function getFetchRequest(fetchMock: FetchMock, callIndex = 0) {
	const [input] = fetchMock.mock.calls[callIndex] ?? [];

	assert(typeof input === "string", "fetch input should be a URL string");

	return new URL(input, "http://localhost");
}

function routineDaySearchKey(term: string, limit: number) {
	return [...queryKeys.routineDays.search(term), { limit }] as const;
}

describe("use-routine-days queries", () => {
	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
		expect(globalThis.fetch).toBe(originalFetch);
	});

	it("does not fetch a routine day when the id is undefined", async () => {
		const fetchMock = mockJsonSuccess(createRoutineDayDetail());
		vi.stubGlobal("fetch", fetchMock);
		const { wrapper } = createTestQueryWrapper();

		const { result } = await renderHook(() => useRoutineDay(undefined), {
			wrapper,
		});

		await vi.waitFor(() => {
			expect(result.current.fetchStatus).toBe("idle");
		});

		expect(result.current.data).toBeUndefined();
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it("returns a routine day detail as the server sent it", async () => {
		const detail = createRoutineDayDetail({
			id: "day-1",
			weekdays: [1, 3],
			setGroups: [{ sets: [{}, { exercise: null }] }],
		});
		const fetchMock = mockJsonSuccess(detail);
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper();

		const { result } = await renderHook(() => useRoutineDay("day-1"), {
			wrapper,
		});

		await vi.waitFor(() => {
			expect(result.current.isSuccess).toBe(true);
		});

		// Timestamps stay as the ISO strings of the response.
		expect(result.current.data).toStrictEqual(detail);
		expect(getFetchRequest(fetchMock).pathname).toBe("/api/routine-days/day-1");
		expect(
			queryClient.getQueryData(queryKeys.routineDays.detail("day-1")),
		).toBe(result.current.data);
	});

	it("surfaces a coherent not-found error for missing routine day details", async () => {
		const fetchMock = vi.fn(() =>
			Promise.resolve(Response.json({ error: "Not found" }, { status: 404 })),
		);
		vi.stubGlobal("fetch", fetchMock);
		const { wrapper } = createTestQueryWrapper();

		const { result } = await renderHook(() => useRoutineDay("missing-day"), {
			wrapper,
		});

		await vi.waitFor(() => {
			expect(result.current.isError).toBe(true);
		});

		expect((result.current.error as Error).message).toBe(
			"Routine day not found",
		);
		expect(getFetchRequest(fetchMock).pathname).toBe(
			"/api/routine-days/missing-day",
		);
	});

	it("surfaces routine day detail fetch errors for non-404 failures", async () => {
		const fetchMock = mockJsonError("Routine day request failed", {
			status: 500,
		});
		vi.stubGlobal("fetch", fetchMock);
		const { wrapper } = createTestQueryWrapper();

		const { result } = await renderHook(() => useRoutineDay("day-1"), {
			wrapper,
		});

		await vi.waitFor(() => {
			expect(result.current.isError).toBe(true);
		});

		expect(result.current.error).toBeInstanceOf(Error);
		expect((result.current.error as Error).message).toBe(
			"Routine day request failed",
		);
		expect(getFetchRequest(fetchMock).pathname).toBe("/api/routine-days/day-1");
	});

	it("searches routine days with semantic query params", async () => {
		const searchResults = [
			createRoutineDay({ id: "day-1", weekdays: [1, 3] }),
			createRoutineDay({ id: "day-2", description: "Leg day" }),
		];
		const fetchMock = mockJsonSuccess(searchResults);
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper();

		const { result } = await renderHook(() => useRoutineDaySearch("push", 5), {
			wrapper,
		});

		await vi.waitFor(() => {
			expect(result.current.isSuccess).toBe(true);
		});

		const requestUrl = getFetchRequest(fetchMock);
		expect(requestUrl.pathname).toBe("/api/routine-days");
		expect(requestUrl.searchParams.get("search")).toBe("push");
		expect(requestUrl.searchParams.get("limit")).toBe("5");
		expect(result.current.data).toStrictEqual(searchResults);
		expect(queryClient.getQueryData(routineDaySearchKey("push", 5))).toEqual(
			result.current.data,
		);
	});

	it("surfaces search errors for routine day queries", async () => {
		const fetchMock = mockJsonError("Routine day search failed", {
			status: 500,
		});
		vi.stubGlobal("fetch", fetchMock);
		const { wrapper } = createTestQueryWrapper();

		const { result } = await renderHook(() => useRoutineDaySearch("push"), {
			wrapper,
		});

		await vi.waitFor(() => {
			expect(result.current.isError).toBe(true);
		});

		expect((result.current.error as Error).message).toBe(
			"Routine day search failed",
		);
		expect(getFetchRequest(fetchMock).pathname).toBe("/api/routine-days");
	});

	it("uses distinct cache keys for the same term when limits differ", async () => {
		const limitedResults = [
			createRoutineDay({ id: "day-1", description: "Limited push day" }),
		];
		const expandedResults = [
			...limitedResults,
			createRoutineDay({ id: "day-2", description: "Expanded push day" }),
		];
		const fetchMock = vi
			.fn()
			.mockResolvedValueOnce(Response.json(limitedResults))
			.mockResolvedValueOnce(Response.json(expandedResults));
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper();

		const { result: limited } = await renderHook(
			() => useRoutineDaySearch("push", 1),
			{
				wrapper,
			},
		);

		await vi.waitFor(() => {
			expect(limited.current.isSuccess).toBe(true);
		});

		const { result: expanded } = await renderHook(
			() => useRoutineDaySearch("push", 2),
			{ wrapper },
		);

		await vi.waitFor(() => {
			expect(expanded.current.isSuccess).toBe(true);
		});

		expect(fetchMock).toHaveBeenCalledTimes(2);
		expect(getFetchRequest(fetchMock, 0).searchParams.get("limit")).toBe("1");
		expect(getFetchRequest(fetchMock, 1).searchParams.get("limit")).toBe("2");
		expect(queryClient.getQueryData(routineDaySearchKey("push", 1))).toEqual(
			limited.current.data,
		);
		expect(queryClient.getQueryData(routineDaySearchKey("push", 2))).toEqual(
			expanded.current.data,
		);
		expect(
			queryClient.getQueryData(routineDaySearchKey("push", 1)),
		).not.toEqual(queryClient.getQueryData(routineDaySearchKey("push", 2)));
	});

	it("omits the search param when searching routine days with an empty term", async () => {
		const fetchMock = mockJsonSuccess([]);
		vi.stubGlobal("fetch", fetchMock);
		const { wrapper } = createTestQueryWrapper();

		const { result } = await renderHook(() => useRoutineDaySearch(""), {
			wrapper,
		});

		await vi.waitFor(() => {
			expect(result.current.isSuccess).toBe(true);
		});

		const requestUrl = getFetchRequest(fetchMock);
		expect(requestUrl.pathname).toBe("/api/routine-days");
		expect(requestUrl.searchParams.get("search")).toBeNull();
		expect(requestUrl.searchParams.get("limit")).toBe("10");
	});
});
