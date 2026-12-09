import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	requireAuth: vi.fn(),
	select: vi.fn(),
	from: vi.fn(),
	innerJoin: vi.fn(),
	leftJoin: vi.fn(),
	where: vi.fn(),
	orderBy: vi.fn(),
	and: vi.fn((...conditions) => ({ type: "and", conditions })),
	asc: vi.fn((value) => ({ type: "asc", value })),
	desc: vi.fn((value) => ({ type: "desc", value })),
	eq: vi.fn((left, right) => ({ type: "eq", left, right })),
	isNotNull: vi.fn((value) => ({ type: "isNotNull", value })),
	schema: {
		workoutSets: {
			id: "workout_sets.id",
			type: "workout_sets.type",
			reps: "workout_sets.reps",
			weight: "workout_sets.weight",
			completed: "workout_sets.completed",
			order: "workout_sets.order",
			exerciseId: "workout_sets.exercise_id",
			userId: "workout_sets.user_id",
			setGroupId: "workout_sets.set_group_id",
			weightUnitId: "workout_sets.weight_unit_id",
			repetitionUnitId: "workout_sets.repetition_unit_id",
		},
		workoutSetGroups: {
			id: "workout_set_groups.id",
			sessionId: "workout_set_groups.session_id",
			order: "workout_set_groups.order",
		},
		workoutSessions: {
			id: "workout_sessions.id",
			name: "workout_sessions.name",
			startTime: "workout_sessions.start_time",
			endTime: "workout_sessions.end_time",
			userId: "workout_sessions.user_id",
		},
		weightUnits: {
			id: "weight_units.id",
			name: "weight_units.name",
		},
		repetitionUnits: {
			id: "repetition_units.id",
			name: "repetition_units.name",
		},
	},
}));

vi.mock("drizzle-orm", () => ({
	and: mocks.and,
	asc: mocks.asc,
	desc: mocks.desc,
	eq: mocks.eq,
	isNotNull: mocks.isNotNull,
}));

vi.mock("@/db", () => ({
	db: {
		select: mocks.select,
	},
}));

vi.mock("@/db/schema", () => ({
	schema: mocks.schema,
}));

vi.mock("@/lib/auth-middleware", () => ({
	requireAuth: mocks.requireAuth,
}));

import ExerciseHistoryRoute from "@/routes/api/exercises.$id.history";

const handlers = ExerciseHistoryRoute.options.server?.handlers as {
	GET: (args: {
		request: Request;
		params: Record<string, string>;
	}) => Promise<Response>;
};

