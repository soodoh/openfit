import { afterEach, assert, describe, expect, it, vi } from "vitest";
import { renderHook } from "vitest-browser-react";
import {
	useRoutineDay,
	useRoutineDaySearch,
} from "@/hooks/queries/use-routine-days";
import type { MutationSuccessResult } from "@/lib/api-types";
import type { RoutineDay } from "@/lib/contracts/routine-day";
import { queryKeys } from "@/lib/query-keys";
import {
	createJsonSuccessResponse,
	mockJsonError,
	mockJsonSuccess,
} from "@/test/fetch";
import {
	createRoutine,
	createRoutineDay,
	createRoutineDayDetail,
} from "@/test/fixtures";
import { createTestQueryWrapper } from "@/test/query-client";
import {
	useCreateRoutine,
	useDeleteRoutine,
	useUpdateRoutine,
} from "./use-routine-mutations";

function getRequest(fetchMock: { mock: { calls: Array<unknown[]> } }) {
	const [input, init] = fetchMock.mock.calls[0] ?? [];

	assert(typeof input === "string", "fetch input should be a URL string");

	return {
		url: new URL(input, "http://localhost"),
		init: init as RequestInit | undefined,
	};
}

const routineResponse = createRoutine({
	name: "Push Pull Legs",
	description: "Rotating strength split",
});
const originalFetch = globalThis.fetch;

/**
 * A "Start from a Routine" search that was made and closed again, on a client that
 * keeps it fresh as the app does. `reopen` runs it again, and the server then
 * answers with `daysNow`.
 */
async function setUpClosedDaySearch(daysNow: RoutineDay[]) {
	let days = [createRoutineDay({ routine: { name: "Push Pull Legs" } })];
	vi.stubGlobal(
		"fetch",
		vi.fn((url: string, init?: RequestInit) => {
			if (url.startsWith("/api/routine-days?")) {
				return Promise.resolve(createJsonSuccessResponse(days));
			}
			days = daysNow;
			return Promise.resolve(
				createJsonSuccessResponse(
					init?.method === "DELETE" ? { success: true } : routineResponse,
				),
			);
		}),
	);
	const { wrapper } = createTestQueryWrapper({
		defaultOptions: { queries: { staleTime: 60_000, gcTime: 60_000 } },
	});
	const reopen = () => renderHook(() => useRoutineDaySearch(""), { wrapper });

	const first = await reopen();
	await vi.waitFor(() => {
		expect(first.result.current.data).toHaveLength(1);
	});
	await first.unmount();

	return { wrapper, reopen };
}

