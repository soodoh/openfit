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
const RETAINED_CACHE_CONFIG = {
	defaultOptions: { queries: { gcTime: Number.POSITIVE_INFINITY } },
};
const originalFetch = globalThis.fetch;

describe("use-set-mutations", () => {
	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
		expect(globalThis.fetch).toBe(originalFetch);
	});

	it("creates a set and puts the returned workout in the cache", async () => {
		const workout = workoutWith({ id: "set-1" });
		const fetchMock = mockJsonSuccess(workout);
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper(
			RETAINED_CACHE_CONFIG,
		);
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

		const { result, act } = await renderHook(() => useCreateSet(), { wrapper });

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
		expect(
			queryClient.getQueryData(queryKeys.sessions.detail(workout.id)),
		).toEqual(workout);
		expect(fetchMock).toHaveBeenCalledOnce();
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
		const { result, act } = await renderHook(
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
		{
			change: "deleting a set",
			useChange: useDeleteSet,
			input: { id: "set-2", owner: { type: "session", id: "session-1" } },
		},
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
			input: { id, owner: { type: "session", id: "session-1" } },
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
			const { result, act } = await renderHook(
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

	it("deletes a set and puts the returned workout in the cache", async () => {
		const workout = workoutWith({ id: "set-2" });
		const fetchMock = mockJsonSuccess(workout);
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper(
			RETAINED_CACHE_CONFIG,
		);
		const { result, act } = await renderHook(() => useDeleteSet(), { wrapper });

		await act(async () => {
			await expect(
				result.current.mutateAsync({
					id: "set-1",
					owner: { type: "session", id: "session-1" },
				}),
			).resolves.toEqual(workout);
		});

		expect(fetchMock).toHaveBeenCalledExactlyOnceWith("/api/sets/set-1", {
			method: "DELETE",
		});
		expect(
			queryClient.getQueryData(queryKeys.sessions.detail(workout.id)),
		).toEqual(workout);
	});

	it("reconciles a deleted set and calls onDeleted when the DELETE response is lost", async () => {
		const before = workoutWith({ id: "set-1" }, { id: "set-2" });
		const after = workoutWith({ id: "set-1" });
		const fetchMock = vi
			.fn<typeof fetch>()
			.mockRejectedValueOnce(new TypeError("Failed to fetch"))
			.mockResolvedValueOnce(Response.json(after));
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper(
			RETAINED_CACHE_CONFIG,
		);
		queryClient.setQueryData(queryKeys.sessions.detail(before.id), before);
		const onDeleted = vi.fn();
		const { result, act } = await renderHook(() => useDeleteSet(), { wrapper });

		await act(async () => {
			await expect(
				result.current.mutateAsync({
					id: "set-2",
					owner: { type: "session", id: before.id },
					onDeleted,
				}),
			).resolves.toEqual(after);
		});

		expect(onDeleted).toHaveBeenCalledOnce();
		expect(
			queryClient.getQueryData(queryKeys.sessions.detail(before.id)),
		).toEqual(after);
		expect(fetchMock).toHaveBeenNthCalledWith(1, "/api/sets/set-2", {
			method: "DELETE",
		});
		expect(fetchMock).toHaveBeenNthCalledWith(2, "/api/sessions/session-1");
	});

	it.each([
		{
			name: "set delete",
			useMove: useDeleteSet,
			input: { id: "set-2", owner: { type: "session", id: "session-1" } },
		},
		{
			name: "set group delete",
			useMove: useDeleteSetGroup,
			input: { id: "set-group-1", owner: { type: "session", id: "session-1" } },
		},
		{ name: "restore", useMove: useRestoreSet, input: {} },
		{ name: "set reorder", useMove: useReorderSets, input: {} },
		{ name: "set group reorder", useMove: useReorderSetGroups, input: {} },
	])(
		"reports sets as moving after a $name until the workout is refetched, when an edit overlapped it",
		async ({ useMove, input }) => {
			const refetched = Promise.withResolvers<Response>();
			const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
				if (!init) return refetched.promise;
				return init.method === "PATCH"
					? new Promise<Response>(() => {})
					: Promise.resolve(Response.json(workoutWith()));
			});
			vi.stubGlobal("fetch", fetchMock);
			const { queryClient, wrapper } = createTestQueryWrapper();
			queryClient.setQueryData(
				queryKeys.sessions.current(),
				workoutWith({ id: "set-1" }, { id: "set-2" }),
			);
			const { result, act } = await renderHook(
				() => ({
					workout: useCurrentSession({ enabled: false }).data,
					update: useUpdateSet().mutate,
					move: useMove().mutateAsync as (input: unknown) => Promise<unknown>,
					changing: useSetPositionsChanging(),
				}),
				{ wrapper },
			);
			expect(result.current.changing).toBe(false);

			let move: Promise<unknown> | undefined;
			await act(async () => {
				result.current.update({ id: "set-1", reps: 6 });
				move = result.current.move(input);
			});
			await vi.waitFor(() =>
				expect(fetchMock).toHaveBeenLastCalledWith("/api/sessions/session-1"),
			);
			await vi.waitFor(() => expect(result.current.changing).toBe(true));

			const refreshed = workoutWith({ id: "set-1", reps: 6 });
			await act(async () => {
				refetched.resolve(Response.json(refreshed));
				await move;
			});
			await vi.waitFor(() => expect(result.current.changing).toBe(false));
			expect(result.current.workout).toEqual(refreshed);
		},
	);

	it("restores a set and puts the returned workout in the cache", async () => {
		const workout = workoutWith({ id: "set-1" });
		const fetchMock = mockJsonSuccess(workout);
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper(
			RETAINED_CACHE_CONFIG,
		);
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

		const { result, act } = await renderHook(() => useRestoreSet(), {
			wrapper,
		});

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
		expect(
			queryClient.getQueryData(queryKeys.sessions.detail(workout.id)),
		).toEqual(workout);
		expect(fetchMock).toHaveBeenCalledOnce();
	});

	it("reorders sets and puts the returned workout in the cache", async () => {
		const workout = workoutWith({ id: "set-2" }, { id: "set-1" });
		const fetchMock = mockJsonSuccess(workout);
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper(
			RETAINED_CACHE_CONFIG,
		);
		const input = { setGroupId: "set-group-1", setIds: ["set-2", "set-1"] };
		const { result, act } = await renderHook(() => useReorderSets(), {
			wrapper,
		});

		await act(async () => {
			await expect(result.current.mutateAsync(input)).resolves.toEqual(workout);
		});

		expect(fetchMock).toHaveBeenCalledExactlyOnceWith("/api/sets/reorder", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(input),
		});
		expect(
			queryClient.getQueryData(queryKeys.sessions.detail(workout.id)),
		).toEqual(workout);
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

		const { result, act } = await renderHook(() => useUpdateSet(), { wrapper });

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
