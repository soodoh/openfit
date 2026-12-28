import { afterEach, assert, describe, expect, it, vi } from "vitest";
import { renderHook } from "vitest-browser-react";
import {
	useSessions,
	useSessionsByDateRange,
} from "@/hooks/queries/use-sessions";
import type { MutationSuccessResult } from "@/lib/api-types";
import { queryKeys } from "@/lib/query-keys";
import { mockJsonSuccess } from "@/test/fetch";
import {
	createWorkoutSession,
	createWorkoutSessionSummary,
} from "@/test/fixtures";
import { createTestQueryWrapper } from "@/test/query-client";
import {
	useCreateSession,
	useDeleteSession,
	useFinishSession,
	useUpdateSession,
} from "./use-session-mutations";

const RETAINED_CACHE_CONFIG = {
	defaultOptions: { queries: { gcTime: Number.POSITIVE_INFINITY } },
};

function getRequest(fetchMock: { mock: { calls: Array<unknown[]> } }) {
	const [input, init] = fetchMock.mock.calls[0] ?? [];

	assert(typeof input === "string", "fetch input should be a URL string");

	return {
		url: new URL(input, "http://localhost"),
		init: init as RequestInit | undefined,
	};
}

const sessionResponse = createWorkoutSession({
	name: "Upper Body",
	notes: "Heavy bench work",
	impression: 4,
	startTime: new Date("2026-02-01T10:00:00.000Z"),
});
const finishedResponse = {
	...sessionResponse,
	endTime: "2026-02-01T11:00:00.000Z",
};
const originalFetch = globalThis.fetch;

