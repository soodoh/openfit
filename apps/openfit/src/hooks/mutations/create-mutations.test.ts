import type { UseMutationResult } from "@tanstack/react-query";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "vitest-browser-react";
import { createTestQueryWrapper } from "@/test/query-client";
import { useAdminCreateExercise, useCreateLookup } from "./use-admin-mutations";
import { useCreateUserExercise } from "./use-exercise-mutations";
import { useCreateGym } from "./use-gym-mutations";
import { useCreateRoutineDay } from "./use-routine-day-mutations";
import { useCreateRoutine } from "./use-routine-mutations";
import { useCreateSession } from "./use-session-mutations";

/** A create hook with its input already bound, so one table can hold them all. */
function creating<TData, TInput>(
	useHook: () => UseMutationResult<TData, Error, TInput>,
	input: TInput,
) {
	// biome-ignore lint/correctness/noComponentHookFactories: each table row binds its hook once, at module load
	return function useBoundCreate() {
		const { mutateAsync } = useHook();
		return () => mutateAsync(input);
	};
}

const exercise = {
	name: "Landmine press",
	level: "beginner",
	categoryId: "category-1",
	primaryMuscleIds: ["muscle-1"],
} as const;

// Each of these inserts a new record for every request the server receives.
const creates = [
	{
		record: "routine",
		useBoundCreate: creating(useCreateRoutine, { name: "Push Pull Legs" }),
	},
	{
		record: "routine day",
		useBoundCreate: creating(useCreateRoutineDay, {
			routineId: "routine-1",
			description: "Push Day",
		}),
	},
	{
		record: "gym",
		useBoundCreate: creating(useCreateGym, { name: "Garage" }),
	},
	{
		record: "custom exercise",
		useBoundCreate: creating(useCreateUserExercise, {
			...exercise,
			primaryMuscleIds: [...exercise.primaryMuscleIds],
		}),
	},
	{
		record: "catalog exercise",
		useBoundCreate: creating(useAdminCreateExercise, {
			...exercise,
			primaryMuscleIds: [...exercise.primaryMuscleIds],
			secondaryMuscleIds: [],
			instructions: [],
			imageUrls: [],
		}),
	},
	{
		record: "session",
		useBoundCreate: creating(useCreateSession, { templateId: "day-1" }),
	},
	{
		record: "lookup",
		useBoundCreate: creating(useCreateLookup, {
			type: "equipment",
			name: "Jump Rope",
		}),
	},
];

describe("create mutations", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it.each(creates)(
		"sends a $record create once when its response is lost",
		async ({ useBoundCreate }) => {
			const fetchMock = vi.fn(() =>
				Promise.reject(new TypeError("Failed to fetch")),
			);
			vi.stubGlobal("fetch", fetchMock);
			const { wrapper } = createTestQueryWrapper({
				defaultOptions: { mutations: { retry: 1, retryDelay: 0 } },
			});
			const { result } = await renderHook(() => useBoundCreate(), { wrapper });

			await act(async () => {
				await expect(result.current()).rejects.toThrow("Failed to fetch");
			});

			expect(fetchMock).toHaveBeenCalledTimes(1);
		},
	);
});
