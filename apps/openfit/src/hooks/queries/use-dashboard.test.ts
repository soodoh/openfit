import { afterEach, assert, describe, expect, it, vi } from "vitest";
import { renderHook } from "vitest-browser-react";
import { queryKeys } from "@/lib/query-keys";
import type {
	DashboardAnalytics,
	DashboardRecentSession,
	DashboardStats,
	TodayWorkout,
} from "@/lib/types";
import { mockJsonError, mockJsonSuccess } from "@/test/fetch";
import { createTestQueryWrapper } from "@/test/query-client";
import {
	useDashboardAnalytics,
	useDashboardStats,
	useRecentSessions,
	useTodayWorkouts,
} from "./use-dashboard";

const originalFetch = globalThis.fetch;

type FetchMock = {
	mock: {
		calls: unknown[][];
	};
};

function getFetchRequest(fetchMock: FetchMock, callIndex = 0) {
	const [input] = fetchMock.mock.calls[callIndex] ?? [];

	assert(typeof input === "string", "fetch input should be a URL string");

	return new URL(input, "http://localhost");
}

describe("use-dashboard queries", () => {
	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
		expect(globalThis.fetch).toBe(originalFetch);
	});

	it("fetches dashboard stats and caches by dashboard stats query key", async () => {
		const stats = {
			totalSessions: 24,
			totalRoutines: 6,
			thisWeekSessions: 3,
			currentStreak: 4,
		} satisfies DashboardStats;
		const fetchMock = mockJsonSuccess(stats);
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper();

		const { result } = await renderHook(() => useDashboardStats(), { wrapper });

		await vi.waitFor(() => {
			expect(result.current.isSuccess).toBe(true);
		});

		expect(result.current.data).toEqual(stats);
		expect(getFetchRequest(fetchMock).pathname).toBe("/api/dashboard/stats");
		expect(queryClient.getQueryData(queryKeys.dashboard.stats())).toEqual(
			stats,
		);
	});

	it("fetches recent sessions from the recent sessions dashboard endpoint", async () => {
		const sessions = [
			{
				id: "session-1",
				name: "Push Day",
				startTime: "2026-02-01T10:00:00.000Z",
				endTime: null,
				impression: 4,
				setGroups: [
					{
						id: "set-group-1",
						type: "NORMAL",
						order: 1,
						sets: [
							{
								id: "set-1",
								exerciseId: "exercise-1",
								exercise: {
									id: "exercise-1",
									name: "Bench Press",
									imageUrl: "/bench.png",
								},
							},
						],
					},
				],
			},
		] satisfies DashboardRecentSession[];
		const fetchMock = mockJsonSuccess(sessions);
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper();

		const { result } = await renderHook(() => useRecentSessions(), { wrapper });

		await vi.waitFor(() => {
			expect(result.current.isSuccess).toBe(true);
		});

		expect(result.current.data).toEqual(sessions);
		expect(getFetchRequest(fetchMock).pathname).toBe(
			"/api/dashboard/recent-sessions",
		);
		expect(
			queryClient.getQueryData(queryKeys.dashboard.recentSessions()),
		).toEqual(sessions);
	});

	it("surfaces server errors when dashboard stats cannot be fetched", async () => {
		const fetchMock = mockJsonError("Stats unavailable", { status: 500 });
		vi.stubGlobal("fetch", fetchMock);
		const { wrapper } = createTestQueryWrapper();

		const { result } = await renderHook(() => useDashboardStats(), { wrapper });

		await vi.waitFor(() => {
			expect(result.current.isError).toBe(true);
		});

		expect(result.current.error).toBeInstanceOf(Error);
		expect((result.current.error as Error).message).toBe("Stats unavailable");
		expect(getFetchRequest(fetchMock).pathname).toBe("/api/dashboard/stats");
	});

	it("fetches today's scheduled workouts with explicit weekday and caches by weekday key", async () => {
		const workouts = [
			{
				id: "day-1",
				routineId: "routine-1",
				routineName: "PPL",
				description: "Push Day",
				weekdays: [1, 4],
				exerciseCount: 4,
				setCount: 12,
			},
		] satisfies TodayWorkout[];
		const fetchMock = mockJsonSuccess(workouts);
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper();

		const { result } = await renderHook(() => useTodayWorkouts(4), { wrapper });

		await vi.waitFor(() => {
			expect(result.current.isSuccess).toBe(true);
		});

		expect(result.current.data).toEqual(workouts);
		const requestUrl = getFetchRequest(fetchMock);
		expect(requestUrl.pathname).toBe("/api/dashboard/today-workouts");
		expect(requestUrl.searchParams.get("weekday")).toBe("4");
		expect(
			queryClient.getQueryData(queryKeys.dashboard.todayWorkouts(4)),
		).toEqual(workouts);
	});

	it("defaults today workouts weekday to local day when omitted", async () => {
		const expectedDay = new Date().getDay();
		const fetchMock = mockJsonSuccess([] satisfies TodayWorkout[]);
		vi.stubGlobal("fetch", fetchMock);
		const { wrapper } = createTestQueryWrapper();

		const { result } = await renderHook(() => useTodayWorkouts(), { wrapper });

		await vi.waitFor(() => {
			expect(result.current.isSuccess).toBe(true);
		});

		const requestUrl = getFetchRequest(fetchMock);
		expect(requestUrl.pathname).toBe("/api/dashboard/today-workouts");
		expect(requestUrl.searchParams.get("weekday")).toBe(String(expectedDay));
	});

	it("surfaces server errors when today workouts cannot be fetched", async () => {
		const fetchMock = mockJsonError("Schedule unavailable", { status: 500 });
		vi.stubGlobal("fetch", fetchMock);
		const { wrapper } = createTestQueryWrapper();

		const { result } = await renderHook(() => useTodayWorkouts(2), { wrapper });

		await vi.waitFor(() => {
			expect(result.current.isError).toBe(true);
		});

		expect(result.current.error).toBeInstanceOf(Error);
		expect((result.current.error as Error).message).toBe(
			"Schedule unavailable",
		);
	});

	it("fetches dashboard analytics and caches by analytics query key", async () => {
		const analytics = {
			weeklyVolume: [
				{
					weekStart: "2026-04-06",
					label: "Apr 6",
					sessions: 2,
					sets: 18,
					volume: 12400,
				},
			],
			muscleGroupDistribution: [
				{
					muscleGroupId: "mg-1",
					name: "chest",
					sets: 12,
					percentage: 60,
				},
			],
			personalRecords: [
				{
					exerciseId: "ex-1",
					exerciseName: "Bench Press",
					unit: "lb",
					loadType: "external",
					heaviestWeight: {
						value: 225,
						date: "2026-04-07T10:00:00.000Z",
						sessionId: "session-1",
					},
					estimated1RM: {
						value: 262.5,
						date: "2026-04-07T10:00:00.000Z",
						sessionId: "session-1",
					},
					setVolume: {
						value: 1125,
						date: "2026-04-07T10:00:00.000Z",
						sessionId: "session-1",
					},
				},
			],
			sessionPrCounts: { "session-1": 1 },
			primaryWeightUnit: "lb",
			totalVolume30d: 45200,
		} satisfies DashboardAnalytics;
		const fetchMock = mockJsonSuccess(analytics);
		vi.stubGlobal("fetch", fetchMock);
		const { queryClient, wrapper } = createTestQueryWrapper();

		const { result } = await renderHook(() => useDashboardAnalytics(), {
			wrapper,
		});

		await vi.waitFor(() => {
			expect(result.current.isSuccess).toBe(true);
		});

		expect(result.current.data).toEqual(analytics);
		expect(getFetchRequest(fetchMock).pathname).toBe(
			"/api/dashboard/analytics",
		);
		expect(queryClient.getQueryData(queryKeys.dashboard.analytics())).toEqual(
			analytics,
		);
	});

	it("surfaces server errors when dashboard analytics cannot be fetched", async () => {
		const fetchMock = mockJsonError("Analytics unavailable", { status: 500 });
		vi.stubGlobal("fetch", fetchMock);
		const { wrapper } = createTestQueryWrapper();

		const { result } = await renderHook(() => useDashboardAnalytics(), {
			wrapper,
		});

		await vi.waitFor(() => {
			expect(result.current.isError).toBe(true);
		});

		expect(result.current.error).toBeInstanceOf(Error);
		expect((result.current.error as Error).message).toBe(
			"Analytics unavailable",
		);
		expect(getFetchRequest(fetchMock).pathname).toBe(
			"/api/dashboard/analytics",
		);
	});
});