describe("use-session-mutations", () => {
	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
		expect(globalThis.fetch).toBe(originalFetch);
	});

	it("creates a session and makes it the current one", async () => {
		const fetchMock = mockJsonSuccess(sessionResponse);
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper(
			RETAINED_CACHE_CONFIG,
		);
		const input = {
			name: "Upper Body",
			notes: "Heavy bench work",
			startTime: 1706781600000,
			impression: 4,
			templateId: "template-1",
		};
		const { result } = await renderHook(() => useCreateSession(), { wrapper });

		await expect(result.current.mutateAsync(input)).resolves.toEqual(
			sessionResponse,
		);

		const request = getRequest(fetchMock);
		expect(request.url.pathname).toBe("/api/sessions");
		expect(request.init).toEqual(
			expect.objectContaining({
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(input),
			}),
		);
		expect(queryClient.getQueryData(queryKeys.sessions.current())).toEqual(
			sessionResponse,
		);
	});

	it("updates a session and puts the returned one in the cache", async () => {
		const fetchMock = mockJsonSuccess(finishedResponse);
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper(
			RETAINED_CACHE_CONFIG,
		);
		const input = {
			name: "Updated Session",
			notes: "More volume",
			impression: 5,
			endTime: 1706785200000,
		};
		const { result } = await renderHook(() => useUpdateSession(), { wrapper });

		await expect(
			result.current.mutateAsync({ id: "session-1", ...input }),
		).resolves.toEqual(finishedResponse);

		const request = getRequest(fetchMock);
		expect(request.url.pathname).toBe("/api/sessions/session-1");
		expect(request.init).toEqual(
			expect.objectContaining({
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(input),
			}),
		);
		expect(
			queryClient.getQueryData(queryKeys.sessions.detail("session-1")),
		).toEqual(finishedResponse);
	});

	it("finishes a session with one request, and refreshes routines and the profile", async () => {
		const fetchMock = mockJsonSuccess(finishedResponse);
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper(
			RETAINED_CACHE_CONFIG,
		);
		const routines = queryKeys.routines.lists();
		queryClient.setQueryData(routines, []);
		// The finish can fill the profile's body weight.
		const profile = queryKeys.userProfile.current();
		queryClient.setQueryData(profile, null);
		const input = {
			endTime: 1769943600000,
			notes: "Heavy bench work",
			impression: 4,
			routine: { action: "create", name: "Upper Strength" },
		} as const;
		const { result } = await renderHook(() => useFinishSession(), { wrapper });

		await expect(
			result.current.mutateAsync({ id: "session-1", ...input }),
		).resolves.toEqual(finishedResponse);

		expect(fetchMock).toHaveBeenCalledOnce();
		const request = getRequest(fetchMock);
		expect(request.url.pathname).toBe("/api/sessions/session-1/finish");
		expect(request.init).toEqual(
			expect.objectContaining({
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(input),
			}),
		);
		expect(
			queryClient.getQueryData(queryKeys.sessions.detail("session-1")),
		).toEqual(finishedResponse);
		expect(queryClient.getQueryState(routines)?.isInvalidated).toBe(true);
		expect(queryClient.getQueryState(profile)?.isInvalidated).toBe(true);
	});

	it("deletes a session and drops it from the cache", async () => {
		const response = { success: true } satisfies MutationSuccessResult;
		const fetchMock = mockJsonSuccess(response);
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper(
			RETAINED_CACHE_CONFIG,
		);
		queryClient.setQueryData(queryKeys.sessions.lists(), [sessionResponse]);
		const { result } = await renderHook(() => useDeleteSession(), { wrapper });

		await expect(result.current.mutateAsync("session-1")).resolves.toEqual(
			response,
		);

		expect(fetchMock).toHaveBeenCalledOnce();
		const request = getRequest(fetchMock);
		expect(request.url.pathname).toBe("/api/sessions/session-1");
		expect(request.init).toEqual(expect.objectContaining({ method: "DELETE" }));
		expect(queryClient.getQueryData(queryKeys.sessions.lists())).toEqual([]);
	});

	it("removes a session when the DELETE response is lost and GET returns 404", async () => {
		const fetchMock = vi
			.fn<typeof fetch>()
			.mockRejectedValueOnce(new TypeError("Failed to fetch"))
			.mockResolvedValueOnce(
				Response.json({ error: "Session not found" }, { status: 404 }),
			);
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper(
			RETAINED_CACHE_CONFIG,
		);
		queryClient.setQueryData(queryKeys.sessions.lists(), [sessionResponse]);
		const { result } = await renderHook(() => useDeleteSession(), { wrapper });

		await expect(result.current.mutateAsync("session-1")).resolves.toEqual({
			success: true,
		});

		expect(fetchMock).toHaveBeenNthCalledWith(1, "/api/sessions/session-1", {
			method: "DELETE",
		});
		expect(fetchMock).toHaveBeenNthCalledWith(2, "/api/sessions/session-1");
		expect(queryClient.getQueryData(queryKeys.sessions.lists())).toEqual([]);
		expect(
			queryClient.getQueryData(queryKeys.sessions.detail("session-1")),
		).toBeNull();
	});

	it.each(["edit", "finish", "remove"] as const)(
		"refreshes the visible calendar and list before %s resolves",
		async (change) => {
			let saved = false;
			vi.stubGlobal(
				"fetch",
				vi.fn(async (url: string, init?: RequestInit) => {
					if (init?.method) {
						saved = true;
						return Response.json(
							change === "remove" ? { success: true } : finishedResponse,
						);
					}
					// Let the mutation settle first unless it waits for this refresh.
					await new Promise((resolve) => setTimeout(resolve, 20));
					const found = {
						...(url.includes("startDate=")
							? createWorkoutSessionSummary()
							: sessionResponse),
						id: "session-2",
					};
					return Response.json(saved ? [found] : []);
				}),
			);
			const { wrapper } = createTestQueryWrapper();
			const { result, act } = await renderHook(
				() => ({
					calendar: useSessionsByDateRange(1, 2),
					list: useSessions(),
					update: useUpdateSession(),
					finish: useFinishSession(),
					remove: useDeleteSession(),
				}),
				{ wrapper },
			);
			await vi.waitFor(() => {
				expect(result.current.calendar.data).toEqual([]);
				expect(result.current.list.data).toEqual([]);
			});
			const save: () => Promise<unknown> = {
				edit: () =>
					result.current.update.mutateAsync({ id: "session-1", name: "Moved" }),
				finish: () =>
					result.current.finish.mutateAsync({
						id: "session-1",
						endTime: 1,
						notes: "",
					}),
				remove: () => result.current.remove.mutateAsync("session-1"),
			}[change];

			await act(save);

			expect(result.current.calendar.data).toHaveLength(1);
			expect(result.current.list.data).toHaveLength(1);
		},
	);
});
