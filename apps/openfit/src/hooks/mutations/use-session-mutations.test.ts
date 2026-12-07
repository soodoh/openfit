import { act } from "react";
import { afterEach, assert, describe, expect, it, vi } from "vitest";
import { renderHook } from "vitest-browser-react";
import {
	useSessions,
	useSessionsByDateRange,
} from "@/hooks/queries/use-sessions";
import type {
	MutationSuccessResult,
	SaveSessionAsRoutineResult,
	SessionResult,
	SyncSessionTemplateResult,
} from "@/lib/api-types";
import { queryKeys } from "@/lib/query-keys";
import { mockJsonSuccess } from "@/test/fetch";
import { createTestQueryWrapper } from "@/test/query-client";
import {
	useCreateSession,
	useDeleteSession,
	useSaveSessionAsRoutine,
	useSyncSessionToTemplate,
	useUpdateSession,
} from "./use-session-mutations";

function getRequest(fetchMock: { mock: { calls: Array<unknown[]> } }) {
	const [input, init] = fetchMock.mock.calls[0] ?? [];

	assert(typeof input === "string", "fetch input should be a URL string");

	return {
		url: new URL(input, "http://localhost"),
		init: init as RequestInit | undefined,
	};
}

const sessionResponse = {
	id: "session-1",
	userId: "user-1",
	name: "Upper Body",
	notes: "Heavy bench work",
	impression: 4,
	startTime: "2026-02-01T10:00:00.000Z",
	endTime: null,
	templateId: null,
	createdAt: "2026-02-01T10:00:00.000Z",
	updatedAt: "2026-02-01T10:00:00.000Z",
	setGroups: [],
} satisfies SessionResult;
const originalFetch = globalThis.fetch;

