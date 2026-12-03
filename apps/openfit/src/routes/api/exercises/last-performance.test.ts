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
	inArray: vi.fn((left, right) => ({ type: "inArray", left, right })),
	isNotNull: vi.fn((value) => ({ type: "isNotNull", value })),
	ne: vi.fn((left, right) => ({ type: "ne", left, right })),
	schema: {
		workoutSets: {
			exerciseId: "workout_sets.exercise_id",
			order: "workout_sets.order",
			type: "workout_sets.type",
			reps: "workout_sets.reps",
			weight: "workout_sets.weight",
			completed: "workout_sets.completed",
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
	inArray: mocks.inArray,
	isNotNull: mocks.isNotNull,
	ne: mocks.ne,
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

import LastPerformanceRoute from "@/routes/api/exercises/last-performance";

const handlers = LastPerformanceRoute.options.server?.handlers as {
	GET: (args: { request: Request }) => Promise<Response>;
};

describe("GET /api/exercises/last-performance", () => {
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
			request: new Request(
				"http://localhost/api/exercises/last-performance?exerciseIds=ex_1",
			),
		});

		expect(response.status).toBe(401);
		expect(mocks.select).not.toHaveBeenCalled();
	});

	it("returns 401 when requireAuth throws a non-Response error", async () => {
		mocks.requireAuth.mockRejectedValue(new Error("auth failed"));

		const response = await handlers.GET({
			request: new Request(
				"http://localhost/api/exercises/last-performance?exerciseIds=ex_1",
			),
		});

		expect(response.status).toBe(401);
		await expect(response.json()).resolves.toEqual({ error: "Unauthorized" });
	});

	it("returns an empty object without querying when exerciseIds is omitted or blank", async () => {
		const response = await handlers.GET({
			request: new Request("http://localhost/api/exercises/last-performance"),
		});

		expect(response.status).toBe(200);
		await expect(response.json()).resolves.toEqual({});
		expect(mocks.select).not.toHaveBeenCalled();
	});

	it("returns 400 when more than 50 unique exerciseIds are requested", async () => {
		const ids = Array.from({ length: 51 }, (_, index) => `ex_${index}`).join(
			",",
		);
		const response = await handlers.GET({
			request: new Request(
				`http://localhost/api/exercises/last-performance?exerciseIds=${ids}`,
			),
		});

		expect(response.status).toBe(400);
		await expect(response.json()).resolves.toEqual(
			expect.objectContaining({ error: "Invalid query parameters" }),
		);
		expect(mocks.select).not.toHaveBeenCalled();
	});

	it("returns only the most recent completed session per exercise and applies excludeSessionId", async () => {
		mocks.orderBy.mockResolvedValue([
			{
				exerciseId: "ex_1",
				order: 0,
				type: "NORMAL",
				reps: 8,
				weight: 185,
				weightUnitName: "lbs",
				repetitionUnitName: "Reps",
				sessionId: "sess_newest",
				sessionName: "Push Day",
				sessionStartTime: new Date("2026-04-12T10:00:00.000Z"),
			},
			{
				exerciseId: "ex_1",
				order: 1,
				type: "NORMAL",
				reps: 7,
				weight: 185,
				weightUnitName: null,
				repetitionUnitName: null,
				sessionId: "sess_newest",
				sessionName: "Push Day",
				sessionStartTime: new Date("2026-04-12T10:00:00.000Z"),
			},
			{
				exerciseId: "ex_1",
				order: 0,
				type: "NORMAL",
				reps: 10,
				weight: 175,
				weightUnitName: "lbs",
				repetitionUnitName: "Reps",
				sessionId: "sess_older",
				sessionName: "Older Push Day",
				sessionStartTime: new Date("2026-04-05T10:00:00.000Z"),
			},
			{
				exerciseId: "ex_2",
				order: 0,
				type: "NORMAL",
				reps: 12,
				weight: 0,
				weightUnitName: null,
				repetitionUnitName: "Seconds",
				sessionId: "sess_other",
				sessionName: "Core",
				sessionStartTime: "2026-04-09T10:00:00.000Z",
			},
		]);

		const response = await handlers.GET({
			request: new Request(
				"http://localhost/api/exercises/last-performance?exerciseIds=ex_1,ex_2,ex_1&excludeSessionId=sess_current",
			),
		});

		expect(response.status).toBe(200);
		await expect(response.json()).resolves.toEqual({
			ex_1: {
				sessionId: "sess_newest",
				sessionName: "Push Day",
				date: "2026-04-12T10:00:00.000Z",
				sets: [
					{
						order: 0,
						type: "NORMAL",
						reps: 8,
						weight: 185,
						weightUnit: "lbs",
						repetitionUnit: "Reps",
					},
					{
						order: 1,
						type: "NORMAL",
						reps: 7,
						weight: 185,
						weightUnit: "",
						repetitionUnit: "",
					},
				],
			},
			ex_2: {
				sessionId: "sess_other",
				sessionName: "Core",
				date: "2026-04-09T10:00:00.000Z",
				sets: [
					{
						order: 0,
						type: "NORMAL",
						reps: 12,
						weight: 0,
						weightUnit: "",
						repetitionUnit: "Seconds",
					},
				],
			},
		});

		expect(mocks.inArray).toHaveBeenCalledWith(
			mocks.schema.workoutSets.exerciseId,
			["ex_1", "ex_2"],
		);
		expect(mocks.ne).toHaveBeenCalledWith(
			mocks.schema.workoutSessions.id,
			"sess_current",
		);
	});

	it("omits ne filter when excludeSessionId is not provided", async () => {
		mocks.orderBy.mockResolvedValue([]);

		const response = await handlers.GET({
			request: new Request(
				"http://localhost/api/exercises/last-performance?exerciseIds=ex_1",
			),
		});

		expect(response.status).toBe(200);
		await expect(response.json()).resolves.toEqual({});
		expect(mocks.ne).not.toHaveBeenCalled();
	});

	it("returns 500 on unexpected errors", async () => {
		mocks.orderBy.mockRejectedValue(new Error("db down"));

		const response = await handlers.GET({
			request: new Request(
				"http://localhost/api/exercises/last-performance?exerciseIds=ex_1",
			),
		});

		expect(response.status).toBe(500);
		await expect(response.json()).resolves.toEqual({
			error: "Failed to fetch last performance",
		});
	});
});
