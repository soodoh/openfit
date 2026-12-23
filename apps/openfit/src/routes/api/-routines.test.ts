import { eq } from "drizzle-orm";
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

import RoutinesRoute from "@/routes/api/routines";
import RoutineRoute from "@/routes/api/routines.$id";

type Handler = (args: {
	request: Request;
	params: Record<string, string>;
}) => Promise<Response>;

const listHandlers = RoutinesRoute.options.server?.handlers as unknown as {
	GET: Handler;
	POST: Handler;
};
const detailHandlers = RoutineRoute.options.server?.handlers as unknown as {
	GET: Handler;
	PATCH: Handler;
	DELETE: Handler;
};

function database() {
	if (!fixture.database) {
		throw new Error("test database was not created");
	}
	return fixture.database;
}

async function call(
	handler: Handler,
	{
		method,
		path = "",
		id,
		body,
	}: { method: string; path?: string; id?: string; body?: unknown },
) {
	const response = await handler({
		request: new Request(`http://localhost/api/routines${path}`, {
			method,
			body: body === undefined ? undefined : JSON.stringify(body),
		}),
		params: id ? { id } : {},
	});
	return { status: response.status, body: await response.json() };
}

const list = (query = "") =>
	call(listHandlers.GET, { method: "GET", path: query });
const create = (body: unknown) =>
	call(listHandlers.POST, { method: "POST", body });
const read = (id: string) =>
	call(detailHandlers.GET, { method: "GET", path: `/${id}`, id });
const update = (id: string, body: unknown) =>
	call(detailHandlers.PATCH, { method: "PATCH", path: `/${id}`, id, body });
const remove = (id: string) =>
	call(detailHandlers.DELETE, { method: "DELETE", path: `/${id}`, id });

/** Makes every `operation` on routines fail while `check` runs. */
async function whileRoutinesFail(
	operation: "insert" | "update" | "delete",
	check: () => Promise<void>,
) {
	const { sqlite } = database();
	sqlite.exec(
		`create temp trigger fail_routine before ${operation} on routines begin select raise(abort, 'boom'); end`,
	);
	try {
		await check();
	} finally {
		sqlite.exec("drop trigger fail_routine");
	}
}

async function whileRoutinesAreUnreadable(check: () => Promise<void>) {
	const { sqlite } = database();
	sqlite.exec("alter table routines rename to routines_away");
	try {
		await check();
	} finally {
		sqlite.exec("alter table routines_away rename to routines");
	}
}

const CREATED = new Date("2026-04-01T00:00:00.000Z");
const TIMESTAMPS = {
	createdAt: CREATED.toISOString(),
	updatedAt: "2026-04-03T00:00:00.000Z",
};

/** What the seeded `legs` routine reads as. */
const LEGS = {
	id: "legs",
	userId: "user_1",
	name: "Leg Day",
	description: "Heavy",
	...TIMESTAMPS,
	routineDays: [
		{
			id: "squats",
			userId: "user_1",
			routineId: "legs",
			description: "Squats",
			...TIMESTAMPS,
			weekdays: [1, 3],
		},
	],
};

beforeEach(async () => {
	const { db, reset } = database();
	reset();
	await seedReferenceData(db);
	await addRoutine(db, {
		id: "legs",
		userId: "user_1",
		name: "Leg Day",
		description: "Heavy",
	});
	await addRoutineDay(db, {
		id: "squats",
		userId: "user_1",
		routineId: "legs",
		description: "Squats",
		weekdays: [1, 3],
	});
	await addRoutine(db, { id: "push", userId: "user_1", name: "Push Day" });
	await addRoutine(db, { id: "legacy", userId: "user_1", name: "Old Legs" });
	await addRoutine(db, { id: "theirs", userId: "user_2", name: "Their Legs" });
	// Most recently updated first: theirs, legs, push, legacy.
	for (const [id, updatedAt] of [
		["theirs", "2026-04-04T00:00:00.000Z"],
		["legs", TIMESTAMPS.updatedAt],
		["push", "2026-04-02T00:00:00.000Z"],
		["legacy", "2026-04-01T00:00:00.000Z"],
	] as const) {
		await db
			.update(schema.routines)
			.set({ createdAt: CREATED, updatedAt: new Date(updatedAt) })
			.where(eq(schema.routines.id, id));
	}
	await db
		.update(schema.routineDays)
		.set({ createdAt: CREATED, updatedAt: new Date(TIMESTAMPS.updatedAt) });
	fixture.getSession.mockReset();
	fixture.getSession.mockResolvedValue({ user: { id: "user_1" } });
});

afterAll(() => database().close());

describe("when signed out", () => {
	it.each([
		{ name: "GET /api/routines", send: () => list() },
		{ name: "POST /api/routines", send: () => create({ name: "Pull" }) },
		{ name: "GET /api/routines/:id", send: () => read("legs") },
		{
			name: "PATCH /api/routines/:id",
			send: () => update("legs", { name: "Pull" }),
		},
		{ name: "DELETE /api/routines/:id", send: () => remove("legs") },
	])("$name returns 401", async ({ send }) => {
		fixture.getSession.mockResolvedValue(null);

		await expect(send()).resolves.toEqual({
			status: 401,
			body: { error: "Unauthorized" },
		});
	});
});