describe("use-session-mutations", () => {
	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
		expect(globalThis.fetch).toBe(originalFetch);
	});

	it("creates a session with the expected payload and invalidates sessions and dashboard", async () => {
		const fetchMock = mockJsonSuccess(sessionResponse);
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper();
		const invalidateQueriesSpy = vi.spyOn(queryClient, "invalidateQueries");
		const input = {
			name: "Upper Body",
			notes: "Heavy bench work",
			startTime: 1706781600000,
			impression: 4,
			templateId: "template-1",
		};

		const { result } = await renderHook(() => useCreateSession(), { wrapper });

		await act(async () => {
			await result.current.mutateAsync(input);
		});

		await vi.waitFor(() => {
			expect(result.current.isSuccess).toBe(true);
		});

		const request = getRequest(fetchMock);
		expect(request.url.pathname).toBe("/api/sessions");
		expect(request.init).toEqual(
			expect.objectContaining({
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(input),
			}),
		);
		expect(invalidateQueriesSpy.mock.calls.map(([filters]) => filters)).toEqual(
			[
				{ queryKey: queryKeys.sessions.all },
				{ queryKey: queryKeys.dashboard.all },
			],
		);
	});

	it("updates a session and invalidates detail, current, list, calendar, and dashboard keys", async () => {
		const fetchMock = mockJsonSuccess(sessionResponse);
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper();
		const invalidateQueriesSpy = vi.spyOn(queryClient, "invalidateQueries");
		const input = {
			id: "session-1",
			name: "Updated Session",
			notes: "More volume",
			impression: 5,
			endTime: 1706785200000,
		};

		const { result } = await renderHook(() => useUpdateSession(), { wrapper });

		await act(async () => {
			await result.current.mutateAsync(input);
		});

		await vi.waitFor(() => {
			expect(result.current.isSuccess).toBe(true);
		});

		const request = getRequest(fetchMock);
		expect(request.url.pathname).toBe("/api/sessions/session-1");
		expect(request.init).toEqual(
			expect.objectContaining({
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					name: "Updated Session",
					notes: "More volume",
					impression: 5,
					endTime: 1706785200000,
				}),
			}),
		);
		expect(invalidateQueriesSpy.mock.calls.map(([filters]) => filters)).toEqual(
			[
				{ queryKey: queryKeys.sessions.detail("session-1") },
				{ queryKey: queryKeys.sessions.current() },
				{ queryKey: queryKeys.sessions.lists() },
				{ queryKey: queryKeys.sessions.dateRanges() },
				{ queryKey: queryKeys.dashboard.all },
				{ queryKey: queryKeys.exercises.historyAll() },
				{ queryKey: queryKeys.exercises.lastPerformanceAll() },
			],
		);
	});

	it.each([
		["an edit", (id: string) => ({ id, name: "Moved workout" })],
		["a deletion", (id: string) => id],
	] as const)(
		"refreshes the visible calendar and list before %s resolves",
		async (_label, input) => {
			let saved = false;
			vi.stubGlobal(
				"fetch",
				vi.fn(async (_url: string, init?: RequestInit) => {
					if (init?.method) {
						saved = true;
						return Response.json(sessionResponse);
					}
					// Let the mutation settle first unless it waits for this refresh.
					await new Promise((resolve) => setTimeout(resolve, 20));
					return Response.json(saved ? [sessionResponse] : []);
				}),
			);
			const { wrapper } = createTestQueryWrapper();
			const { result } = await renderHook(
				() => ({
					calendar: useSessionsByDateRange(1, 2),
					list: useSessions(),
					update: useUpdateSession(),
					remove: useDeleteSession(),
				}),
				{ wrapper },
			);
			await vi.waitFor(() => {
				expect(result.current.calendar.data).toEqual([]);
				expect(result.current.list.data).toEqual([]);
			});

			await act(async () => {
				const value = input("session-1");
				await (typeof value === "string"
					? result.current.remove.mutateAsync(value)
					: result.current.update.mutateAsync(value));
			});

			expect(result.current.calendar.data).toHaveLength(1);
			expect(result.current.list.data).toHaveLength(1);
		},
	);

	it("deletes a session and invalidates sessions and dashboard", async () => {
		const response = { success: true } satisfies MutationSuccessResult;
		const fetchMock = mockJsonSuccess(response);
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper();
		const invalidateQueriesSpy = vi.spyOn(queryClient, "invalidateQueries");

		const { result } = await renderHook(() => useDeleteSession(), { wrapper });

		await act(async () => {
			await result.current.mutateAsync("session-1");
		});

		await vi.waitFor(() => {
			expect(result.current.isSuccess).toBe(true);
		});

		const request = getRequest(fetchMock);
		expect(request.url.pathname).toBe("/api/sessions/session-1");
		expect(request.init).toEqual(
			expect.objectContaining({
				method: "DELETE",
			}),
		);
		expect(invalidateQueriesSpy.mock.calls.map(([filters]) => filters)).toEqual(
			[
				{ queryKey: queryKeys.sessions.all },
				{ queryKey: queryKeys.dashboard.all },
				{ queryKey: queryKeys.exercises.historyAll() },
				{ queryKey: queryKeys.exercises.lastPerformanceAll() },
			],
		);
	});

	it("syncs a session to its template and invalidates routines, routineDays, and dashboard", async () => {
		const response = {
			success: true,
			routineDayId: "day-1",
		} satisfies SyncSessionTemplateResult;
		const fetchMock = mockJsonSuccess(response);
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper();
		const invalidateQueriesSpy = vi.spyOn(queryClient, "invalidateQueries");

		const { result } = await renderHook(() => useSyncSessionToTemplate(), {
			wrapper,
		});

		await act(async () => {
			await result.current.mutateAsync("session-1");
		});

		await vi.waitFor(() => {
			expect(result.current.isSuccess).toBe(true);
		});

		const request = getRequest(fetchMock);
		expect(request.url.pathname).toBe("/api/sessions/session-1/sync-template");
		expect(request.init).toEqual(
			expect.objectContaining({
				method: "POST",
			}),
		);
		expect(invalidateQueriesSpy.mock.calls.map(([filters]) => filters)).toEqual(
			[
				{ queryKey: queryKeys.routines.all },
				{ queryKey: queryKeys.routineDays.all },
				{ queryKey: queryKeys.dashboard.all },
			],
		);
	});

	it("saves a session as a routine and invalidates routines, routineDays, and dashboard", async () => {
		const response = {
			success: true,
			routineId: "routine-1",
			routineDayId: "day-1",
		} satisfies SaveSessionAsRoutineResult;
		const fetchMock = mockJsonSuccess(response);
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper();
		const invalidateQueriesSpy = vi.spyOn(queryClient, "invalidateQueries");

		const { result } = await renderHook(() => useSaveSessionAsRoutine(), {
			wrapper,
		});

		await act(async () => {
			await result.current.mutateAsync({
				sessionId: "session-1",
				routineName: "Upper Strength",
				dayDescription: "Push Day",
			});
		});

		await vi.waitFor(() => {
			expect(result.current.isSuccess).toBe(true);
		});

		const request = getRequest(fetchMock);
		expect(request.url.pathname).toBe(
			"/api/sessions/session-1/save-as-routine",
		);
		expect(request.init).toEqual(
			expect.objectContaining({
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					routineName: "Upper Strength",
					dayDescription: "Push Day",
				}),
			}),
		);
		expect(invalidateQueriesSpy.mock.calls.map(([filters]) => filters)).toEqual(
			[
				{ queryKey: queryKeys.routines.all },
				{ queryKey: queryKeys.routineDays.all },
				{ queryKey: queryKeys.dashboard.all },
			],
		);
	});
});
