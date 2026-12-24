import { act } from "react";
import { afterEach, assert, describe, expect, it, vi } from "vitest";
import { renderHook } from "vitest-browser-react";
import type { CursorPage } from "@/lib/api-types";
import type { Routine } from "@/lib/contracts/routine";
import { queryKeys } from "@/lib/query-keys";
import { mockJsonError, mockJsonSuccess } from "@/test/fetch";
import { createRoutine } from "@/test/fixtures";
import { createTestQueryWrapper } from "@/test/query-client";
import { useRoutine, useRoutineSearch, useRoutines } from "./use-routines";

const originalFetch = globalThis.fetch;

type FetchMock = {
	mock: {
		calls: unknown[][];
	};
};

function getFetchRequest(fetchMock: FetchMock, callIndex = 0) {
	const [input, init] = fetchMock.mock.calls[callIndex] ?? [];

	assert(typeof input === "string", "fetch input should be a URL string");

	return {
		url: new URL(input, "http://localhost"),
		init,
	};
}

describe("use-routines queries", () => {
	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
		expect(globalThis.fetch).toBe(originalFetch);
	});

	it("does not fetch a single routine when the id is undefined", async () => {
		const fetchMock = mockJsonSuccess(createRoutine());
		vi.stubGlobal("fetch", fetchMock);
		const { wrapper } = createTestQueryWrapper();

		const { result } = await renderHook(() => useRoutine(undefined), {
			wrapper,
		});

		await vi.waitFor(() => {
			expect(result.current.fetchStatus).toBe("idle");
		});

		expect(result.current.data).toBeUndefined();
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it("returns a single routine as the server sends it", async () => {
		const routine = createRoutine({
			id: "routine-1",
			routineDays: [{ weekdays: [1, 3] }, { weekdays: [2, 4] }],
		});
		const fetchMock = mockJsonSuccess(routine);
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper();

		const { result } = await renderHook(() => useRoutine("routine-1"), {
			wrapper,
		});

		await vi.waitFor(() => {
			expect(result.current.isSuccess).toBe(true);
		});

		expect(result.current.data).toEqual(routine);
		expect(getFetchRequest(fetchMock).url.pathname).toBe(
			"/api/routines/routine-1",
		);
		expect(
			queryClient.getQueryData(queryKeys.routines.detail("routine-1")),
		).toBe(result.current.data);
	});

	it("surfaces a coherent not-found error for missing routines", async () => {
		const fetchMock = vi.fn(() =>
			Promise.resolve(Response.json({ error: "Not found" }, { status: 404 })),
		);
		vi.stubGlobal("fetch", fetchMock);
		const { wrapper } = createTestQueryWrapper();

		const { result } = await renderHook(() => useRoutine("missing-routine"), {
			wrapper,
		});

		await vi.waitFor(() => {
			expect(result.current.isError).toBe(true);
		});

		expect((result.current.error as Error).message).toBe("Routine not found");
		expect(getFetchRequest(fetchMock).url.pathname).toBe(
			"/api/routines/missing-routine",
		);
	});

	it("surfaces single routine errors for non-404 responses", async () => {
		const fetchMock = mockJsonError("Routine request failed", { status: 500 });
		vi.stubGlobal("fetch", fetchMock);
		const { wrapper } = createTestQueryWrapper();

		const { result } = await renderHook(() => useRoutine("routine-1"), {
			wrapper,
		});

		await vi.waitFor(() => {
			expect(result.current.isError).toBe(true);
		});

		expect(result.current.error).toBeInstanceOf(Error);
		expect((result.current.error as Error).message).toBe(
			"Routine request failed",
		);
		expect(getFetchRequest(fetchMock).url.pathname).toBe(
			"/api/routines/routine-1",
		);
	});

	it("fetches paginated routines with semantic params and cursor progression", async () => {
		const filters = { search: "push" };
		const pageOne = {
			page: [createRoutine({ id: "routine-1" })],
			isDone: false,
			continueCursor: "cursor-2",
		} satisfies CursorPage<Routine>;
		const pageTwo = {
			page: [createRoutine({ id: "routine-2" })],
			isDone: true,
			continueCursor: null,
		} satisfies CursorPage<Routine>;
		const fetchMock = vi
			.fn()
			.mockResolvedValueOnce(Response.json(pageOne))
			.mockResolvedValueOnce(Response.json(pageTwo));
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper();

		const { result } = await renderHook(() => useRoutines(filters), {
			wrapper,
		});

		await vi.waitFor(() => {
			expect(result.current.isSuccess).toBe(true);
		});

		const firstRequest = getFetchRequest(fetchMock, 0);
		expect(firstRequest.url.pathname).toBe("/api/routines");
		expect(firstRequest.url.searchParams.get("search")).toBe("push");
		expect(firstRequest.url.searchParams.get("limit")).toBe("20");
		expect(firstRequest.url.searchParams.get("cursor")).toBeNull();
		expect(firstRequest.init).toEqual(
			expect.objectContaining({ signal: expect.any(AbortSignal) }),
		);
		expect(result.current.data?.pages).toEqual([pageOne]);

		await act(async () => {
			await result.current.fetchNextPage();
		});

		await vi.waitFor(() => {
			expect(result.current.data?.pages).toEqual([pageOne, pageTwo]);
		});

		const secondRequest = getFetchRequest(fetchMock, 1);
		expect(secondRequest.url.pathname).toBe("/api/routines");
		expect(secondRequest.url.searchParams.get("cursor")).toBe("cursor-2");
		expect(
			queryClient.getQueryData(queryKeys.routines.list(filters)),
		).toBeDefined();
	});

	it("returns no next routines page when the continue cursor is absent", async () => {
		const page = {
			page: [createRoutine({ id: "routine-1" })],
			isDone: false,
			continueCursor: null,
		} satisfies CursorPage<Routine>;
		const fetchMock = mockJsonSuccess(page);
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper();

		const { result } = await renderHook(() => useRoutines(), { wrapper });

		await vi.waitFor(() => {
			expect(result.current.isSuccess).toBe(true);
		});

		const request = getFetchRequest(fetchMock, 0);
		expect(request.url.pathname).toBe("/api/routines");
		expect(request.url.searchParams.get("search")).toBeNull();
		expect(request.url.searchParams.get("cursor")).toBeNull();
		expect(request.url.searchParams.get("limit")).toBe("20");
		expect(result.current.hasNextPage).toBe(false);
		expect(queryClient.getQueryData(queryKeys.routines.list({}))).toBeDefined();
	});

	it("surfaces errors when the routine list request fails", async () => {
		const fetchMock = mockJsonError("Routine list failed", { status: 500 });
		vi.stubGlobal("fetch", fetchMock);
		const { wrapper } = createTestQueryWrapper();

		const { result } = await renderHook(() => useRoutines(), { wrapper });

		await vi.waitFor(() => {
			expect(result.current.isError).toBe(true);
		});

		const request = getFetchRequest(fetchMock);
		expect(request.url.pathname).toBe("/api/routines");
		expect(request.url.searchParams.get("search")).toBeNull();
		expect(request.url.searchParams.get("limit")).toBe("20");
		expect((result.current.error as Error).message).toBe("Routine list failed");
	});

	it("uses the routine search hook as a routines list query with search filters", async () => {
		const filters = { search: "core" };
		const page = {
			page: [createRoutine({ id: "routine-3" })],
			isDone: true,
			continueCursor: null,
		} satisfies CursorPage<Routine>;
		const fetchMock = mockJsonSuccess(page);
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper();

		const { result } = await renderHook(() => useRoutineSearch("core"), {
			wrapper,
		});

		await vi.waitFor(() => {
			expect(result.current.isSuccess).toBe(true);
		});

		const request = getFetchRequest(fetchMock);
		expect(request.url.pathname).toBe("/api/routines");
		expect(request.url.searchParams.get("search")).toBe("core");
		expect(request.url.searchParams.get("limit")).toBe("20");
		expect(
			queryClient.getQueryData(queryKeys.routines.list(filters)),
		).toBeDefined();
	});
});
