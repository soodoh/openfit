import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { schema } from "@/db/schema";
import {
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

import RoutineDaysRoute from "@/routes/api/routine-days";

const handlers = RoutineDaysRoute.options.server?.handlers as unknown as Record<
	"GET" | "POST",
	(args: { request: Request }) => Promise<Response>
>;

function database() {
	if (!fixture.database) {
		throw new Error("test database was not created");
	}
	return fixture.database;
}

async function search(query = "") {
	const response = await handlers.GET({
		request: new Request(`http://localhost/api/routine-days${query}`),
	});
	return { status: response.status, body: await response.json() };
}

async function create(body: unknown) {
	const response = await handlers.POST({
		request: new Request("http://localhost/api/routine-days", {
			method: "POST",
			body: JSON.stringify(body),
		}),
	});
	return { status: response.status, body: await response.json() };
}

const SEEDED = new Date("2026-04-01T00:00:00.000Z");
const TIMESTAMPS = {
	createdAt: SEEDED.toISOString(),
	updatedAt: SEEDED.toISOString(),
};
const SPLIT = {
	id: "split",
	userId: "user_1",
	name: "Push Pull",
	description: null,
	...TIMESTAMPS,
};

beforeEach(async () => {
	const { db, reset } = database();
	reset();
	await seedReferenceData(db);
	await addRoutine(db, { id: "split", userId: "user_1", name: "Push Pull" });
	await addRoutineDay(db, {
		id: "chest",
		userId: "user_1",
		routineId: "split",
		description: "Chest Day",
		weekdays: [1, 3],
	});
	await addRoutineDay(db, {
		id: "back",
		userId: "user_1",
		routineId: "split",
		description: "Back Day",
	});
	await addRoutineDay(db, {
		id: "theirs",
		userId: "user_2",
		description: "Their Chest Day",
	});
	for (const table of [schema.routines, schema.routineDays]) {
		await db.update(table).set({ createdAt: SEEDED, updatedAt: SEEDED });
	}
	fixture.getSession.mockReset();
	fixture.getSession.mockResolvedValue({ user: { id: "user_1" } });
});

afterAll(() => database().close());

describe("GET /api/routine-days", () => {
	it("returns an empty list when signed out", async () => {
		fixture.getSession.mockResolvedValue(null);

		await expect(search()).resolves.toEqual({ status: 200, body: [] });
	});

	it("returns the user's own matching days with their routine and weekdays", async () => {
		await expect(search("?search=chest")).resolves.toEqual({
			status: 200,
			body: [
				{
					id: "chest",
					userId: "user_1",
					routineId: "split",
					description: "Chest Day",
					...TIMESTAMPS,
					weekdays: [1, 3],
					routine: SPLIT,
				},
			],
		});
	});

	it("returns no more days than the limit", async () => {
		const all = await search();
		expect(all.body).toHaveLength(2);

		const limited = await search("?limit=1");
		expect(limited.body).toHaveLength(1);
	});

	it("returns 400 for an invalid query string", async () => {
		await expect(search("?limit=oops")).resolves.toMatchObject({
			status: 400,
			body: { error: "Invalid query parameters" },
		});
	});

	it("returns 500 when loading fails", async () => {
		const { sqlite } = database();
		sqlite.exec("alter table routine_days rename to routine_days_away");
		try {
			await expect(search()).resolves.toEqual({
				status: 500,
				body: { error: "Failed to fetch routine days" },
			});
		} finally {
			sqlite.exec("alter table routine_days_away rename to routine_days");
		}
	});
});

describe("POST /api/routine-days", () => {
	it("creates a routine day and returns it", async () => {
		const { status, body } = await create({
			routineId: "split",
			description: "  Leg Day  ",
			weekdays: [5, 2],
		});

		expect(status).toBe(201);
		expect(body).toEqual({
			id: expect.any(String),
			userId: "user_1",
			routineId: "split",
			description: "Leg Day",
			createdAt: expect.any(String),
			updatedAt: expect.any(String),
			weekdays: [5, 2],
			routine: SPLIT,
		});
		await expect(search("?search=leg")).resolves.toEqual({
			status: 200,
			body: [body],
		});
	});

	it("returns 401 when signed out", async () => {
		fixture.getSession.mockResolvedValue(null);

		await expect(
			create({ routineId: "split", description: "Leg Day" }),
		).resolves.toEqual({ status: 401, body: { error: "Unauthorized" } });
	});

	it("returns 400 for an invalid body", async () => {
		await expect(
			create({ description: "missing routine" }),
		).resolves.toMatchObject({
			status: 400,
			body: { error: "Invalid request body" },
		});
	});

	it.each([
		{ routineId: "missing", status: 404, error: "Routine not found" },
		{ routineId: "theirs_routine", status: 403, error: "Unauthorized" },
	])(
		"returns $status for routine $routineId",
		async ({ routineId, status, error }) => {
			await expect(
				create({ routineId, description: "Leg Day" }),
			).resolves.toEqual({ status, body: { error } });
		},
	);

	it("returns 500 and adds no day when saving its schedule fails", async () => {
		const { sqlite } = database();
		sqlite.exec(
			"create temp trigger fail_weekday before insert on routine_day_weekdays begin select raise(abort, 'boom'); end",
		);
		try {
			await expect(
				create({ routineId: "split", description: "Leg Day", weekdays: [2] }),
			).resolves.toEqual({
				status: 500,
				body: { error: "Failed to create routine day" },
			});
		} finally {
			sqlite.exec("drop trigger fail_weekday");
		}
		await expect(search("?search=leg")).resolves.toMatchObject({ body: [] });
	});
});