describe("GET /api/exercises/$id/history", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.requireAuth.mockResolvedValue({ user: { id: "user_123" } });

		const chain = {
			from: mocks.from,
			innerJoin: mocks.innerJoin,
			leftJoin: mocks.leftJoin,
			where: mocks.where,
			orderBy: mocks.orderBy,
		};
		mocks.select.mockReturnValue(chain);
		mocks.from.mockReturnValue(chain);
		mocks.innerJoin.mockReturnValue(chain);
		mocks.leftJoin.mockReturnValue(chain);
		mocks.where.mockReturnValue(chain);
		mocks.orderBy.mockResolvedValue([]);
	});

	it("returns auth response when requireAuth throws a Response", async () => {
		mocks.requireAuth.mockRejectedValue(
			Response.json({ error: "Unauthorized" }, { status: 401 }),
		);

		const response = await handlers.GET({
			request: new Request("http://localhost/api/exercises/ex_1/history"),
			params: { id: "ex_1" },
		});

		expect(response.status).toBe(401);
		expect(mocks.select).not.toHaveBeenCalled();
	});

	it("returns 401 when requireAuth throws a non-Response error", async () => {
		mocks.requireAuth.mockRejectedValue(new Error("boom"));

		const response = await handlers.GET({
			request: new Request("http://localhost/api/exercises/ex_1/history"),
			params: { id: "ex_1" },
		});

		expect(response.status).toBe(401);
		await expect(response.json()).resolves.toEqual({ error: "Unauthorized" });
	});

	it("returns empty history and null personal bests when no completed sets exist", async () => {
		const response = await handlers.GET({
			request: new Request("http://localhost/api/exercises/ex_1/history"),
			params: { id: "ex_1" },
		});

		expect(response.status).toBe(200);
		await expect(response.json()).resolves.toEqual({
			exerciseId: "ex_1",
			personalBests: {
				maxWeight: null,
				bestE1rm: null,
				bestSetVolume: null,
				totalSessions: 0,
			},
			sessions: [],
		});
	});

	it("groups completed sets by session, computes personal bests across all sessions, and caps returned sessions at 20", async () => {
		// Create 22 sessions where the oldest session (index 21) holds the all-time max weight & best set volume
		const rows = Array.from({ length: 22 }, (_, index) => {
			const day = 25 - index; // newest first: Apr 25 down to Apr 4
			const startTime = new Date(Date.UTC(2026, 3, day, 10, 0, 0));
			const isOldest = index === 21;
			return {
				id: `set_${index}`,
				type: "NORMAL",
				reps: isOldest ? 10 : 5,
				weight: isOldest ? 250 : 185,
				completed: true,
				weightUnitName: "lbs",
				repetitionUnitName: "Reps",
				sessionId: `session_${index}`,
				sessionName: `Workout ${index}`,
				sessionStartTime: startTime,
			};
		});

		// Add a second set to the newest session with null unit names to test fallback
		rows.splice(1, 0, {
			id: "set_0_b",
			type: "DROPSET",
			reps: 12,
			weight: 135,
			completed: true,
			weightUnitName: null as unknown as string,
			repetitionUnitName: null as unknown as string,
			sessionId: "session_0",
			sessionName: "Workout 0",
			sessionStartTime: "2026-04-25T10:00:00.000Z" as unknown as Date,
		});

		mocks.orderBy.mockResolvedValue(rows);

		const response = await handlers.GET({
			request: new Request("http://localhost/api/exercises/ex_1/history"),
			params: { id: "ex_1" },
		});

		expect(response.status).toBe(200);
		const body = await response.json();

		expect(body.exerciseId).toBe("ex_1");
		expect(body.personalBests).toEqual({
			maxWeight: {
				value: 250,
				unit: "lbs",
				date: "2026-04-04T10:00:00.000Z",
				sessionId: "session_21",
			},
			bestE1rm: {
				value: 333.3,
				unit: "lbs",
				date: "2026-04-04T10:00:00.000Z",
				sessionId: "session_21",
			},
			bestSetVolume: {
				value: 2500,
				unit: "lbs",
				date: "2026-04-04T10:00:00.000Z",
				sessionId: "session_21",
			},
			totalSessions: 22,
		});
		expect(body.sessions).toHaveLength(20);
		expect(body.sessions[0]).toEqual({
			sessionId: "session_0",
			sessionName: "Workout 0",
			date: "2026-04-25T10:00:00.000Z",
			sets: [
				{
					id: "set_0",
					type: "NORMAL",
					reps: 5,
					weight: 185,
					weightUnit: "lbs",
					repetitionUnit: "Reps",
					completed: true,
				},
				{
					id: "set_0_b",
					type: "DROPSET",
					reps: 12,
					weight: 135,
					weightUnit: "",
					repetitionUnit: "",
					completed: true,
				},
			],
			bestWeight: 185,
			bestE1rm: 215.8,
			totalVolume: 185 * 5 + 135 * 12,
		});
	});

	it("returns null weighted personal bests for bodyweight-only completed sets", async () => {
		mocks.orderBy.mockResolvedValue([
			{
				id: "set_bw",
				type: "NORMAL",
				reps: 15,
				weight: 0,
				completed: true,
				weightUnitName: "Body Weight",
				repetitionUnitName: "Repetitions",
				sessionId: "session_bw",
				sessionName: "Calisthenics",
				sessionStartTime: new Date("2026-04-10T10:00:00.000Z"),
			},
		]);

		const response = await handlers.GET({
			request: new Request("http://localhost/api/exercises/ex_bw/history"),
			params: { id: "ex_bw" },
		});

		expect(response.status).toBe(200);
		await expect(response.json()).resolves.toEqual({
			exerciseId: "ex_bw",
			personalBests: {
				maxWeight: null,
				bestE1rm: null,
				bestSetVolume: null,
				totalSessions: 1,
			},
			sessions: [
				{
					sessionId: "session_bw",
					sessionName: "Calisthenics",
					date: "2026-04-10T10:00:00.000Z",
					sets: [
						{
							id: "set_bw",
							type: "NORMAL",
							reps: 15,
							weight: 0,
							weightUnit: "Body Weight",
							repetitionUnit: "Repetitions",
							completed: true,
						},
					],
					bestWeight: 0,
					bestE1rm: 0,
					totalVolume: 0,
				},
			],
		});
	});

	it("returns 500 when the query throws an unexpected error and forwards Response errors", async () => {
		mocks.orderBy.mockRejectedValueOnce(new Error("db failed"));
		const errorResponse = await handlers.GET({
			request: new Request("http://localhost/api/exercises/ex_1/history"),
			params: { id: "ex_1" },
		});
		expect(errorResponse.status).toBe(500);
		await expect(errorResponse.json()).resolves.toEqual({
			error: "Failed to fetch exercise history",
		});

		mocks.orderBy.mockRejectedValueOnce(
			Response.json({ error: "Custom" }, { status: 418 }),
		);
		const forwardedResponse = await handlers.GET({
			request: new Request("http://localhost/api/exercises/ex_1/history"),
			params: { id: "ex_1" },
		});
		expect(forwardedResponse.status).toBe(418);
	});
});
