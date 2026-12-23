import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { schema } from "@/db/schema";
import {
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
import SetGroupsRoute from "@/routes/api/set-groups";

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
		SetGroupsRoute,
		"POST",
	)({
		request: new Request("http://localhost/api/set-groups", {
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

function storedCounts() {
	const { db } = database();
	return Promise.all([
		db.$count(schema.workoutSetGroups),
		db.$count(schema.workoutSets),
	]);
}

beforeEach(async () => {
	const { db, reset } = database();
	reset();
	await seedReferenceData(db);
	await addSession(db, {
		id: "mine",
		userId: "user_1",
		startTime: new Date(),
		groups: [[{ exerciseId: "ex_1", order: 0, reps: 8, weight: 62.5 }]],
	});
	await addRoutineDay(db, { id: "day", userId: "user_1" });
	await addSession(db, {
		id: "theirs",
		userId: "user_2",
		startTime: new Date(),
		groups: [],
	});
	await addRoutineDay(db, { id: "their_day", userId: "user_2" });
	fixture.getSession.mockReset();
	fixture.getSession.mockResolvedValue({ user: { id: "user_1" } });
});

afterAll(() => database().close());

describe("POST /api/set-groups", () => {
	it("adds a group to a session and returns the session as its GET does", async () => {
		const { status, body } = await create({
			sessionId: "mine",
			exerciseId: "ex_1",
			type: "SUPERSET",
			numSets: 2,
		});

		expect(status).toBe(201);
		expect(body).toMatchObject({
			id: "mine",
			setGroups: [
				{ order: 0 },
				{
					order: 1,
					type: "SUPERSET",
					sets: [0, 1].map((order) => ({
						order,
						reps: 8,
						weight: 62.5,
						completed: true,
						exercise: { id: "ex_1", name: "ex_1" },
					})),
				},
			],
		});
		await expect(read(SessionRoute, "mine")).resolves.toEqual(body);
	});

	it("adds a normal group of three sets to a routine day by default and returns the routine day as its GET does", async () => {
		const { status, body } = await create({
			routineDayId: "day",
			exerciseId: "ex_1",
		});

		expect(status).toBe(201);
		expect(body).toMatchObject({
			id: "day",
			setGroups: [
				{
					type: "NORMAL",
					sets: [0, 1, 2].map((order) => ({
						order,
						reps: 10,
						weight: 0,
						completed: false,
					})),
				},
			],
		});
		await expect(read(RoutineDayRoute, "day")).resolves.toEqual(body);
	});

	it("rejects a signed-out request", async () => {
		fixture.getSession.mockResolvedValue(null);

		await expect(
			create({ sessionId: "mine", exerciseId: "ex_1" }),
		).resolves.toEqual({ status: 401, body: { error: "Unauthorized" } });

		await expect(storedCounts()).resolves.toEqual([1, 1]);
	});

	it.each([
		{ name: "no workout", body: { exerciseId: "ex_1" } },
		{
			name: "two workouts",
			body: { sessionId: "mine", routineDayId: "day", exerciseId: "ex_1" },
		},
		{ name: "no exercise", body: { sessionId: "mine" } },
	])("rejects a body with $name", async ({ body }) => {
		await expect(create(body)).resolves.toMatchObject({
			status: 400,
			body: { error: "Invalid request body" },
		});

		await expect(storedCounts()).resolves.toEqual([1, 1]);
	});

	it.each([
		{
			target: { sessionId: "missing" },
			status: 404,
			error: "Session not found",
		},
		{
			target: { routineDayId: "missing" },
			status: 404,
			error: "Routine day not found",
		},
		{ target: { sessionId: "theirs" }, status: 403, error: "Unauthorized" },
		{
			target: { routineDayId: "their_day" },
			status: 403,
			error: "Unauthorized",
		},
	])("returns $status for $target", async ({ target, status, error }) => {
		await expect(create({ ...target, exerciseId: "ex_1" })).resolves.toEqual({
			status,
			body: { error },
		});

		await expect(storedCounts()).resolves.toEqual([1, 1]);
	});

	it("returns 500 with the reason when the database has no units", async () => {
		database().sqlite.exec(
			"delete from workout_sets; delete from weight_units",
		);

		await expect(
			create({ sessionId: "mine", exerciseId: "ex_1" }),
		).resolves.toEqual({
			status: 500,
			body: { error: "Units not found - please seed the database first" },
		});
	});

	it("saves nothing and returns 500 when the group can't be saved", async () => {
		database().sqlite.exec(
			"create temp trigger fail_set_insert before insert on workout_sets begin select raise(abort, 'boom'); end",
		);
		try {
			await expect(
				create({ sessionId: "mine", exerciseId: "ex_1" }),
			).resolves.toEqual({
				status: 500,
				body: { error: "Failed to create set group" },
			});
		} finally {
			database().sqlite.exec("drop trigger fail_set_insert");
		}

		await expect(storedCounts()).resolves.toEqual([1, 1]);
	});
});
