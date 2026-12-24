import { eq } from "drizzle-orm";
import {
	afterAll,
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import { schema } from "@/db/schema";
import { whileTableIsMissing } from "@/test/test-db";
import {
	addExercise,
	addPlan,
	addRoutine,
	addRoutineDay,
	seedReferenceData,
} from "@/test/workout-seed";

const fixture = vi.hoisted(() => ({
	database: undefined as import("@/test/test-db").TestDatabase | undefined,
	getSession: vi.fn(),
}));

vi.mock("@/db", async () => {
	const { createTestDatabase } = await import("@/test/test-db");
	fixture.database = await createTestDatabase();
	return { db: fixture.database.db };
});

vi.mock("@/lib/auth", () => ({
	auth: { api: { getSession: fixture.getSession } },
}));

import TodayWorkoutsRoute from "@/routes/api/dashboard/today-workouts";

const handlers = TodayWorkoutsRoute.options.server?.handlers as {
	GET: (args: { request: Request }) => Promise<Response>;
};

function database() {
	if (!fixture.database) {
		throw new Error("test database was not created");
	}
	return fixture.database;
}

async function todayWorkouts(query = "") {
	const response = await handlers.GET({
		request: new Request(
			`http://localhost/api/dashboard/today-workouts${query}`,
		),
	});
	return { status: response.status, body: await response.json() };
}

const ids = (days: { id: string }[]) => days.map((day) => day.id);

describe("GET /api/dashboard/today-workouts", () => {
	beforeEach(async () => {
		vi.clearAllMocks();
		database().reset();
		await seedReferenceData(database().db);
		fixture.getSession.mockResolvedValue({ user: { id: "user_1" } });
	});

	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllEnvs();
	});

	afterAll(() => database().close());

	it("returns the auth response when nobody is signed in", async () => {
		fixture.getSession.mockResolvedValueOnce(null);

		await expect(todayWorkouts()).resolves.toEqual({
			status: 401,
			body: { error: "Unauthorized" },
		});
	});

	it("falls back to a generic 401 when authentication throws unexpectedly", async () => {
		fixture.getSession.mockRejectedValueOnce(new Error("boom"));

		await expect(todayWorkouts()).resolves.toEqual({
			status: 401,
			body: { error: "Unauthorized" },
		});
	});

	it("returns 400 when weekday query param is out of range", async () => {
		await expect(todayWorkouts("?weekday=7")).resolves.toMatchObject({
			status: 400,
			body: { error: "Invalid query parameters" },
		});
	});

	it("returns an empty array when no routine days match the weekday", async () => {
		await addRoutineDay(database().db, {
			id: "monday",
			userId: "user_1",
			weekdays: [1],
		});
		await addRoutineDay(database().db, {
			id: "someone_elses",
			userId: "user_2",
			weekdays: [2],
		});

		await expect(todayWorkouts("?weekday=2")).resolves.toEqual({
			status: 200,
			body: [],
		});
	});

	it("lists a day once when its weekday is saved twice", async () => {
		const { db } = database();
		await addRoutineDay(db, { id: "day_1", userId: "user_1", weekdays: [1] });
		await db
			.insert(schema.routineDayWeekdays)
			.values({ id: "day_1_again", routineDayId: "day_1", weekday: 1 });

		const { body } = await todayWorkouts("?weekday=1");

		expect(ids(body)).toEqual(["day_1"]);
	});

	it("returns scheduled routine days, oldest first, with exercise and set counts", async () => {
		const { db, sqlite } = database();
		await addExercise(db, { id: "ex_3", name: "ex_3" });
		await addRoutine(db, {
			id: "routine_1",
			userId: "user_1",
			name: "PPL Split",
		});
		await addRoutineDay(db, {
			id: "day_2",
			userId: "user_1",
			description: "Mobility",
			weekdays: [1],
		});
		await addRoutineDay(db, {
			id: "day_1",
			userId: "user_1",
			routineId: "routine_1",
			description: "Push Day",
			weekdays: [5, 1],
		});
		// day_2 is the older one, against the order of the ids.
		for (const [id, day] of [
			["day_1", 2],
			["day_2", 1],
		] as const) {
			await db
				.update(schema.routineDays)
				.set({ createdAt: new Date(Date.UTC(2026, 0, day)) })
				.where(eq(schema.routineDays.id, id));
		}
		await addPlan(db, { userId: "user_1", routineDayId: "day_1" }, [
			{
				order: 0,
				sets: [
					{ exerciseId: "ex_1", order: 0 },
					{ exerciseId: "ex_1", order: 1 },
				],
			},
			{
				order: 1,
				sets: [
					{ exerciseId: "ex_2", order: 0 },
					{ exerciseId: "ex_3", order: 1 },
				],
			},
		]);
		// Leaves day_2 without its routine, which the foreign key normally prevents.
		sqlite.exec(
			"pragma foreign_keys=off; delete from routines where id = 'day_2_routine'; pragma foreign_keys=on;",
		);

		await expect(todayWorkouts("?weekday=1")).resolves.toEqual({
			status: 200,
			body: [
				{
					id: "day_2",
					routineId: "day_2_routine",
					routineName: "",
					description: "Mobility",
					weekdays: [1],
					exerciseCount: 0,
					setCount: 0,
				},
				{
					id: "day_1",
					routineId: "routine_1",
					routineName: "PPL Split",
					description: "Push Day",
					weekdays: [1, 5],
					exerciseCount: 3,
					setCount: 4,
				},
			],
		});
	});

	it("defaults to server local weekday when weekday param is omitted", async () => {
		// Late on a local Wednesday, which is already Thursday in UTC.
		vi.stubEnv("TZ", "America/Los_Angeles");
		vi.useFakeTimers();
		vi.setSystemTime(new Date(2026, 3, 8, 23));
		for (const weekday of [2, 3, 4]) {
			await addRoutineDay(database().db, {
				id: `weekday_${weekday}`,
				userId: "user_1",
				weekdays: [weekday],
			});
		}

		const { status, body } = await todayWorkouts();

		expect(status).toBe(200);
		expect(ids(body)).toEqual(["weekday_3"]);
	});

	it("returns 500 when querying the database fails", async () => {
		await whileTableIsMissing(
			database().sqlite,
			"routine_day_weekdays",
			async () => {
				await expect(todayWorkouts("?weekday=4")).resolves.toEqual({
					status: 500,
					body: { error: "Failed to fetch today's scheduled workouts" },
				});
			},
		);
	});
});
