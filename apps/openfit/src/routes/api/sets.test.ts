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
import {
	addPlan,
	addRoutineDay,
	addSession,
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

import RoutineDayRoute from "@/routes/api/routine-days.$id";
import SessionRoute from "@/routes/api/sessions.$id";
import SetsRoute from "@/routes/api/sets";

type Handler = (args: {
	request: Request;
	params: Record<string, string>;
}) => Promise<Response>;

function handler(route: unknown, method: "GET" | "POST"): Handler {
	const { options } = route as {
		options: { server: { handlers: Record<string, Handler> } };
	};
	return options.server.handlers[method];
}

function database() {
	if (!fixture.database) {
		throw new Error("test database was not created");
	}
	return fixture.database;
}

async function create(body: unknown) {
	const response = await handler(
		SetsRoute,
		"POST",
	)({
		request: new Request("http://localhost/api/sets", {
			method: "POST",
			body: JSON.stringify(body),
		}),
		params: {},
	});
	return { status: response.status, body: await response.json() };
}

async function read(route: unknown, id: string) {
	const response = await handler(
		route,
		"GET",
	)({ request: new Request("http://localhost/"), params: { id } });
	return response.json();
}

const setCount = () => database().db.$count(schema.workoutSets);

/** Makes the database refuse new sets that match `condition`, for one test. */
const failSetInserts = (condition: string) =>
	database().sqlite.exec(
		`create temp trigger fail_set_insert before insert on workout_sets when ${condition} begin select raise(abort, 'boom'); end`,
	);

beforeEach(async () => {
	const { db, reset } = database();
	reset();
	await seedReferenceData(db);
	const groups = [
		[{ exerciseId: "ex_1", order: 0, reps: 8, weight: 62.5, restTime: 90 }],
	];
	const superset = [
		[
			{ exerciseId: "ex_1", order: 0, reps: 8, weight: 62.5 },
			{ exerciseId: "ex_2", order: 1, reps: 15, weight: 20 },
		],
	];
	for (const [id, userId] of [
		["mine", "user_1"],
		["theirs", "user_2"],
	] as const) {
		await addSession(db, { id, userId, startTime: new Date(), groups });
	}
	await addSession(db, {
		id: "paired",
		userId: "user_1",
		startTime: new Date(),
		groups: superset,
	});
	await addRoutineDay(db, { id: "day", userId: "user_1" });
	await addPlan(db, { userId: "user_1", routineDayId: "day" }, [
		{ order: 0, sets: groups[0] },
	]);
	fixture.getSession.mockReset();
	fixture.getSession.mockResolvedValue({ user: { id: "user_1" } });
});

afterEach(() =>
	database().sqlite.exec("drop trigger if exists fail_set_insert"),
);

afterAll(() => database().close());

describe("POST /api/sets", () => {
	it.each([
		{ owner: "session", id: "mine", route: SessionRoute, completed: true },
		{
			owner: "routine day",
			id: "day",
			route: RoutineDayRoute,
			completed: false,
		},
	])(
		"adds a set and returns the $owner as its GET does",
		async ({ id, route, completed }) => {
			const { status, body } = await create({
				setGroupId: `${id}_group_0`,
				exerciseId: "ex_1",
				reps: 6,
				rpe: 8.5,
			});

			expect(status).toBe(201);
			expect(body).toMatchObject({
				id,
				setGroups: [
					{
						sets: [
							{ order: 0 },
							{
								order: 1,
								reps: 6,
								weight: 62.5,
								restTime: 90,
								rpe: 8.5,
								completed,
								exercise: { id: "ex_1", name: "ex_1" },
							},
						],
					},
				],
			});
			await expect(read(route, id)).resolves.toEqual(body);
		},
	);

	it("adds one set per named exercise, in the order sent, each from its own last set", async () => {
		const { status, body } = await create({
			setGroupId: "paired_group_0",
			exerciseIds: ["ex_2", "ex_1"],
		});

		expect(status).toBe(201);
		expect(body.setGroups[0].sets.slice(2)).toMatchObject([
			{ exerciseId: "ex_2", order: 2, reps: 15, weight: 20 },
			{ exerciseId: "ex_1", order: 3, reps: 8, weight: 62.5 },
		]);
		await expect(read(SessionRoute, "paired")).resolves.toEqual(body);
	});

	it("adds none of the named exercises' sets when one can't be saved", async () => {
		failSetInserts("new.exercise_id = 'ex_2'");

		await expect(
			create({
				setGroupId: "paired_group_0",
				exerciseIds: ["ex_1", "ex_2"],
			}),
		).resolves.toEqual({
			status: 500,
			body: { error: "Failed to create set" },
		});

		await expect(setCount()).resolves.toBe(5);
	});

	it("adds up to 20 sets in one request", async () => {
		const { status } = await create({
			setGroupId: "paired_group_0",
			exerciseIds: Array(20).fill("ex_1"),
		});

		expect(status).toBe(201);
		await expect(setCount()).resolves.toBe(25);
	});

	it.each([
		{ name: "no exercise", body: {} },
		{
			name: "more than 20 sets",
			body: { exerciseIds: Array(21).fill("ex_1") },
		},
		{ name: "an empty list", body: { exerciseIds: [] } },
		{
			name: "both forms",
			body: { exerciseId: "ex_1", exerciseIds: ["ex_2"] },
		},
		...Object.entries({
			type: "WARMUP",
			reps: 5,
			repetitionUnitId: "Repetitions",
			weight: 40,
			weightUnitId: "lb",
			restTime: 30,
			rpe: null,
		}).map(([field, value]) => ({
			name: `${field} with several exercises`,
			body: { exerciseIds: ["ex_1", "ex_2"], [field]: value },
		})),
	])("rejects $name", async ({ body }) => {
		await expect(
			create({ setGroupId: "paired_group_0", ...body }),
		).resolves.toMatchObject({
			status: 400,
			body: { error: "Invalid request body" },
		});

		await expect(setCount()).resolves.toBe(5);
	});

	it("rejects a signed-out request", async () => {
		fixture.getSession.mockResolvedValue(null);

		await expect(
			create({ setGroupId: "mine_group_0", exerciseId: "ex_1" }),
		).resolves.toEqual({ status: 401, body: { error: "Unauthorized" } });

		await expect(setCount()).resolves.toBe(5);
	});

	it("rejects an invalid body", async () => {
		await expect(create({})).resolves.toMatchObject({
			status: 400,
			body: {
				error: "Invalid request body",
				issues: [{ path: ["setGroupId"] }],
			},
		});
	});

	it.each([
		{ setGroupId: "missing", status: 404, error: "Set group not found" },
		{ setGroupId: "theirs_group_0", status: 403, error: "Unauthorized" },
	])(
		"returns $status for the set group $setGroupId",
		async ({ setGroupId, status, error }) => {
			await expect(create({ setGroupId, exerciseId: "ex_1" })).resolves.toEqual(
				{
					status,
					body: { error },
				},
			);

			await expect(setCount()).resolves.toBe(5);
		},
	);

	it("returns 500 when the set can't be saved", async () => {
		failSetInserts("true");

		await expect(
			create({ setGroupId: "mine_group_0", exerciseId: "ex_1" }),
		).resolves.toEqual({
			status: 500,
			body: { error: "Failed to create set" },
		});
	});
});
