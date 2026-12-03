import type { UseQueryResult } from "@tanstack/react-query";
import { useQuery } from "@tanstack/react-query";
import { queryKeys } from "@/lib/query-keys";
import { fetchJson } from "@/lib/request-helpers";
import type {
	DashboardAnalytics,
	DashboardRecentSession,
	DashboardStats,
	TodayWorkout,
} from "@/lib/types";

// Fetch dashboard stats
async function fetchDashboardStats(): Promise<DashboardStats> {
	const response = await fetch("/api/dashboard/stats");
	return fetchJson<DashboardStats>(response, "Failed to fetch dashboard stats");
}
// Fetch dashboard analytics
async function fetchDashboardAnalytics(): Promise<DashboardAnalytics> {
	const response = await fetch("/api/dashboard/analytics");
	return fetchJson<DashboardAnalytics>(
		response,
		"Failed to fetch dashboard analytics",
	);
}
// Fetch recent sessions
async function fetchRecentSessions(): Promise<DashboardRecentSession[]> {
	const response = await fetch("/api/dashboard/recent-sessions");
	return fetchJson<DashboardRecentSession[]>(
		response,
		"Failed to fetch recent sessions",
	);
}
// Fetch today's scheduled workouts
async function fetchTodayWorkouts(weekday: number): Promise<TodayWorkout[]> {
	const response = await fetch(
		`/api/dashboard/today-workouts?weekday=${weekday}`,
	);
	return fetchJson<TodayWorkout[]>(
		response,
		"Failed to fetch today's scheduled workouts",
	);
}
// Hook for dashboard stats
export function useDashboardStats(): UseQueryResult<DashboardStats> {
	return useQuery({
		queryKey: queryKeys.dashboard.stats(),
		queryFn: fetchDashboardStats,
	});
}
// Hook for dashboard analytics
export function useDashboardAnalytics(): UseQueryResult<DashboardAnalytics> {
	return useQuery({
		queryKey: queryKeys.dashboard.analytics(),
		queryFn: fetchDashboardAnalytics,
	});
}
// Hook for recent sessions
export function useRecentSessions(): UseQueryResult<DashboardRecentSession[]> {
	return useQuery({
		queryKey: queryKeys.dashboard.recentSessions(),
		queryFn: fetchRecentSessions,
	});
}
// Hook for today's scheduled workouts
export function useTodayWorkouts(
	weekday?: number,
): UseQueryResult<TodayWorkout[]> {
	const resolvedWeekday = weekday ?? new Date().getDay();
	return useQuery({
		queryKey: queryKeys.dashboard.todayWorkouts(resolvedWeekday),
		queryFn: () => fetchTodayWorkouts(resolvedWeekday),
	});
}
