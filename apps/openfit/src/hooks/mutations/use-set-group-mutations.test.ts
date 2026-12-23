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

	it("creates a set group, returns the updated workout, and invalidates session and routine-day caches", async () => {
		const { queryClient, wrapper } = createTestQueryWrapper(
			RETAINED_CACHE_CONFIG,
		);
		queryClient.setQueryData(queryKeys.sessions.all, []);
		queryClient.setQueryData(queryKeys.routineDays.all, []);
		const { result } = await renderHook(() => useCreateSetGroup(), {
			wrapper,
		});
		const payload = {
			sessionId: "session-1",
			exerciseId: "exercise-1",
			type: "SUPERSET" as const,
			numSets: 2,
		};
		const response = {
			id: "session-1",
			setGroups: [
				{
					id: "set-group-1",
					sessionId: "session-1",
					routineDayId: null,
					type: "SUPERSET",
					order: 0,
					sets: [],
				},
			],
		};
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
		await vi.waitFor(() => {
			expect(
				queryClient.getQueryState(queryKeys.sessions.all)?.isInvalidated,
			).toBe(true);
			expect(
				queryClient.getQueryState(queryKeys.routineDays.all)?.isInvalidated,
			).toBe(true);
		});
	});

	it("sends a new set group once when the response is lost, even if the app retries mutations", async () => {
		fetchSpy.mockRejectedValue(new TypeError("Failed to fetch"));
		const { wrapper } = createTestQueryWrapper({
			defaultOptions: { mutations: { retry: 1, retryDelay: 0 } },
		});
		const { result } = await renderHook(() => useCreateSetGroup(), {
			wrapper,
		});

		await expect(
			result.current.mutateAsync({
				sessionId: "session-1",
				exerciseId: "exercise-1",
				numSets: 2,
			}),
		).rejects.toThrow("Failed to fetch");
		expect(fetchSpy).toHaveBeenCalledTimes(1);
	});

	it("invalidates session and routine-day caches when creating a set group fails, in case it was saved", async () => {
		const { queryClient, wrapper } = createTestQueryWrapper(
			RETAINED_CACHE_CONFIG,
		);
		queryClient.setQueryData(queryKeys.sessions.all, []);
		queryClient.setQueryData(queryKeys.routineDays.all, []);
		const { result } = await renderHook(() => useCreateSetGroup(), {
			wrapper,
		});
		fetchSpy.mockRejectedValueOnce(new TypeError("Failed to fetch"));

		await expect(
			result.current.mutateAsync({
				routineDayId: "day-1",
				exerciseId: "exercise-1",
			}),
		).rejects.toThrow("Failed to fetch");

		await vi.waitFor(() => {
			expect(
				queryClient.getQueryState(queryKeys.sessions.all)?.isInvalidated,
			).toBe(true);
			expect(
				queryClient.getQueryState(queryKeys.routineDays.all)?.isInvalidated,
			).toBe(true);
		});
	});

	it("fails a new set group while offline instead of holding it to send later", async () => {
		onlineManager.setOnline(false);
		fetchSpy.mockRejectedValueOnce(new TypeError("Failed to fetch"));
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
	});

	it("updates a set group, returns the updated workout, and invalidates session and routine-day caches", async () => {
		const { queryClient, wrapper } = createTestQueryWrapper(
			RETAINED_CACHE_CONFIG,
		);
		queryClient.setQueryData(queryKeys.sessions.all, [{ id: "set-group-1" }]);
		queryClient.setQueryData(queryKeys.routineDays.all, [
			{ id: "set-group-1" },
		]);
		const { result } = await renderHook(() => useUpdateSetGroup(), {
			wrapper,
		});
		const payload = {
			id: "set-group-1",
			type: "NORMAL" as const,
			comment: "Drop set",
		};
		const response = {
			id: "session-1",
			setGroups: [{ id: "set-group-1", type: "NORMAL", comment: "Drop set" }],
		};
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
		await vi.waitFor(() => {
			expect(
				queryClient.getQueryState(queryKeys.sessions.all)?.isInvalidated,
			).toBe(true);
			expect(
				queryClient.getQueryState(queryKeys.routineDays.all)?.isInvalidated,
			).toBe(true);
		});
	});

	it("deletes a set group and invalidates session and routine-day caches", async () => {
		const { queryClient, wrapper } = createTestQueryWrapper(
			RETAINED_CACHE_CONFIG,
		);
		queryClient.setQueryData(queryKeys.sessions.all, [{ id: "set-group-1" }]);
		queryClient.setQueryData(queryKeys.routineDays.all, [
			{ id: "set-group-1" },
		]);
		const { result } = await renderHook(() => useDeleteSetGroup(), {
			wrapper,
		});
		const workout = { id: "session-1", setGroups: [] };
		fetchSpy.mockResolvedValueOnce(Response.json(workout));

		await expect(result.current.mutateAsync("set-group-1")).resolves.toEqual(
			workout,
		);

		expect(fetchSpy).toHaveBeenCalledWith("/api/set-groups/set-group-1", {
			method: "DELETE",
		});
		await vi.waitFor(() => {
			expect(
				queryClient.getQueryState(queryKeys.sessions.all)?.isInvalidated,
			).toBe(true);
			expect(
				queryClient.getQueryState(queryKeys.routineDays.all)?.isInvalidated,
			).toBe(true);
		});
	});

	it("reorders set groups and invalidates session and routine-day caches", async () => {
		const { queryClient, wrapper } = createTestQueryWrapper(
			RETAINED_CACHE_CONFIG,
		);
		queryClient.setQueryData(queryKeys.sessions.all, []);
		queryClient.setQueryData(queryKeys.routineDays.all, []);
		const { result } = await renderHook(() => useReorderSetGroups(), {
			wrapper,
		});
		fetchSpy.mockResolvedValueOnce(Response.json({ success: true }));

		await expect(
			result.current.mutateAsync({ setGroupIds: ["a", "b", "c"] }),
		).resolves.toEqual({ success: true });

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
		await vi.waitFor(() => {
			expect(
				queryClient.getQueryState(queryKeys.sessions.all)?.isInvalidated,
			).toBe(true);
			expect(
				queryClient.getQueryState(queryKeys.routineDays.all)?.isInvalidated,
			).toBe(true);
		});
	});

	it("replaces the exercise in a set group and invalidates session and routine-day caches", async () => {
		const { queryClient, wrapper } = createTestQueryWrapper(
			RETAINED_CACHE_CONFIG,
		);
		queryClient.setQueryData(queryKeys.sessions.all, []);
		queryClient.setQueryData(queryKeys.routineDays.all, []);
		const { result } = await renderHook(() => useReplaceExercise(), {
			wrapper,
		});
		const workout = { id: "session-1", setGroups: [{ id: "set-group-1" }] };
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
		await vi.waitFor(() => {
			expect(
				queryClient.getQueryState(queryKeys.sessions.all)?.isInvalidated,
			).toBe(true);
			expect(
				queryClient.getQueryState(queryKeys.routineDays.all)?.isInvalidated,
			).toBe(true);
		});
	});

	it("bulk-edits a set group, returns the updated workout, and invalidates session and routine-day caches", async () => {
		const { queryClient, wrapper } = createTestQueryWrapper(
			RETAINED_CACHE_CONFIG,
		);
		queryClient.setQueryData(queryKeys.sessions.all, []);
		queryClient.setQueryData(queryKeys.routineDays.all, []);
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
		const workout = { id: "session-1", setGroups: [{ id: "set-group-1" }] };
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
		await vi.waitFor(() => {
			expect(
				queryClient.getQueryState(queryKeys.sessions.all)?.isInvalidated,
			).toBe(true);
			expect(
				queryClient.getQueryState(queryKeys.routineDays.all)?.isInvalidated,
			).toBe(true);
		});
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
