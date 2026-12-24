import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { schema } from "@/db/schema";
import { seedReferenceData } from "@/test/workout-seed";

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

import GymsRoute from "@/routes/api/gyms";
import GymRoute from "@/routes/api/gyms.$id";

type Handler = (args: {
	request: Request;
	params: Record<string, string>;
}) => Promise<Response>;

const listHandlers = GymsRoute.options.server?.handlers as unknown as {
	GET: Handler;
	POST: Handler;
};
const detailHandlers = GymRoute.options.server?.handlers as unknown as {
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
	{ method, id, body }: { method: string; id?: string; body?: unknown },
) {
	const response = await handler({
		request: new Request(`http://localhost/api/gyms${id ? `/${id}` : ""}`, {
			method,
			body: body === undefined ? undefined : JSON.stringify(body),
		}),
		params: id ? { id } : {},
	});
	return { status: response.status, body: await response.json() };
}

const list = () => call(listHandlers.GET, { method: "GET" });
const create = (body: unknown) =>
	call(listHandlers.POST, { method: "POST", body });
const read = (id: string) => call(detailHandlers.GET, { method: "GET", id });
const update = (id: string, body: unknown) =>
	call(detailHandlers.PATCH, { method: "PATCH", id, body });
const remove = (id: string) =>
	call(detailHandlers.DELETE, { method: "DELETE", id });

/** Makes every `operation` on gyms fail while `check` runs. */
async function whileGymsFail(
	operation: "insert" | "update" | "delete",
	check: () => Promise<void>,
) {
	const { sqlite } = database();
	sqlite.exec(
		`create temp trigger fail_gym before ${operation} on gyms begin select raise(abort, 'boom'); end`,
	);
	try {
		await check();
	} finally {
		sqlite.exec("drop trigger fail_gym");
	}
}

async function whileGymsAreUnreadable(check: () => Promise<void>) {
	const { sqlite } = database();
	sqlite.exec("alter table gyms rename to gyms_away");
	try {
		await check();
	} finally {
		sqlite.exec("alter table gyms_away rename to gyms");
	}
}

const TIMESTAMPS = {
	createdAt: "2026-04-01T00:00:00.000Z",
	updatedAt: "2026-04-03T00:00:00.000Z",
};

/** What the seeded `home` gym reads as. */
const HOME = {
	id: "home",
	userId: "user_1",
	name: "Home Gym",
	...TIMESTAMPS,
	equipmentIds: ["dumbbell", "barbell"],
};
/** What the seeded `garage` gym reads as. */
const GARAGE = {
	id: "garage",
	userId: "user_1",
	name: "Garage",
	...TIMESTAMPS,
	equipmentIds: [],
};

beforeEach(async () => {
	const { db, reset } = database();
	reset();
	await seedReferenceData(db);
	await db
		.insert(schema.equipment)
		.values(["barbell", "dumbbell", "cable"].map((id) => ({ id, name: id })));
	await db.insert(schema.gyms).values(
		[
			{ id: "home", userId: "user_1", name: "Home Gym" },
			{ id: "garage", userId: "user_1", name: "Garage" },
			{ id: "theirs", userId: "user_2", name: "Their Gym" },
		].map((gym) => ({
			...gym,
			createdAt: new Date(TIMESTAMPS.createdAt),
			updatedAt: new Date(TIMESTAMPS.updatedAt),
		})),
	);
	await db.insert(schema.gymEquipment).values(
		["dumbbell", "barbell"].map((equipmentId) => ({
			id: `home_${equipmentId}`,
			gymId: "home",
			equipmentId,
		})),
	);
	fixture.getSession.mockReset();
	fixture.getSession.mockResolvedValue({ user: { id: "user_1" } });
});

afterAll(() => database().close());

describe("when signed out", () => {
	it.each([
		{ name: "GET /api/gyms", send: () => list() },
		{ name: "POST /api/gyms", send: () => create({ name: "Work" }) },
		{ name: "GET /api/gyms/:id", send: () => read("home") },
		{
			name: "PATCH /api/gyms/:id",
			send: () => update("home", { name: "Work" }),
		},
		{ name: "DELETE /api/gyms/:id", send: () => remove("home") },
	])("$name returns 401", async ({ send }) => {
		fixture.getSession.mockResolvedValue(null);

		await expect(send()).resolves.toEqual({
			status: 401,
			body: { error: "Unauthorized" },
		});
	});
});

