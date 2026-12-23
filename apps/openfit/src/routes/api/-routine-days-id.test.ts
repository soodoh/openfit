import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { schema } from "@/db/schema";
import { addPlan, addRoutineDay, seedReferenceData } from "@/test/workout-seed";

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

type Method = "GET" | "PATCH" | "DELETE";

const handlers = RoutineDayRoute.options.server?.handlers as unknown as Record<
	Method,
	(args: {
		request: Request;
		params: Record<string, string>;
	}) => Promise<Response>
>;

function database() {
	if (!fixture.database) {
		throw new Error("test database was not created");
	}
	return fixture.database;
}

async function send(method: Method, id: string, body?: unknown) {
	const response = await handlers[method]({
		request: new Request(`http://localhost/api/routine-days/${id}`, {
			method,
			body: body === undefined ? undefined : JSON.stringify(body),
		}),
		params: { id },
	});
	return { status: response.status, body: await response.json() };
}

const read = (id: string) => send("GET", id);

const CREATED = new Date("2026-04-01T00:00:00.000Z");
const UPDATED = new Date("2026-04-02T00:00:00.000Z");
const TIMESTAMPS = {
	createdAt: CREATED.toISOString(),
	updatedAt: UPDATED.toISOString(),
};

beforeEach(async () => {
	const { db, reset } = database();
	reset();
	await seedReferenceData(db);
	await addRoutineDay(db, {
		id: "mine",
		userId: "user_1",
		description: "Push day",
	});
	await addRoutineDay(db, { id: "theirs", userId: "user_2" });
	await db.insert(schema.routineDayWeekdays).values([
		{ id: "monday", routineDayId: "mine", weekday: 1 },
		{ id: "thursday", routineDayId: "mine", weekday: 4 },
	]);
	fixture.getSession.mockReset();
	fixture.getSession.mockResolvedValue({ user: { id: "user_1" } });
});

afterAll(() => database().close());

describe("GET /api/routine-days/:id", () => {
	it("returns the routine day with its routine, weekdays and ordered plan", async () => {
		const { db } = database();
		await addPlan(db, { userId: "user_1", routineDayId: "mine" }, [
			{ order: 1, sets: [{ exerciseId: "ex_2", order: 0 }] },
			{
				order: 0,
				type: "SUPERSET",
				comment: "No rest",
				sets: [
					{ exerciseId: "ex_2", order: 1 },
					{
						exerciseId: "ex_1",
						order: 0,
						type: "DROPSET",
						reps: 12,
						weight: 22.5,
						restTime: 90,
						rpe: 8.5,
						completed: false,
					},
				],
			},
		]);
		await db.insert(schema.exerciseImages).values([
			{ id: "second", exerciseId: "ex_1", path: "second.webp", order: 1 },
			{ id: "first", exerciseId: "ex_1", path: "first.webp", order: 0 },
		]);
		for (const table of [
			schema.routines,
			schema.routineDays,
			schema.workoutSetGroups,
			schema.workoutSets,
		]) {
			await db.update(table).set({ createdAt: CREATED, updatedAt: UPDATED });
		}

		const { status, body } = await read("mine");

		expect(status).toBe(200);
		expect(body).toEqual({
			id: "mine",
			routineId: "mine_routine",
			userId: "user_1",
			description: "Push day",
			...TIMESTAMPS,
			weekdays: [1, 4],
			routine: {
				id: "mine_routine",
				userId: "user_1",
				name: "mine_routine",
				description: null,
				...TIMESTAMPS,
			},
			setGroups: [
				expect.objectContaining({
					id: "mine_group_0",
					routineDayId: "mine",
					sessionId: null,
					type: "SUPERSET",
					comment: "No rest",
					...TIMESTAMPS,
				}),
				expect.objectContaining({ id: "mine_group_1", order: 1 }),
			],
		});
		expect(body.setGroups[0].sets).toMatchObject([
			{
				id: "mine_group_0_set_0",
				exerciseId: "ex_1",
				order: 0,
				type: "DROPSET",
				reps: 12,
				weight: 22.5,
				restTime: 90,
				rpe: 8.5,
				completed: false,
				...TIMESTAMPS,
				exercise: { id: "ex_1", name: "ex_1", imageUrl: "first.webp" },
				repetitionUnit: { name: "Repetitions" },
				weightUnit: { name: "kg" },
			},
			{ exerciseId: "ex_2", order: 1 },
		]);
	});

	it("returns an empty plan for a routine day without sets", async () => {
		await expect(read("mine")).resolves.toMatchObject({
			status: 200,
			body: { id: "mine", setGroups: [] },
		});
	});

	it("rejects a signed-out request", async () => {
		fixture.getSession.mockResolvedValue(null);

		await expect(read("mine")).resolves.toEqual({
			status: 401,
			body: { error: "Unauthorized" },
		});
	});

	it.each([
		{ id: "missing", status: 404, error: "Routine day not found" },
		{ id: "theirs", status: 403, error: "Unauthorized" },
	])("returns $status for $id", async ({ id, status, error }) => {
		await expect(read(id)).resolves.toEqual({ status, body: { error } });
	});

	it("returns 500 when loading fails", async () => {
		const { sqlite } = database();
		sqlite.exec("alter table workout_set_groups rename to hidden_groups");
		try {
			await expect(read("mine")).resolves.toEqual({
				status: 500,
				body: { error: "Failed to fetch routine day" },
			});
		} finally {
			sqlite.exec("alter table hidden_groups rename to workout_set_groups");
		}
	});
});