describe("GET /api/routines", () => {
	it("returns the user's own routines, last updated first", async () => {
		const { status, body } = await list();

		expect(status).toBe(200);
		expect(body).toEqual({
			page: [
				LEGS,
				expect.objectContaining({
					id: "push",
					description: null,
					routineDays: [],
				}),
				expect.objectContaining({ id: "legacy" }),
			],
			isDone: true,
			continueCursor: null,
		});
	});

	it("returns one page at a time", async () => {
		await expect(list("?limit=2")).resolves.toMatchObject({
			body: {
				page: [{ id: "legs" }, { id: "push" }],
				isDone: false,
				continueCursor: "2",
			},
		});
		await expect(list("?limit=2&cursor=2")).resolves.toMatchObject({
			body: { page: [{ id: "legacy" }], isDone: true, continueCursor: null },
		});
	});

	it("searches by name", async () => {
		await expect(list("?search=leg")).resolves.toMatchObject({
			body: { page: [{ id: "legs" }, { id: "legacy" }] },
		});
	});

	it("returns 400 for an invalid query string", async () => {
		await expect(list("?limit=not-a-number")).resolves.toMatchObject({
			status: 400,
			body: { error: "Invalid query parameters" },
		});
	});

	it("returns 500 when loading fails", async () => {
		await whileRoutinesAreUnreadable(async () => {
			await expect(list()).resolves.toEqual({
				status: 500,
				body: { error: "Failed to fetch routines" },
			});
		});
	});
});

describe("POST /api/routines", () => {
	it("creates a routine and returns it", async () => {
		const { status, body } = await create({
			name: "  Pull Day  ",
			description: "  Strength  ",
		});

		expect(status).toBe(201);
		expect(body).toEqual({
			id: expect.any(String),
			userId: "user_1",
			name: "Pull Day",
			description: "Strength",
			createdAt: expect.any(String),
			updatedAt: expect.any(String),
			routineDays: [],
		});
		await expect(read(body.id)).resolves.toEqual({ status: 200, body });
	});

	it("returns 400 for an invalid body", async () => {
		await expect(
			create({ description: "missing name" }),
		).resolves.toMatchObject({
			status: 400,
			body: { error: "Invalid request body" },
		});
	});

	it("returns 500 when saving fails", async () => {
		await whileRoutinesFail("insert", async () => {
			await expect(create({ name: "Pull Day" })).resolves.toEqual({
				status: 500,
				body: { error: "Failed to create routine" },
			});
		});
	});
});

describe("a routine the user doesn't own", () => {
	it.each([
		{ method: "GET", send: read },
		{
			method: "PATCH",
			send: (id: string) => update(id, { name: "Changed" }),
		},
		{ method: "DELETE", send: remove },
	])(
		"$method returns 404 when missing and 403 when another user's",
		async ({ send }) => {
			await expect(send("missing")).resolves.toEqual({
				status: 404,
				body: { error: "Routine not found" },
			});
			await expect(send("theirs")).resolves.toEqual({
				status: 403,
				body: { error: "Unauthorized" },
			});
		},
	);
});

describe("GET /api/routines/:id", () => {
	it("returns the routine with its days", async () => {
		await expect(read("legs")).resolves.toEqual({ status: 200, body: LEGS });
	});

	it("returns 500 when loading fails", async () => {
		await whileRoutinesAreUnreadable(async () => {
			await expect(read("legs")).resolves.toEqual({
				status: 500,
				body: { error: "Failed to fetch routine" },
			});
		});
	});
});

describe("PATCH /api/routines/:id", () => {
	it("saves the change and returns the routine with its days", async () => {
		const { status, body } = await update("legs", { name: "  Lower  " });

		expect(status).toBe(200);
		expect(body).toEqual({
			...LEGS,
			name: "Lower",
			updatedAt: expect.any(String),
		});
		await expect(read("legs")).resolves.toEqual({ status: 200, body });
	});

	it.each(["legs", "missing", "theirs"])(
		"returns 400 for an invalid body sent to %s",
		async (id) => {
			await expect(update(id, {})).resolves.toMatchObject({
				status: 400,
				body: { error: "Invalid request body" },
			});
		},
	);

	it("returns 500 when saving fails", async () => {
		await whileRoutinesFail("update", async () => {
			await expect(update("legs", { name: "Lower" })).resolves.toEqual({
				status: 500,
				body: { error: "Failed to update routine" },
			});
		});
	});
});

describe("DELETE /api/routines/:id", () => {
	it("deletes the routine", async () => {
		await expect(remove("legs")).resolves.toEqual({
			status: 200,
			body: { success: true },
		});
		await expect(read("legs")).resolves.toMatchObject({ status: 404 });
	});

	it("returns 500 when deleting fails", async () => {
		await whileRoutinesFail("delete", async () => {
			await expect(remove("legs")).resolves.toEqual({
				status: 500,
				body: { error: "Failed to delete routine" },
			});
		});
	});
});
