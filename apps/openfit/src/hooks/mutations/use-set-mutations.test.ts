import { act } from "react";
import { afterEach, assert, describe, expect, it, vi } from "vitest";
import { renderHook } from "vitest-browser-react";
import { useCurrentSession } from "@/hooks/queries/use-sessions";
import { queryKeys } from "@/lib/query-keys";
import { mockJsonError, mockJsonSuccess } from "@/test/fetch";
import {
	createWorkoutSession,
	type WorkoutSetOverrides,
} from "@/test/fixtures";
import { createTestQueryWrapper } from "@/test/query-client";
import {
	useBulkEditSetGroup,
	useCreateSetGroup,
	useDeleteSetGroup,
	useReorderSetGroups,
	useReplaceExercise,
	useUpdateSetGroup,
} from "./use-set-group-mutations";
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

/** A session with one group holding `sets`, as a set update returns it. */
const workoutWith = (...sets: WorkoutSetOverrides[]) =>
	createWorkoutSession({ setGroups: [{ id: "set-group-1", sets }] });
const originalFetch = globalThis.fetch;

describe("use-set-mutations", () => {
	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
		expect(globalThis.fetch).toBe(originalFetch);
	});

	it("creates a set and invalidates sessions and routineDays keys", async () => {
		const workout = workoutWith({ id: "set-1" });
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

	it("updates a set and shows the returned workout, with no other request", async () => {
		const saved = workoutWith({ id: "set-1", completed: true, reps: 6 });
		const fetchMock = mockJsonSuccess(saved);
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper();
		queryClient.setQueryData(
			queryKeys.sessions.current(),
			workoutWith({ id: "set-1" }),
		);
		const { result } = await renderHook(
			() => ({
				workout: useCurrentSession({ enabled: false }).data,
				update: useUpdateSet().mutateAsync,
			}),
			{ wrapper },
		);

		await act(async () => {
			await expect(
				result.current.update({ id: "set-1", completed: true, reps: 6 }),
			).resolves.toEqual(saved);
		});

		await vi.waitFor(() => expect(result.current.workout).toEqual(saved));
		expect(fetchMock).toHaveBeenCalledExactlyOnceWith("/api/sets/set-1", {
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ completed: true, reps: 6 }),
		});
	});

	const id = "set-group-1";
	it.each([
		{
			change: "adding a set",
			useChange: useCreateSet,
			input: { setGroupId: id, exerciseId: "exercise-1" },
		},
		{ change: "deleting a set", useChange: useDeleteSet, input: "set-2" },
		{ change: "restoring a set", useChange: useRestoreSet, input: {} },
		{ change: "reordering sets", useChange: useReorderSets, input: {} },
		{ change: "adding an exercise", useChange: useCreateSetGroup, input: {} },
		{
			change: "editing a set group",
			useChange: useUpdateSetGroup,
			input: { id },
		},
		{
			change: "deleting a set group",
			useChange: useDeleteSetGroup,
			input: id,
		},
		{
			change: "reordering exercises",
			useChange: useReorderSetGroups,
			input: {},
		},
		{
			change: "replacing an exercise",
			useChange: useReplaceExercise,
			input: { id },
		},
		{ change: "a bulk edit", useChange: useBulkEditSetGroup, input: { id } },
	])(
		"doesn't trust the rest of an edit's response after $change overlapped it",
		async ({ useChange, input }) => {
			const edited = { id: "set-1", reps: 6 };
			vi.stubGlobal(
				"fetch",
				vi.fn((_url: string, init?: RequestInit) =>
					init?.method === "PATCH" && init.body === JSON.stringify({ reps: 6 })
						? Promise.resolve(
								Response.json(workoutWith(edited, { id: "set-2", reps: 99 })),
							)
						: new Promise<Response>(() => {}),
				),
			);
			const { queryClient, wrapper } = createTestQueryWrapper();
			queryClient.setQueryData(
				queryKeys.sessions.current(),
				workoutWith({ id: "set-1" }, { id: "set-2", reps: 7 }),
			);
			const { result } = await renderHook(
				() => ({
					workout: useCurrentSession({ enabled: false }).data,
					update: useUpdateSet().mutateAsync,
					change: useChange().mutate as (input: unknown) => void,
				}),
				{ wrapper },
			);

			await act(async () => {
				result.current.change(input);
				await result.current.update(edited);
			});

			await vi.waitFor(() =>
				expect(result.current.workout).toEqual(
					workoutWith(edited, { id: "set-2", reps: 7 }),
				),
			);
		},
	);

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
				workoutWith({ id: "set-1" }),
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
		const workout = workoutWith({ id: "set-1" });
		const fetchMock = mockJsonSuccess(workout);
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper();
		const invalidateQueriesSpy = vi.spyOn(queryClient, "invalidateQueries");
		const input = {
			owner: { type: "session" as const, id: "session-1" },
			setGroup: {
				id: "set-group-1",
				type: "NORMAL" as const,
				comment: null,
				position: 0,
			},
			set: {
				id: "set-1",
				exerciseId: "exercise-1",
				type: "NORMAL" as const,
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
		const response = createWorkoutSession();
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
