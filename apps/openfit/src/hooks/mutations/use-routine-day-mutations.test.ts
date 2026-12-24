import { act } from "react";
import { afterEach, assert, describe, expect, it, vi } from "vitest";
import { renderHook } from "vitest-browser-react";
import type { MutationSuccessResult } from "@/lib/api-types";
import { queryKeys } from "@/lib/query-keys";
import { mockJsonSuccess } from "@/test/fetch";
import { createRoutineDay, createRoutineDayDetail } from "@/test/fixtures";
import { createTestQueryWrapper } from "@/test/query-client";
import {
	useCreateRoutineDay,
	useDeleteRoutineDay,
	useUpdateRoutineDay,
} from "./use-routine-day-mutations";

function getRequest(fetchMock: { mock: { calls: Array<unknown[]> } }) {
	const [input, init] = fetchMock.mock.calls[0] ?? [];

	assert(typeof input === "string", "fetch input should be a URL string");

	return {
		url: new URL(input, "http://localhost"),
		init: init as RequestInit | undefined,
	};
}

const RETAINED_CACHE_CONFIG = {
	defaultOptions: { queries: { gcTime: Number.POSITIVE_INFINITY } },
};

const routineDayResponse = createRoutineDay({ weekdays: [1, 3, 5] });
const originalFetch = globalThis.fetch;

describe("use-routine-day-mutations", () => {
	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
		expect(globalThis.fetch).toBe(originalFetch);
	});

	it("creates a routine day and refreshes its routine", async () => {
		const fetchMock = mockJsonSuccess(routineDayResponse);
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper(
			RETAINED_CACHE_CONFIG,
		);
		const routineKey = queryKeys.routines.detail("routine-1");
		queryClient.setQueryData(routineKey, {});
		const input = {
			routineId: "routine-1",
			description: "Push Day",
			weekdays: [1, 3, 5],
		};
		const { result } = await renderHook(() => useCreateRoutineDay(), {
			wrapper,
		});

		await act(async () => {
			await expect(result.current.mutateAsync(input)).resolves.toEqual(
				routineDayResponse,
			);
		});

		const request = getRequest(fetchMock);
		expect(request.url.pathname).toBe("/api/routine-days");
		expect(request.init).toEqual(
			expect.objectContaining({
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(input),
			}),
		);
		expect(queryClient.getQueryState(routineKey)?.isInvalidated).toBe(true);
	});

	it("updates a routine day and merges the response into the cached day", async () => {
		const fetchMock = mockJsonSuccess(routineDayResponse);
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper(
			RETAINED_CACHE_CONFIG,
		);
		const dayKey = queryKeys.routineDays.detail("routine-day-1");
		queryClient.setQueryData(dayKey, createRoutineDayDetail());
		const { result } = await renderHook(() => useUpdateRoutineDay(), {
			wrapper,
		});

		await act(async () => {
			await result.current.mutateAsync({
				id: "routine-day-1",
				weekdays: [1, 3, 5],
			});
		});

		const request = getRequest(fetchMock);
		expect(request.url.pathname).toBe("/api/routine-days/routine-day-1");
		expect(request.init).toEqual(
			expect.objectContaining({
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ weekdays: [1, 3, 5] }),
			}),
		);
		expect(queryClient.getQueryData(dayKey)).toEqual(
			createRoutineDayDetail({ weekdays: [1, 3, 5] }),
		);
	});

	it("deletes a routine day and empties its cached entry", async () => {
		const response = { success: true } satisfies MutationSuccessResult;
		const fetchMock = mockJsonSuccess(response);
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper(
			RETAINED_CACHE_CONFIG,
		);
		const dayKey = queryKeys.routineDays.detail("routine-day-1");
		queryClient.setQueryData(dayKey, createRoutineDayDetail());
		const { result } = await renderHook(() => useDeleteRoutineDay(), {
			wrapper,
		});

		await act(async () => {
			await expect(
				result.current.mutateAsync("routine-day-1"),
			).resolves.toEqual(response);
		});

		const request = getRequest(fetchMock);
		expect(request.url.pathname).toBe("/api/routine-days/routine-day-1");
		expect(request.init).toEqual(expect.objectContaining({ method: "DELETE" }));
		expect(queryClient.getQueryData(dayKey)).toBeNull();
	});
});
