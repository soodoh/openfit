import { act } from "react";
import { afterEach, assert, describe, expect, it, vi } from "vitest";
import { renderHook } from "vitest-browser-react";
import { useCurrentSession } from "@/hooks/queries/use-sessions";
import type {
	MutationSuccessResult,
	WorkoutSetMutationResult,
} from "@/lib/api-types";
import { queryKeys } from "@/lib/query-keys";
import { mockJsonError, mockJsonSuccess } from "@/test/fetch";
import { createTestQueryWrapper } from "@/test/query-client";
import { useDeleteSetGroup } from "./use-set-group-mutations";
import {
	useCreateSet,
	useDeleteSet,
	useReorderSets,
	useRestoreSet,
	useSetPositionsChanging,
	useUpdateSet,
} from "./use-set-mutations";

function getRequest(fetchMock: { mock: { calls: Array<unknown[]> } }) {
	const [input, init] = fetchMock.mock.calls[0] ?? [];

	assert(typeof input === "string", "fetch input should be a URL string");

	return {
		url: new URL(input, "http://localhost"),
		init: init as RequestInit | undefined,
	};
}

const setResponse = {
	id: "set-1",
	userId: "user-1",
	setGroupId: "set-group-1",
	exerciseId: "exercise-1",
	type: "NORMAL",
	order: 0,
	reps: 10,
	repetitionUnitId: "reps",
	weight: 135,
	weightUnitId: "lb",
	restTime: 90,
	completed: false,
	createdAt: "2026-02-01T10:00:00.000Z",
	updatedAt: "2026-02-01T10:00:00.000Z",
	exercise: {
		id: "exercise-1",
		name: "Bench Press",
		equipmentId: null,
		force: null,
		level: "beginner",
		mechanic: null,
		categoryId: "category-1",
		createdAt: "2026-02-01T10:00:00.000Z",
		updatedAt: "2026-02-01T10:00:00.000Z",
	},
	repetitionUnit: {
		id: "reps",
		name: "Repetitions",
		createdAt: "2026-02-01T10:00:00.000Z",
	},
	weightUnit: {
		id: "lb",
		name: "Pounds",
		createdAt: "2026-02-01T10:00:00.000Z",
	},
} satisfies WorkoutSetMutationResult;
/** A session with one group holding `sets`, as a set update returns it. */
const workoutWith = (...sets: WorkoutSetMutationResult[]) => ({
	id: "session-1",
	setGroups: [{ id: "set-group-1", sets }],
});
const originalFetch = globalThis.fetch;