describe("use-routine-mutations", () => {
	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
		expect(globalThis.fetch).toBe(originalFetch);
	});

	it("creates a routine and invalidates routines.all", async () => {
		const fetchMock = mockJsonSuccess(routineResponse);
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper();
		const invalidateQueriesSpy = vi.spyOn(queryClient, "invalidateQueries");
		const input = {
			name: "Push Pull Legs",
			description: "Rotating strength split",
		};

		const { result, act } = await renderHook(() => useCreateRoutine(), {
			wrapper,
		});

		await act(async () => {
			await result.current.mutateAsync(input);
		});

		await vi.waitFor(() => {
			expect(result.current.isSuccess).toBe(true);
		});

		const request = getRequest(fetchMock);
		expect(request.url.pathname).toBe("/api/routines");
		expect(request.init).toEqual(
			expect.objectContaining({
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(input),
			}),
		);
		expect(invalidateQueriesSpy.mock.calls.map(([filters]) => filters)).toEqual(
			[
				{ queryKey: queryKeys.routines.all },
				{ queryKey: queryKeys.dashboard.all },
			],
		);
	});

	it("updates a routine and invalidates routine detail and list keys", async () => {
		const fetchMock = mockJsonSuccess(routineResponse);
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper();
		const invalidateQueriesSpy = vi.spyOn(queryClient, "invalidateQueries");
		const input = {
			id: "routine-1",
			name: "PPL + Arms",
			description: "Added direct arm work",
		};

		const { result, act } = await renderHook(() => useUpdateRoutine(), {
			wrapper,
		});

		await act(async () => {
			await result.current.mutateAsync(input);
		});

		await vi.waitFor(() => {
			expect(result.current.isSuccess).toBe(true);
		});

		const request = getRequest(fetchMock);
		expect(request.url.pathname).toBe("/api/routines/routine-1");
		expect(request.init).toEqual(
			expect.objectContaining({
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					name: "PPL + Arms",
					description: "Added direct arm work",
				}),
			}),
		);
		expect(invalidateQueriesSpy.mock.calls.map(([filters]) => filters)).toEqual(
			[
				{ queryKey: queryKeys.routines.detail("routine-1") },
				{ queryKey: queryKeys.routines.lists() },
				{ queryKey: queryKeys.dashboard.all },
				{ queryKey: queryKeys.routineDays.searches() },
			],
		);
	});

	it("deletes a routine and invalidates routines.all", async () => {
		const response = { success: true } satisfies MutationSuccessResult;
		const fetchMock = mockJsonSuccess(response);
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper();
		const invalidateQueriesSpy = vi.spyOn(queryClient, "invalidateQueries");

		const { result, act } = await renderHook(() => useDeleteRoutine(), {
			wrapper,
		});

		await act(async () => {
			await result.current.mutateAsync("routine-1");
		});

		await vi.waitFor(() => {
			expect(result.current.isSuccess).toBe(true);
		});

		const request = getRequest(fetchMock);
		expect(request.url.pathname).toBe("/api/routines/routine-1");
		expect(request.init).toEqual(
			expect.objectContaining({
				method: "DELETE",
			}),
		);
		expect(invalidateQueriesSpy.mock.calls.map(([filters]) => filters)).toEqual(
			[
				{ queryKey: queryKeys.routines.all },
				{ queryKey: queryKeys.dashboard.all },
				{ queryKey: queryKeys.routineDays.searches() },
				{ queryKey: queryKeys.routineDays.details(), refetchType: "none" },
			],
		);
	});

	it("shows the new routine name the next time routine days are searched", async () => {
		const { wrapper, reopen } = await setUpClosedDaySearch([
			createRoutineDay({ routine: { name: "PPL + Arms" } }),
		]);
		const { result, act } = await renderHook(() => useUpdateRoutine(), {
			wrapper,
		});

		await act(async () => {
			await result.current.mutateAsync({
				id: "routine-1",
				name: "PPL + Arms",
			});
		});

		const search = await reopen();
		await vi.waitFor(() => {
			expect(search.result.current.data?.[0]?.routine.name).toBe("PPL + Arms");
		});
	});

	it("drops a deleted routine's days the next time routine days are searched", async () => {
		const { wrapper, reopen } = await setUpClosedDaySearch([]);
		const { result, act } = await renderHook(() => useDeleteRoutine(), {
			wrapper,
		});

		await act(async () => {
			await result.current.mutateAsync("routine-1");
		});

		const search = await reopen();
		await vi.waitFor(() => {
			expect(search.result.current.data).toEqual([]);
		});
	});

	it("marks cached routine days stale on deletion without refetching one still on screen", async () => {
		const day = createRoutineDayDetail({ id: "day-1" });
		const fetchMock = vi.fn((url: string) =>
			Promise.resolve(
				createJsonSuccessResponse(
					url === "/api/routine-days/day-1" ? day : { success: true },
				),
			),
		);
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper();
		const { result, act } = await renderHook(
			() => ({
				editorDay: useRoutineDay("day-1"),
				deleteRoutine: useDeleteRoutine(),
			}),
			{ wrapper },
		);
		await vi.waitFor(() => {
			expect(result.current.editorDay.data).toEqual(day);
		});

		await act(async () => {
			await result.current.deleteRoutine.mutateAsync("routine-1");
		});

		expect(
			queryClient.getQueryState(queryKeys.routineDays.detail("day-1"))
				?.isInvalidated,
		).toBe(true);
		expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
			"/api/routine-days/day-1",
			"/api/routines/routine-1",
		]);
	});

	it("keeps a day stale when a refetch from before the deletion is answered after it", async () => {
		const day = createRoutineDayDetail({ id: "day-1" });
		const late = Promise.withResolvers<Response>();
		let dayRequests = 0;
		vi.stubGlobal(
			"fetch",
			vi.fn((url: string) => {
				if (url !== "/api/routine-days/day-1") {
					return Promise.resolve(createJsonSuccessResponse({ success: true }));
				}
				dayRequests += 1;
				return dayRequests === 1
					? Promise.resolve(createJsonSuccessResponse(day))
					: late.promise;
			}),
		);
		const { queryClient, wrapper } = createTestQueryWrapper();
		const { result, act } = await renderHook(
			() => ({
				editorDay: useRoutineDay("day-1"),
				deleteRoutine: useDeleteRoutine(),
			}),
			{ wrapper },
		);
		await vi.waitFor(() => {
			expect(result.current.editorDay.data).toEqual(day);
		});
		await act(() => {
			void result.current.editorDay.refetch();
		});

		await act(async () => {
			await result.current.deleteRoutine.mutateAsync("routine-1");
		});
		await act(async () => {
			late.resolve(createJsonSuccessResponse(day));
		});

		const dayKey = queryKeys.routineDays.detail("day-1");
		await vi.waitFor(() => {
			expect(queryClient.getQueryState(dayKey)?.fetchStatus).toBe("idle");
		});
		expect(queryClient.getQueryState(dayKey)?.isInvalidated).toBe(true);
	});

	it("propagates routine update errors without invalidating caches", async () => {
		const fetchMock = mockJsonError("Routine name already exists", {
			status: 409,
		});
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper();
		const invalidateQueriesSpy = vi.spyOn(queryClient, "invalidateQueries");
		const input = {
			id: "routine-1",
			name: "Push Pull Legs",
			description: "Rotating strength split",
		};

		const { result, act } = await renderHook(() => useUpdateRoutine(), {
			wrapper,
		});

		await act(async () => {
			await expect(result.current.mutateAsync(input)).rejects.toThrow(
				"Routine name already exists",
			);
		});

		await vi.waitFor(() => {
			expect(result.current.isError).toBe(true);
		});

		const request = getRequest(fetchMock);
		expect(request.url.pathname).toBe("/api/routines/routine-1");
		expect(request.init).toEqual(
			expect.objectContaining({
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					name: "Push Pull Legs",
					description: "Rotating strength split",
				}),
			}),
		);
		expect(result.current.error).toBeInstanceOf(Error);
		expect(result.current.error?.message).toBe("Routine name already exists");
		expect(invalidateQueriesSpy).not.toHaveBeenCalled();
	});
});
