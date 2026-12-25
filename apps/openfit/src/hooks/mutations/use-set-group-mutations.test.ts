import { onlineManager } from "@tanstack/react-query";
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	type MockInstance,
	vi,
} from "vitest";
import { renderHook } from "vitest-browser-react";
import { queryKeys } from "@/lib/query-keys";
import { createRoutineDayDetail, createWorkoutSession } from "@/test/fixtures";
import { createTestQueryWrapper } from "@/test/query-client";
import {
	useBulkEditSetGroup,
	useCreateSetGroup,
	useDeleteSetGroup,
	useReorderSetGroups,
	useReplaceExercise,
	useUpdateSetGroup,
} from "./use-set-group-mutations";

const RETAINED_CACHE_CONFIG = {
	defaultOptions: {
		queries: {
			gcTime: Number.POSITIVE_INFINITY,
		},
	},
};

describe("use-set-group-mutations", () => {
	let fetchSpy: MockInstance<typeof fetch>;

	beforeEach(() => {
		fetchSpy = vi.spyOn(globalThis, "fetch");
	});

	afterEach(() => {
		onlineManager.setOnline(true);
		vi.restoreAllMocks();
	});

	it("creates a set group and puts the returned workout in the cache", async () => {
		const { queryClient, wrapper } = createTestQueryWrapper(
			RETAINED_CACHE_CONFIG,
		);
		const { result } = await renderHook(() => useCreateSetGroup(), {
			wrapper,
		});
		const payload = {
			sessionId: "session-1",
			exerciseId: "exercise-1",
			type: "SUPERSET" as const,
			numSets: 2,
		};
		const response = createWorkoutSession({
			setGroups: [{ type: "SUPERSET", sets: [{}, {}] }],
		});
		fetchSpy.mockResolvedValueOnce(Response.json(response));

		await expect(result.current.mutateAsync(payload)).resolves.toEqual(
			response,
		);

		expect(fetchSpy).toHaveBeenCalledWith(
			"/api/set-groups",
			expect.objectContaining({
				method: "POST",
				headers: { "Content-Type": "application/json" },
			}),
		);
		expect(
			JSON.parse((fetchSpy.mock.calls[0][1]?.body as string) ?? "{}"),
		).toEqual(payload);
		expect(
			queryClient.getQueryData(queryKeys.sessions.detail(response.id)),
		).toEqual(response);
		expect(fetchSpy).toHaveBeenCalledOnce();
	});

	it("refetches the named routine day when adding an exercise fails, in case it was saved", async () => {
		const { queryClient, wrapper } = createTestQueryWrapper(
			RETAINED_CACHE_CONFIG,
		);
		const { result } = await renderHook(() => useCreateSetGroup(), {
			wrapper,
		});
		const saved = createRoutineDayDetail({ setGroups: [{ sets: [{}] }] });
		fetchSpy
			.mockRejectedValueOnce(new TypeError("Failed to fetch"))
			.mockResolvedValueOnce(Response.json(saved));

		await expect(
			result.current.mutateAsync({
				routineDayId: saved.id,
				exerciseId: "exercise-1",
			}),
		).rejects.toThrow("Failed to fetch");

		await vi.waitFor(() => {
			expect(
				queryClient.getQueryData(queryKeys.routineDays.detail(saved.id)),
			).toEqual(saved);
		});
		expect(fetchSpy).toHaveBeenLastCalledWith(`/api/routine-days/${saved.id}`);
	});

	it("fails a new set group while offline instead of holding it to send later", async () => {
		onlineManager.setOnline(false);
		fetchSpy.mockRejectedValue(new TypeError("Failed to fetch"));
		const { wrapper } = createTestQueryWrapper();
		const { result } = await renderHook(() => useCreateSetGroup(), {
			wrapper,
		});

		await expect(
			result.current.mutateAsync({
				sessionId: "session-1",
				exerciseId: "exercise-1",
			}),
		).rejects.toThrow("Failed to fetch");

		onlineManager.setOnline(true);
		await new Promise((resolve) => setTimeout(resolve));
		expect(
			fetchSpy.mock.calls.filter(([, init]) => init?.method === "POST"),
		).toHaveLength(1);
	});

	it("updates a set group and puts the returned workout in the cache", async () => {
		const { queryClient, wrapper } = createTestQueryWrapper(
			RETAINED_CACHE_CONFIG,
		);
		const { result } = await renderHook(() => useUpdateSetGroup(), {
			wrapper,
		});
		const payload = {
			id: "set-group-1",
			type: "NORMAL" as const,
			comment: "Drop set",
		};
		const response = createWorkoutSession({
			setGroups: [{ id: "set-group-1", comment: "Drop set", sets: [{}] }],
		});
		fetchSpy.mockResolvedValueOnce(Response.json(response));

		await expect(result.current.mutateAsync(payload)).resolves.toEqual(
			response,
		);

		expect(fetchSpy).toHaveBeenCalledWith(
			"/api/set-groups/set-group-1",
			expect.objectContaining({
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
			}),
		);
		expect(
			JSON.parse((fetchSpy.mock.calls[0][1]?.body as string) ?? "{}"),
		).toEqual({
			type: "NORMAL",
			comment: "Drop set",
		});
		expect(
			queryClient.getQueryData(queryKeys.sessions.detail(response.id)),
		).toEqual(response);
		expect(fetchSpy).toHaveBeenCalledOnce();
	});

	it("deletes a set group and puts the returned workout in the cache", async () => {
		const { queryClient, wrapper } = createTestQueryWrapper(
			RETAINED_CACHE_CONFIG,
		);
		const { result } = await renderHook(() => useDeleteSetGroup(), {
			wrapper,
		});
		const workout = createWorkoutSession();
		fetchSpy.mockResolvedValueOnce(Response.json(workout));

		await expect(
			result.current.mutateAsync({
				id: "set-group-1",
				owner: { type: "session", id: workout.id },
			}),
		).resolves.toEqual(workout);

		expect(fetchSpy).toHaveBeenCalledWith("/api/set-groups/set-group-1", {
			method: "DELETE",
		});
		expect(
			queryClient.getQueryData(queryKeys.sessions.detail(workout.id)),
		).toEqual(workout);
		expect(fetchSpy).toHaveBeenCalledOnce();
	});

	it("reconciles a deleted set group when the DELETE response is lost", async () => {
		const { queryClient, wrapper } = createTestQueryWrapper(
			RETAINED_CACHE_CONFIG,
		);
		const { result } = await renderHook(() => useDeleteSetGroup(), {
			wrapper,
		});
		const before = createRoutineDayDetail({
			setGroups: [{ id: "set-group-1", sets: [{}] }],
		});
		const after = createRoutineDayDetail({ setGroups: [] });
		queryClient.setQueryData(queryKeys.routineDays.detail(before.id), before);
		fetchSpy
			.mockRejectedValueOnce(new TypeError("Failed to fetch"))
			.mockResolvedValueOnce(Response.json(after));

		await expect(
			result.current.mutateAsync({
				id: "set-group-1",
				owner: { type: "routineDay", id: before.id },
			}),
		).resolves.toEqual(after);

		expect(
			queryClient.getQueryData(queryKeys.routineDays.detail(before.id)),
		).toEqual(after);
		expect(fetchSpy).toHaveBeenNthCalledWith(1, "/api/set-groups/set-group-1", {
			method: "DELETE",
		});
		expect(fetchSpy).toHaveBeenNthCalledWith(
			2,
			`/api/routine-days/${before.id}`,
		);
	});

	it("reorders set groups and puts the returned workout in the cache", async () => {
		const { queryClient, wrapper } = createTestQueryWrapper(
			RETAINED_CACHE_CONFIG,
		);
		const { result } = await renderHook(() => useReorderSetGroups(), {
			wrapper,
		});
		const workout = createWorkoutSession();
		fetchSpy.mockResolvedValueOnce(Response.json(workout));

		await expect(
			result.current.mutateAsync({ setGroupIds: ["a", "b", "c"] }),
		).resolves.toEqual(workout);

		expect(fetchSpy).toHaveBeenCalledWith(
			"/api/set-groups/reorder",
			expect.objectContaining({
				method: "POST",
				headers: { "Content-Type": "application/json" },
			}),
		);
		expect(
			JSON.parse((fetchSpy.mock.calls[0][1]?.body as string) ?? "{}"),
		).toEqual({ setGroupIds: ["a", "b", "c"] });
		expect(
			queryClient.getQueryData(queryKeys.sessions.detail(workout.id)),
		).toEqual(workout);
		expect(fetchSpy).toHaveBeenCalledOnce();
	});

	it("replaces the exercise in a set group and puts the returned workout in the cache", async () => {
		const { queryClient, wrapper } = createTestQueryWrapper(
			RETAINED_CACHE_CONFIG,
		);
		const { result } = await renderHook(() => useReplaceExercise(), {
			wrapper,
		});
		const workout = createWorkoutSession({
			setGroups: [{ sets: [{ exerciseId: "exercise-2" }] }],
		});
		fetchSpy.mockResolvedValueOnce(Response.json(workout));

		await expect(
			result.current.mutateAsync({
				id: "set-group-1",
				exerciseId: "exercise-2",
			}),
		).resolves.toEqual(workout);

		expect(fetchSpy).toHaveBeenCalledWith(
			"/api/set-groups/set-group-1/replace-exercise",
			expect.objectContaining({
				method: "POST",
				headers: { "Content-Type": "application/json" },
			}),
		);
		expect(
			JSON.parse((fetchSpy.mock.calls[0][1]?.body as string) ?? "{}"),
		).toEqual({ exerciseId: "exercise-2" });
		expect(
			queryClient.getQueryData(queryKeys.sessions.detail(workout.id)),
		).toEqual(workout);
		expect(fetchSpy).toHaveBeenCalledOnce();
	});

	it("bulk-edits a set group and puts the returned workout in the cache", async () => {
		const { queryClient, wrapper } = createTestQueryWrapper(
			RETAINED_CACHE_CONFIG,
		);
		const { result } = await renderHook(() => useBulkEditSetGroup(), {
			wrapper,
		});
		const payload = {
			id: "set-group-1",
			reps: 12,
			weight: 135,
			repetitionUnitId: "rep-1",
			weightUnitId: "weight-1",
			restTime: 90,
		};
		const workout = createWorkoutSession({
			setGroups: [{ sets: [{ reps: 12, weight: 135, restTime: 90 }] }],
		});
		fetchSpy.mockResolvedValueOnce(Response.json(workout));

		await expect(result.current.mutateAsync(payload)).resolves.toEqual(workout);

		expect(fetchSpy).toHaveBeenCalledWith(
			"/api/set-groups/set-group-1/bulk-edit",
			expect.objectContaining({
				method: "POST",
				headers: { "Content-Type": "application/json" },
			}),
		);
		expect(
			JSON.parse((fetchSpy.mock.calls[0][1]?.body as string) ?? "{}"),
		).toEqual({
			reps: 12,
			weight: 135,
			repetitionUnitId: "rep-1",
			weightUnitId: "weight-1",
			restTime: 90,
		});
		expect(
			queryClient.getQueryData(queryKeys.sessions.detail(workout.id)),
		).toEqual(workout);
		expect(fetchSpy).toHaveBeenCalledOnce();
	});

	it("propagates set-group errors from the server response", async () => {
		const { wrapper } = createTestQueryWrapper();
		const { result } = await renderHook(() => useReorderSetGroups(), {
			wrapper,
		});
		fetchSpy.mockResolvedValueOnce(
			Response.json({ error: "Unable to reorder" }, { status: 500 }),
		);

		await expect(
			result.current.mutateAsync({ setGroupIds: ["set-group-1"] }),
		).rejects.toThrow("Unable to reorder");
	});
});
