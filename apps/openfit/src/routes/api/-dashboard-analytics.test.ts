import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	requireAuth: vi.fn(),
	findManyWorkoutSessions: vi.fn(),
	and: vi.fn((...conditions) => ({ type: "and", conditions })),
	asc: vi.fn((value) => ({ type: "asc", value })),
	eq: vi.fn((left, right) => ({ type: "eq", left, right })),
	isNotNull: vi.fn((value) => ({ type: "isNotNull", value })),
	schema: {
		workoutSessions: {
			userId: "workout_sessions.user_id",
			endTime: "workout_sessions.end_time",
			startTime: "workout_sessions.start_time",
		},
		workoutSetGroups: {
			order: "workout_set_groups.order",
		},
		workoutSets: {
			completed: "workout_sets.completed",
			order: "workout_sets.order",
		},
	},
}));

vi.mock("drizzle-orm", () => ({
	and: mocks.and,
	asc: mocks.asc,
	eq: mocks.eq,
	isNotNull: mocks.isNotNull,
}));

vi.mock("@/db", () => ({
	db: {
		query: {
			workoutSessions: {
				findMany: mocks.findManyWorkoutSessions,
			},
		},
	},
}));

vi.mock("@/db/schema", () => ({
	schema: mocks.schema,
}));

vi.mock("@/lib/auth-middleware", () => ({
	requireAuth: mocks.requireAuth,
}));

import DashboardAnalyticsRoute from "@/routes/api/dashboard/analytics";

const handlers = DashboardAnalyticsRoute.options.server?.handlers as {
	GET: (args: { request: Request }) => Promise<Response>;
};

describe("GET /api/dashboard/analytics", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		vi.useFakeTimers();
		vi.setSystemTime(new Date("2026-04-08T12:00:00.000Z"));
		mocks.requireAuth.mockResolvedValue({ user: { id: "user_123" } });
		mocks.findManyWorkoutSessions.mockResolvedValue([]);
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it("returns the auth response when authentication throws a Response", async () => {
		mocks.requireAuth.mockRejectedValueOnce(
			Response.json({ error: "Unauthorized" }, { status: 401 }),
		);

		const response = await handlers.GET({
			request: new Request("http://localhost/api/dashboard/analytics"),
		});

		expect(response.status).toBe(401);
		await expect(response.json()).resolves.toEqual({ error: "Unauthorized" });
		expect(mocks.findManyWorkoutSessions).not.toHaveBeenCalled();
	});

	it("falls back to a generic 401 when authentication throws unexpectedly", async () => {
		mocks.requireAuth.mockRejectedValueOnce(new Error("boom"));

		const response = await handlers.GET({
			request: new Request("http://localhost/api/dashboard/analytics"),
		});

		expect(response.status).toBe(401);
		await expect(response.json()).resolves.toEqual({ error: "Unauthorized" });
		expect(mocks.findManyWorkoutSessions).not.toHaveBeenCalled();
	});

	it("queries completed user sessions and returns computed dashboard analytics", async () => {
		mocks.findManyWorkoutSessions.mockResolvedValueOnce([
			{
				id: "session_1",
				startTime: new Date("2026-03-30T10:00:00.000Z"),
				endTime: new Date("2026-03-30T11:00:00.000Z"),
				setGroups: [
					{
						sets: [
							{
								exerciseId: "ex_1",
								reps: 5,
								weight: 185,
								completed: true,
								weightUnit: { name: "lbs" },
								exercise: {
									id: "ex_1",
									name: "Bench Press",
									primaryMuscles: [
										{ muscleGroup: { id: "mg_1", name: "chest" } },
									],
								},
							},
						],
					},
				],
			},
			{
				id: "session_2",
				startTime: new Date("2026-04-07T10:00:00.000Z"),
				endTime: new Date("2026-04-07T11:00:00.000Z"),
				setGroups: [
					{
						sets: [
							{
								exerciseId: "ex_1",
								reps: 5,
								weight: 205,
								completed: true,
								weightUnit: { name: "lbs" },
								exercise: {
									id: "ex_1",
									name: "Bench Press",
									primaryMuscles: [
										{ muscleGroup: { id: "mg_1", name: "chest" } },
									],
								},
							},
						],
					},
				],
			},
		]);

		const response = await handlers.GET({
			request: new Request("http://localhost/api/dashboard/analytics"),
		});

		expect(response.status).toBe(200);
		const body = await response.json();
		expect(body.weeklyVolume).toHaveLength(8);
		expect(body.weeklyVolume[7]).toEqual({
			weekStart: "2026-04-06",
			label: "Apr 6",
			sessions: 1,
			sets: 1,
			volume: 1025,
		});
		expect(body.muscleGroupDistribution).toEqual([
			{
				muscleGroupId: "mg_1",
				name: "chest",
				sets: 2,
				percentage: 100,
			},
		]);
		expect(body.personalRecords).toEqual([
			{
				exerciseId: "ex_1",
				exerciseName: "Bench Press",
				maxWeight: 205,
				bestE1rm: 239.2,
				unit: "lbs",
				date: "2026-04-07T10:00:00.000Z",
				sessionId: "session_2",
			},
		]);
		expect(body.sessionPrCounts).toEqual({ session_2: 1 });
		expect(body.primaryWeightUnit).toBe("lbs");
		expect(body.totalVolume30d).toBe(1950);

		expect(mocks.findManyWorkoutSessions).toHaveBeenCalledWith({
			where: {
				type: "and",
				conditions: [
					{
						type: "eq",
						left: mocks.schema.workoutSessions.userId,
						right: "user_123",
					},
					{
						type: "isNotNull",
						value: mocks.schema.workoutSessions.endTime,
					},
				],
			},
			orderBy: [{ type: "asc", value: mocks.schema.workoutSessions.startTime }],
			with: {
				setGroups: {
					orderBy: [mocks.schema.workoutSetGroups.order],
					with: {
						sets: {
							where: {
								type: "eq",
								left: mocks.schema.workoutSets.completed,
								right: true,
							},
							orderBy: [mocks.schema.workoutSets.order],
							with: {
								weightUnit: true,
								exercise: {
									with: {
										primaryMuscles: {
											with: {
												muscleGroup: true,
											},
										},
									},
								},
							},
						},
					},
				},
			},
		});
	});

	it("rethrows a Response error from the query layer", async () => {
		mocks.findManyWorkoutSessions.mockRejectedValueOnce(
			Response.json({ error: "Custom error" }, { status: 503 }),
		);

		const response = await handlers.GET({
			request: new Request("http://localhost/api/dashboard/analytics"),
		});

		expect(response.status).toBe(503);
		await expect(response.json()).resolves.toEqual({ error: "Custom error" });
	});

	it("returns 500 when fetching analytics fails unexpectedly", async () => {
		mocks.findManyWorkoutSessions.mockRejectedValueOnce(
			new Error("database error"),
		);

		const response = await handlers.GET({
			request: new Request("http://localhost/api/dashboard/analytics"),
		});

		expect(response.status).toBe(500);
		await expect(response.json()).resolves.toEqual({
			error: "Failed to fetch dashboard analytics",
		});
	});
});