describe("PATCH /api/routine-days/:id", () => {
	it("saves the description and schedule and returns the routine day", async () => {
		const { status, body } = await send("PATCH", "mine", {
			description: "  Pull day  ",
			weekdays: [5, 2],
		});

		expect(status).toBe(200);
		expect(body).toEqual({
			id: "mine",
			routineId: "mine_routine",
			userId: "user_1",
			description: "Pull day",
			weekdays: [5, 2],
			createdAt: expect.any(String),
			updatedAt: expect.any(String),
			routine: expect.objectContaining({
				id: "mine_routine",
				name: "mine_routine",
			}),
		});
		await expect(read("mine")).resolves.toMatchObject({
			body: { description: "Pull day", weekdays: [5, 2] },
		});
	});

	it("rejects a signed-out request", async () => {
		fixture.getSession.mockResolvedValue(null);

		await expect(send("PATCH", "mine", { weekdays: [] })).resolves.toEqual({
			status: 401,
			body: { error: "Unauthorized" },
		});
	});

	it.each(["mine", "missing", "theirs"])(
		"returns 400 for an invalid body sent to %s",
		async (id) => {
			await expect(send("PATCH", id, { weekdays: [7] })).resolves.toMatchObject(
				{
					status: 400,
					body: { error: "Invalid request body" },
				},
			);
		},
	);

	it.each([
		{ id: "missing", status: 404, error: "Routine day not found" },
		{ id: "theirs", status: 403, error: "Unauthorized" },
	])("returns $status for $id", async ({ id, status, error }) => {
		await expect(send("PATCH", id, { weekdays: [2] })).resolves.toEqual({
			status,
			body: { error },
		});
	});

	it("returns 500 and keeps the saved routine day when saving fails", async () => {
		const { sqlite } = database();
		sqlite.exec(
			"create temp trigger fail_weekday before insert on routine_day_weekdays when new.weekday = 5 begin select raise(abort, 'boom'); end",
		);
		try {
			await expect(
				send("PATCH", "mine", { description: "Pull day", weekdays: [2, 5] }),
			).resolves.toEqual({
				status: 500,
				body: { error: "Failed to update routine day" },
			});
		} finally {
			sqlite.exec("drop trigger fail_weekday");
		}
		await expect(read("mine")).resolves.toMatchObject({
			body: { description: "Push day", weekdays: [1, 4] },
		});
	});
});

describe("DELETE /api/routine-days/:id", () => {
	it("deletes the routine day", async () => {
		await expect(send("DELETE", "mine")).resolves.toEqual({
			status: 200,
			body: { success: true },
		});
		await expect(read("mine")).resolves.toMatchObject({ status: 404 });
	});

	it("rejects a signed-out request", async () => {
		fixture.getSession.mockResolvedValue(null);

		await expect(send("DELETE", "mine")).resolves.toEqual({
			status: 401,
			body: { error: "Unauthorized" },
		});
	});

	it.each([
		{ id: "missing", status: 404, error: "Routine day not found" },
		{ id: "theirs", status: 403, error: "Unauthorized" },
	])("returns $status for $id", async ({ id, status, error }) => {
		await expect(send("DELETE", id)).resolves.toEqual({
			status,
			body: { error },
		});
	});

	it("returns 500 when deleting fails", async () => {
		const { sqlite } = database();
		sqlite.exec(
			"create temp trigger fail_day_delete before delete on routine_days begin select raise(abort, 'boom'); end",
		);
		try {
			await expect(send("DELETE", "mine")).resolves.toEqual({
				status: 500,
				body: { error: "Failed to delete routine day" },
			});
		} finally {
			sqlite.exec("drop trigger fail_day_delete");
		}
	});
});
