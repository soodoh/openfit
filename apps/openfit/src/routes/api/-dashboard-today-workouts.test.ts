import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	requireAuth: vi.fn(),
	select: vi.fn(),
	from: vi.fn(),
	innerJoin: vi.fn(),
	where: vi.fn(),
	findManyRoutineDays: vi.fn(),
	and: vi.fn((...conditions) => ({ type: "and", conditions })),
	asc: vi.fn((value) => ({ type: "asc", value })),
	eq: vi.fn((left, right) => ({ type: "eq", left, right })),
	inArray: vi.fn((left, right) => ({ type: "inArray", left, right })),
	schema: {
		routineDayWeekdays: {
			routineDayId: "routine_day_weekdays.routine_day_id",
			weekday: "routine_day_weekdays.weekday",
		},
		routineDays: {
			id: "routine_days.id",
			userId: "routine_days.user_id",
			createdAt: "routine_days.created_at",
		},
	},
}));

vi.mock("drizzle-orm", () => ({
	and: mocks.and,
	asc: mocks.asc,
	eq: mocks.eq,
	inArray: mocks.inArray,
}));

vi.mock("@/db", () => ({
	db: {
		select: mocks.select,
		query: {
			routineDays: {
				findMany: mocks.findManyRoutineDays,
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

import TodayWorkoutsRoute from "@/routes/api/dashboard/today-workouts";

const handlers = TodayWorkoutsRoute.options.server?.handlers as {
	GET: (args: { request: Request }) => Promise<Response>;
};

describe("GET /api/dashboard/today-workouts", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.requireAuth.mockResolvedValue({ user: { id: "user_123" } });
		mocks.select.mockReturnValue({ from: mocks.from });
		mocks.from.mockReturnValue({ innerJoin: mocks.innerJoin });
		mocks.innerJoin.mockReturnValue({ where: mocks.where });
		mocks.where.mockResolvedValue([]);
		mocks.findManyRoutineDays.mockResolvedValue([]);
	});

	it("returns the auth response when authentication throws a Response", async () => {
		mocks.requireAuth.mockRejectedValueOnce(
			Response.json({ error: "Unauthorized" }, { status: 401 }),
		);

		const response = await handlers.GET({
			request: new Request("http://localhost/api/dashboard/today-workouts"),
		});

		expect(response.status).toBe(401);
		await expect(response.json()).resolves.toEqual({ error: "Unauthorized" });
		expect(mocks.select).not.toHaveBeenCalled();
	});

	it("falls back to a generic 401 when authentication throws unexpectedly", async () => {
		mocks.requireAuth.mockRejectedValueOnce(new Error("boom"));

		const response = await handlers.GET({
			request: new Request("http://localhost/api/dashboard/today-workouts"),
		});

		expect(response.status).toBe(401);
		await expect(response.json()).resolves.toEqual({ error: "Unauthorized" });
		expect(mocks.select).not.toHaveBeenCalled();
	});

	it("returns 400 when weekday query param is out of range", async () => {
		const response = await handlers.GET({
			request: new Request(
				"http://localhost/api/dashboard/today-workouts?weekday=7",
			),
		});

		expect(response.status).toBe(400);
		await expect(response.json()).resolves.toMatchObject({
			error: "Invalid query parameters",
		});
		expect(mocks.select).not.toHaveBeenCalled();
	});

	it("returns an empty array when no routine days match the weekday", async () => {
		const response = await handlers.GET({
			request: new Request(
				"http://localhost/api/dashboard/today-workouts?weekday=2",
			),
		});

		expect(response.status).toBe(200);
		await expect(response.json()).resolves.toEqual([]);
		expect(mocks.findManyRoutineDays).not.toHaveBeenCalled();
	});

	it("returns scheduled routine days with deduplicated ids, exercise counts, and set counts", async () => {
		mocks.where.mockResolvedValueOnce([
			{ routineDayId: "day_1" },
			{ routineDayId: "day_1" },
			{ routineDayId: "day_2" },
		]);
		mocks.findManyRoutineDays.mockResolvedValueOnce([
			{
				id: "day_1",
				routineId: "routine_1",
				description: "Push Day",
				routine: { id: "routine_1", name: "PPL Split" },
				weekdays: [{ weekday: 5 }, { weekday: 1 }],
				setGroups: [
					{
						id: "sg_1",
						sets: [
							{ id: "s_1", exerciseId: "ex_1" },
							{ id: "s_2", exerciseId: "ex_1" },
						],
					},
					{
						id: "sg_2",
						sets: [
							{ id: "s_3", exerciseId: "ex_2" },
							{ id: "s_4", exerciseId: "ex_3" },
						],
					},
				],
			},
			{
				id: "day_2",
				routineId: "routine_2",
				description: "Mobility",
				routine: null,
				weekdays: [{ weekday: 1 }],
				setGroups: [],
			},
		]);

		const response = await handlers.GET({
			request: new Request(
				"http://localhost/api/dashboard/today-workouts?weekday=1",
			),
		});

		expect(response.status).toBe(200);
		await expect(response.json()).resolves.toEqual([
			{
				id: "day_1",
				routineId: "routine_1",
				routineName: "PPL Split",
				description: "Push Day",
				weekdays: [1, 5],
				exerciseCount: 3,
				setCount: 4,
			},
			{
				id: "day_2",
				routineId: "routine_2",
				routineName: "",
				description: "Mobility",
				weekdays: [1],
				exerciseCount: 0,
				setCount: 0,
			},
		]);
		expect(mocks.inArray).toHaveBeenCalledWith(mocks.schema.routineDays.id, [
			"day_1",
			"day_2",
		]);
	});

	it("defaults to server local weekday when weekday param is omitted", async () => {
		const expectedDay = new Date().getDay();

		const response = await handlers.GET({
			request: new Request("http://localhost/api/dashboard/today-workouts"),
		});

		expect(response.status).toBe(200);
		expect(mocks.eq).toHaveBeenCalledWith(
			mocks.schema.routineDayWeekdays.weekday,
			expectedDay,
		);
	});

	it("returns 500 when querying the database fails", async () => {
		mocks.where.mockRejectedValueOnce(new Error("db failure"));

		const response = await handlers.GET({
			request: new Request(
				"http://localhost/api/dashboard/today-workouts?weekday=4",
			),
		});

		expect(response.status).toBe(500);
		await expect(response.json()).resolves.toEqual({
			error: "Failed to fetch today's scheduled workouts",
		});
	});
});