describe("GET /api/gyms", () => {
	it("returns the user's own gyms, by name", async () => {
		await expect(list()).resolves.toEqual({
			status: 200,
			body: [GARAGE, HOME],
		});
	});

	it("returns 500 when loading fails", async () => {
		await whileGymsAreUnreadable(async () => {
			await expect(list()).resolves.toEqual({
				status: 500,
				body: { error: "Failed to fetch gyms" },
			});
		});
	});
});

describe("POST /api/gyms", () => {
	it("creates a gym and returns it", async () => {
		const { status, body } = await create({
			name: "  Work Gym  ",
			equipmentIds: ["cable", "barbell"],
		});

		expect(status).toBe(201);
		expect(body).toEqual({
			id: expect.any(String),
			userId: "user_1",
			name: "Work Gym",
			createdAt: expect.any(String),
			updatedAt: expect.any(String),
			equipmentIds: ["cable", "barbell"],
		});
		await expect(read(body.id)).resolves.toEqual({ status: 200, body });
	});

	it("returns 400 for an invalid body", async () => {
		await expect(create({ equipmentIds: [] })).resolves.toMatchObject({
			status: 400,
			body: { error: "Invalid request body" },
		});
	});

	it("returns 400 for equipment that no longer exists", async () => {
		await expect(
			create({ name: "Work Gym", equipmentIds: ["cable", "deleted"] }),
		).resolves.toEqual({
			status: 400,
			body: { error: "Some equipment no longer exists" },
		});
	});

	it("returns 500 when saving fails", async () => {
		await whileGymsFail("insert", async () => {
			await expect(create({ name: "Work Gym" })).resolves.toEqual({
				status: 500,
				body: { error: "Failed to create gym" },
			});
		});
	});
});

describe("a gym the user doesn't own", () => {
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
				body: { error: "Gym not found" },
			});
			await expect(send("theirs")).resolves.toEqual({
				status: 403,
				body: { error: "Unauthorized" },
			});
		},
	);
});

describe("GET /api/gyms/:id", () => {
	it("returns the gym with its equipment ids", async () => {
		await expect(read("home")).resolves.toEqual({ status: 200, body: HOME });
	});

	it("returns 500 when loading fails", async () => {
		await whileGymsAreUnreadable(async () => {
			await expect(read("home")).resolves.toEqual({
				status: 500,
				body: { error: "Failed to load gym" },
			});
		});
	});
});

describe("PATCH /api/gyms/:id", () => {
	it("saves the change and returns the gym", async () => {
		const { status, body } = await update("home", {
			name: "  Basement  ",
			equipmentIds: ["cable"],
		});

		expect(status).toBe(200);
		expect(body).toEqual({
			...HOME,
			name: "Basement",
			updatedAt: expect.any(String),
			equipmentIds: ["cable"],
		});
		await expect(read("home")).resolves.toEqual({ status: 200, body });
	});

	it.each(["home", "missing", "theirs"])(
		"returns 400 for an invalid body sent to %s",
		async (id) => {
			await expect(update(id, {})).resolves.toMatchObject({
				status: 400,
				body: { error: "Invalid request body" },
			});
		},
	);

	it("returns 400 for equipment that no longer exists", async () => {
		await expect(
			update("home", { name: "Basement", equipmentIds: ["cable", "deleted"] }),
		).resolves.toEqual({
			status: 400,
			body: { error: "Some equipment no longer exists" },
		});
	});

	it("returns 500 when saving fails", async () => {
		await whileGymsFail("update", async () => {
			await expect(update("home", { name: "Basement" })).resolves.toEqual({
				status: 500,
				body: { error: "Failed to update gym" },
			});
		});
	});
});

describe("DELETE /api/gyms/:id", () => {
	it("deletes the gym", async () => {
		await expect(remove("home")).resolves.toEqual({
			status: 200,
			body: { success: true },
		});
		await expect(read("home")).resolves.toMatchObject({ status: 404 });
	});

	it("returns 500 when deleting fails", async () => {
		await whileGymsFail("delete", async () => {
			await expect(remove("home")).resolves.toEqual({
				status: 500,
				body: { error: "Failed to delete gym" },
			});
		});
	});
});
