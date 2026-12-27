import { afterEach, assert, describe, expect, it, vi } from "vitest";
import { renderHook } from "vitest-browser-react";
import { queryKeys } from "@/lib/query-keys";
import { mockJsonError, mockJsonSuccess } from "@/test/fetch";
import { createTestQueryWrapper } from "@/test/query-client";
import {
	useCreateUserExercise,
	useDeleteUserExercise,
	useUpdateUserExercise,
} from "./use-exercise-mutations";

function getRequest(fetchMock: { mock: { calls: Array<unknown[]> } }) {
	const [input, init] = fetchMock.mock.calls[0] ?? [];
	assert(typeof input === "string", "fetch input should be a URL string");
	return {
		url: new URL(input as string, "http://localhost"),
		init: init as RequestInit | undefined,
	};
}

const originalFetch = globalThis.fetch;

describe("use-exercise-mutations", () => {
	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
		expect(globalThis.fetch).toBe(originalFetch);
	});

	it("creates a user exercise and invalidates exercises.all", async () => {
		const fetchMock = mockJsonSuccess({ id: "ex-1" });
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper();
		const invalidateQueriesSpy = vi.spyOn(queryClient, "invalidateQueries");
		const input = {
			name: "Landmine Press",
			categoryId: "cat-1",
			level: "intermediate" as const,
			primaryMuscleIds: ["shoulders"],
		};

		const { result, act } = await renderHook(() => useCreateUserExercise(), {
			wrapper,
		});

		await act(async () => {
			await result.current.mutateAsync(input);
		});

		const request = getRequest(fetchMock);
		expect(request.url.pathname).toBe("/api/exercises");
		expect(request.init).toEqual(
			expect.objectContaining({
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(input),
			}),
		);
		expect(invalidateQueriesSpy).toHaveBeenCalledWith({
			queryKey: queryKeys.exercises.all,
		});
	});

	it("updates a user exercise and invalidates exercises, sessions and the dashboard", async () => {
		const fetchMock = mockJsonSuccess({ success: true });
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper();
		const invalidateQueriesSpy = vi.spyOn(queryClient, "invalidateQueries");

		const { result, act } = await renderHook(() => useUpdateUserExercise(), {
			wrapper,
		});

		await act(async () => {
			await result.current.mutateAsync({
				id: "ex-1",
				name: "Updated Press",
			});
		});

		const request = getRequest(fetchMock);
		expect(request.url.pathname).toBe("/api/exercises/ex-1");
		expect(request.init).toEqual(
			expect.objectContaining({
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ name: "Updated Press" }),
			}),
		);
		for (const { all } of [
			queryKeys.exercises,
			queryKeys.sessions,
			queryKeys.dashboard,
		]) {
			expect(invalidateQueriesSpy).toHaveBeenCalledWith({ queryKey: all });
		}
	});

	it("deletes a user exercise and invalidates exercises.all", async () => {
		const fetchMock = mockJsonSuccess({ success: true });
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper();
		const invalidateQueriesSpy = vi.spyOn(queryClient, "invalidateQueries");

		const { result, act } = await renderHook(() => useDeleteUserExercise(), {
			wrapper,
		});

		await act(async () => {
			await result.current.mutateAsync("ex-1");
		});

		const request = getRequest(fetchMock);
		expect(request.url.pathname).toBe("/api/exercises/ex-1");
		expect(request.init).toEqual(
			expect.objectContaining({
				method: "DELETE",
			}),
		);
		expect(invalidateQueriesSpy).toHaveBeenCalledWith({
			queryKey: queryKeys.exercises.all,
		});
	});

	it("surfaces server errors without invalidating queries", async () => {
		const fetchMock = mockJsonError("Forbidden", { status: 403 });
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper();
		const invalidateQueriesSpy = vi.spyOn(queryClient, "invalidateQueries");

		const { result, act } = await renderHook(() => useDeleteUserExercise(), {
			wrapper,
		});

		await act(async () => {
			await expect(result.current.mutateAsync("ex-global")).rejects.toThrow(
				"Forbidden",
			);
		});

		expect(invalidateQueriesSpy).not.toHaveBeenCalled();
	});
});