describe("use-set-mutations", () => {
	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
		expect(globalThis.fetch).toBe(originalFetch);
	});

	it("creates a set and invalidates sessions and routineDays keys", async () => {
		const workout = {
			id: "session-1",
			setGroups: [{ id: "set-group-1", sets: [setResponse] }],
		};
		const fetchMock = mockJsonSuccess(workout);
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper();
		const invalidateQueriesSpy = vi.spyOn(queryClient, "invalidateQueries");
		const input = {
			setGroupId: "set-group-1",
			exerciseId: "exercise-1",
			type: "NORMAL" as const,
			reps: 10,
			repetitionUnitId: "reps",
			weight: 135,
			weightUnitId: "lb",
			restTime: 90,
		};

		const { result } = await renderHook(() => useCreateSet(), { wrapper });

		await act(async () => {
			await expect(result.current.mutateAsync(input)).resolves.toEqual(workout);
		});

		await vi.waitFor(() => {
			expect(result.current.isSuccess).toBe(true);
		});

		const request = getRequest(fetchMock);
		expect(request.url.pathname).toBe("/api/sets");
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
				{ queryKey: queryKeys.routineDays.all },
				{ queryKey: queryKeys.dashboard.all },
				{ queryKey: queryKeys.exercises.historyAll() },
				{ queryKey: queryKeys.exercises.lastPerformanceAll() },
			],
		);
	});

	it.each([
		["one set", { setGroupId: "set-group-1", exerciseId: "exercise-1" }],
		[
			"a round",
			{ setGroupId: "set-group-1", exerciseIds: ["exercise-1", "exercise-2"] },
		],
	])(
		"sends %s once when the response is lost, even if the app retries mutations",
		async (_, input) => {
			const fetchMock = vi
				.fn()
				.mockRejectedValue(new TypeError("Failed to fetch"));
			vi.stubGlobal("fetch", fetchMock);
			const { wrapper } = createTestQueryWrapper({
				defaultOptions: { mutations: { retry: 1, retryDelay: 0 } },
			});

			const { result } = await renderHook(() => useCreateSet(), { wrapper });

			await act(async () => {
				await expect(result.current.mutateAsync(input)).rejects.toThrow(
					"Failed to fetch",
				);
			});
			expect(fetchMock).toHaveBeenCalledTimes(1);
		},
	);

	it("updates a set and invalidates sessions and routineDays keys", async () => {
		const fetchMock = mockJsonSuccess(workoutWith(setResponse));
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper();
		const invalidateQueriesSpy = vi.spyOn(queryClient, "invalidateQueries");
		const input = {
			id: "set-1",
			type: "DROPSET" as const,
			reps: 8,
			weight: 115,
			completed: true,
		};

		const { result } = await renderHook(() => useUpdateSet(), { wrapper });

		await act(async () => {
			await result.current.mutateAsync(input);
		});

		await vi.waitFor(() => {
			expect(result.current.isSuccess).toBe(true);
		});

		const request = getRequest(fetchMock);
		expect(request.url.pathname).toBe("/api/sets/set-1");
		expect(request.init).toEqual(
			expect.objectContaining({
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					type: "DROPSET",
					reps: 8,
					weight: 115,
					completed: true,
				}),
			}),
		);
		expect(invalidateQueriesSpy.mock.calls.map(([filters]) => filters)).toEqual(
			[
				{ queryKey: queryKeys.sessions.all },
				{ queryKey: queryKeys.routineDays.all },
				{ queryKey: queryKeys.dashboard.all },
				{ queryKey: queryKeys.exercises.historyAll() },
				{ queryKey: queryKeys.exercises.lastPerformanceAll() },
			],
		);
	});

	it("patches only the logged set into the current session at once", async () => {
		const logged = { ...setResponse, completed: true, weight: 0, reps: 6 };
		const neighboringSet = { ...setResponse, id: "set-2", order: 1 };
		// The returned workout can be older than an edit that already landed.
		const staleNeighbor = { ...neighboringSet, reps: 99, weight: 99 };
		vi.stubGlobal("fetch", mockJsonSuccess(workoutWith(staleNeighbor, logged)));
		const { queryClient, wrapper } = createTestQueryWrapper();
		const neighboringGroup = {
			id: "set-group-2",
			sets: [{ ...setResponse, id: "set-3", setGroupId: "set-group-2" }],
		};
		queryClient.setQueryData(queryKeys.sessions.current(), {
			id: "session-1",
			setGroups: [
				{ id: "set-group-1", sets: [setResponse, neighboringSet] },
				neighboringGroup,
			],
		});
		const { result } = await renderHook(
			() => ({
				workout: useCurrentSession({ enabled: false }).data,
				update: useUpdateSet({ retry: false }).mutateAsync,
			}),
			{ wrapper },
		);
		await act(async () => {
			await result.current.update({
				id: logged.id,
				completed: true,
				weight: 0,
				reps: 6,
			});
		});
		await vi.waitFor(() =>
			expect(result.current.workout?.setGroups).toEqual([
				{ id: "set-group-1", sets: [logged, neighboringSet] },
				neighboringGroup,
			]),
		);
	});

	it("deletes a set and invalidates sessions and routineDays keys", async () => {
		const fetchMock = mockJsonSuccess(workoutWith());
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper();
		const invalidateQueriesSpy = vi.spyOn(queryClient, "invalidateQueries");

		const { result } = await renderHook(() => useDeleteSet(), { wrapper });

		await act(async () => {
			await result.current.mutateAsync("set-1");
		});

		await vi.waitFor(() => {
			expect(result.current.isSuccess).toBe(true);
		});

		const request = getRequest(fetchMock);
		expect(request.url.pathname).toBe("/api/sets/set-1");
		expect(request.init).toEqual(
			expect.objectContaining({
				method: "DELETE",
			}),
		);
		expect(invalidateQueriesSpy.mock.calls.map(([filters]) => filters)).toEqual(
			[
				{ queryKey: queryKeys.sessions.all },
				{ queryKey: queryKeys.routineDays.all },
				{ queryKey: queryKeys.dashboard.all },
				{ queryKey: queryKeys.exercises.historyAll() },
				{ queryKey: queryKeys.exercises.lastPerformanceAll() },
			],
		);
	});

	it.each([
		{ name: "set", useRemove: useDeleteSet },
		{ name: "set group", useRemove: useDeleteSetGroup },
	])(
		"reports sets as moving after a $name delete until the workout on screen has refreshed",
		async ({ useRemove }) => {
			const refreshed = Promise.withResolvers<void>();
			vi.stubGlobal(
				"fetch",
				vi.fn((_input: unknown, init?: RequestInit) =>
					init?.method === "DELETE"
						? Promise.resolve(Response.json(workoutWith()))
						: refreshed.promise.then(() => Response.json(workoutWith())),
				),
			);
			const { queryClient, wrapper } = createTestQueryWrapper();
			queryClient.setQueryData(
				queryKeys.sessions.current(),
				workoutWith(setResponse),
			);
			const { result } = await renderHook(
				() => ({
					workout: useCurrentSession().data,
					remove: useRemove().mutateAsync,
					changing: useSetPositionsChanging(),
				}),
				{ wrapper },
			);
			expect(result.current.changing).toBe(false);

			let deletion: Promise<unknown> | undefined;
			await act(async () => {
				deletion = result.current.remove("set-1");
			});
			await vi.waitFor(() => expect(result.current.changing).toBe(true));

			await act(async () => {
				refreshed.resolve();
				await deletion;
			});
			await vi.waitFor(() => expect(result.current.changing).toBe(false));
			expect(result.current.workout?.setGroups[0]?.sets).toEqual([]);
		},
	);

	it("restores a set and refreshes the same data as deleting one", async () => {
		const workout = workoutWith(setResponse);
		const fetchMock = mockJsonSuccess(workout);
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper();
		const invalidateQueriesSpy = vi.spyOn(queryClient, "invalidateQueries");
		const input = {
			owner: { type: "session" as const, id: "session-1" },
			setGroup: {
				id: "set-group-1",
				type: "NORMAL",
				comment: null,
				position: 0,
			},
			set: {
				id: "set-1",
				exerciseId: "exercise-1",
				type: "NORMAL",
				reps: 10,
				repetitionUnitId: "reps",
				weight: 135,
				weightUnitId: "lb",
				restTime: 90,
				rpe: null,
				completed: true,
				position: 1,
			},
		};

		const { result } = await renderHook(() => useRestoreSet(), { wrapper });

		await act(async () => {
			await expect(result.current.mutateAsync(input)).resolves.toEqual(workout);
		});

		const request = getRequest(fetchMock);
		expect(request.url.pathname).toBe("/api/sets/restore");
		expect(request.init).toEqual({
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(input),
		});
		expect(invalidateQueriesSpy.mock.calls.map(([filters]) => filters)).toEqual(
			[
				{ queryKey: queryKeys.sessions.all },
				{ queryKey: queryKeys.routineDays.all },
				{ queryKey: queryKeys.dashboard.all },
				{ queryKey: queryKeys.exercises.historyAll() },
				{ queryKey: queryKeys.exercises.lastPerformanceAll() },
			],
		);
	});

	it("reorders sets and invalidates sessions and routineDays keys", async () => {
		const response = { success: true } satisfies MutationSuccessResult;
		const fetchMock = mockJsonSuccess(response);
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper();
		const invalidateQueriesSpy = vi.spyOn(queryClient, "invalidateQueries");
		const input = {
			setGroupId: "set-group-1",
			setIds: ["set-2", "set-1", "set-3"],
		};

		const { result } = await renderHook(() => useReorderSets(), { wrapper });

		await act(async () => {
			await result.current.mutateAsync(input);
		});

		await vi.waitFor(() => {
			expect(result.current.isSuccess).toBe(true);
		});

		const request = getRequest(fetchMock);
		expect(request.url.pathname).toBe("/api/sets/reorder");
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
				{ queryKey: queryKeys.routineDays.all },
				{ queryKey: queryKeys.exercises.historyAll() },
				{ queryKey: queryKeys.exercises.lastPerformanceAll() },
			],
		);
	});

	it("propagates set update errors without invalidating caches", async () => {
		const fetchMock = mockJsonError("Set could not be updated", {
			status: 400,
		});
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper();
		const invalidateQueriesSpy = vi.spyOn(queryClient, "invalidateQueries");
		const input = {
			id: "set-1",
			reps: 12,
		};

		const { result } = await renderHook(() => useUpdateSet(), { wrapper });

		await act(async () => {
			await expect(result.current.mutateAsync(input)).rejects.toThrow(
				"Set could not be updated",
			);
		});

		await vi.waitFor(() => {
			expect(result.current.isError).toBe(true);
		});

		const request = getRequest(fetchMock);
		expect(request.url.pathname).toBe("/api/sets/set-1");
		expect(request.init).toEqual(
			expect.objectContaining({
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ reps: 12 }),
			}),
		);
		expect(result.current.error).toBeInstanceOf(Error);
		expect(result.current.error?.message).toBe("Set could not be updated");
		expect(invalidateQueriesSpy).not.toHaveBeenCalled();
	});
});
