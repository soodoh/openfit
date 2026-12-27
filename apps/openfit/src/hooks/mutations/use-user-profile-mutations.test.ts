import { afterEach, assert, describe, expect, it, vi } from "vitest";
import { renderHook } from "vitest-browser-react";
import { useCurrentSession, useSession } from "@/hooks/queries/use-sessions";
import type { UserProfileResult } from "@/lib/api-types";
import { queryKeys } from "@/lib/query-keys";
import {
	failWith,
	holdAnswer,
	mockJsonSuccess,
	stubFetch,
	succeedWith,
} from "@/test/fetch";
import { createWorkoutSession } from "@/test/fixtures";
import { createTestQueryWrapper } from "@/test/query-client";
import {
	useSetDefaultGym,
	useUpdateUserProfile,
} from "./use-user-profile-mutations";

function getRequest(fetchMock: { mock: { calls: Array<unknown[]> } }) {
	const [input, init] = fetchMock.mock.calls[0] ?? [];

	assert(typeof input === "string", "fetch input should be a URL string");

	return {
		url: new URL(input, "http://localhost"),
		init: init as RequestInit | undefined,
	};
}

const userProfileResponse = {
	id: "profile-1",
	userId: "user-1",
	role: "USER",
	theme: "system",
	defaultRepetitionUnitId: "reps",
	defaultWeightUnitId: "lb",
	defaultGymId: null,
	bodyWeight: null,
	bodyWeightUnit: null,
	createdAt: "2026-02-01T10:00:00.000Z",
	updatedAt: "2026-02-01T10:00:00.000Z",
	defaultRepetitionUnit: null,
	defaultWeightUnit: null,
	defaultGym: null,
} satisfies UserProfileResult;
const originalFetch = globalThis.fetch;

describe("use-user-profile-mutations", () => {
	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
		expect(globalThis.fetch).toBe(originalFetch);
	});

	it("updates the user profile payload and invalidates userProfile.all", async () => {
		const fetchMock = mockJsonSuccess(userProfileResponse);
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper();
		const invalidateQueriesSpy = vi.spyOn(queryClient, "invalidateQueries");
		const input = {
			theme: "dark" as const,
			defaultRepetitionUnitId: "reps",
			defaultWeightUnitId: "kg",
			defaultGymId: "gym-1",
			bodyWeight: null,
			bodyWeightUnit: null,
		};

		const { result, act } = await renderHook(() => useUpdateUserProfile(), {
			wrapper,
		});

		await act(async () => {
			await result.current.mutateAsync(input);
		});

		await vi.waitFor(() => {
			expect(result.current.isSuccess).toBe(true);
		});

		const request = getRequest(fetchMock);
		expect(request.url.pathname).toBe("/api/user-profile");
		expect(request.init).toEqual(
			expect.objectContaining({
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(input),
			}),
		);
		expect(invalidateQueriesSpy.mock.calls.map(([filters]) => filters)).toEqual(
			[{ queryKey: queryKeys.userProfile.all }],
		);
	});

	it("sets the default gym to null and invalidates userProfile.all", async () => {
		const response = {
			...userProfileResponse,
			defaultGymId: null,
			bodyWeight: null,
			bodyWeightUnit: null,
			defaultGym: null,
		} satisfies UserProfileResult;
		const fetchMock = mockJsonSuccess(response);
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper();
		const invalidateQueriesSpy = vi.spyOn(queryClient, "invalidateQueries");

		const { result, act } = await renderHook(() => useSetDefaultGym(), {
			wrapper,
		});

		await act(async () => {
			await result.current.mutateAsync(null);
		});

		await vi.waitFor(() => {
			expect(result.current.isSuccess).toBe(true);
		});

		const request = getRequest(fetchMock);
		expect(request.url.pathname).toBe("/api/user-profile");
		expect(request.init).toEqual(
			expect.objectContaining({
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ defaultGymId: null }),
			}),
		);
		expect(invalidateQueriesSpy.mock.calls.map(([filters]) => filters)).toEqual(
			[{ queryKey: queryKeys.userProfile.all }],
		);
	});

	describe("with a workout in progress on screen", () => {
		const PROFILE = "/api/user-profile";
		const CURRENT = "/api/sessions/current";
		const DETAIL = "/api/sessions/session-1";
		const blank = createWorkoutSession();
		const filled = createWorkoutSession({
			bodyWeight: 80,
			bodyWeightUnit: "kg",
		});

		async function renderWorkout() {
			const api = stubFetch({
				[PROFILE]: succeedWith(userProfileResponse),
				[CURRENT]: succeedWith(blank),
				[DETAIL]: succeedWith(blank),
			});
			const { wrapper } = createTestQueryWrapper();
			const rendered = await renderHook(
				() => ({
					save: useUpdateUserProfile(),
					current: useCurrentSession(),
					detail: useSession("session-1"),
				}),
				{ wrapper },
			);
			await vi.waitFor(() => {
				expect(rendered.result.current.current.data).toEqual(blank);
				expect(rendered.result.current.detail.data).toEqual(blank);
			});
			return { api, ...rendered };
		}

		it("shows the body weight a new profile body weight gave it", async () => {
			const { api, result, act } = await renderWorkout();
			api.answer(CURRENT, succeedWith(filled));
			api.answer(DETAIL, succeedWith(filled));

			await act(() =>
				result.current.save.mutateAsync({
					bodyWeight: 80,
					bodyWeightUnit: "kg",
				}),
			);

			await vi.waitFor(() => {
				expect(result.current.current.data).toEqual(filled);
				expect(result.current.detail.data).toEqual(filled);
			});
		});

		it("doesn't wait for the workout before the save is done", async () => {
			const { api, result, act } = await renderWorkout();
			api.answer(CURRENT, holdAnswer());
			api.answer(DETAIL, holdAnswer());

			await act(() =>
				result.current.save.mutateAsync({
					bodyWeight: 80,
					bodyWeightUnit: "kg",
				}),
			);

			await vi.waitFor(() => expect(result.current.save.isSuccess).toBe(true));
		});

		it.each([
			{ change: "another setting", input: { theme: "dark" as const } },
			{
				change: "a cleared body weight",
				input: { bodyWeight: null, bodyWeightUnit: null },
			},
		])("doesn't load it again after $change", async ({ input }) => {
			const { api, result, act } = await renderWorkout();
			const before = api.calls().length;

			await act(() => result.current.save.mutateAsync(input));

			expect(
				api
					.calls()
					.slice(before)
					.map(({ pathname }) => pathname),
			).toEqual([PROFILE]);
		});

		it("keeps the workout as it was when the save fails", async () => {
			const { api, result, act } = await renderWorkout();
			api.answer(PROFILE, failWith());

			await act(() =>
				expect(
					result.current.save.mutateAsync({
						bodyWeight: 80,
						bodyWeightUnit: "kg",
					}),
				).rejects.toThrow(),
			);

			expect(result.current.current.data).toEqual(blank);
			expect(api.calls(DETAIL)).toHaveLength(1);
		});
	});
});
