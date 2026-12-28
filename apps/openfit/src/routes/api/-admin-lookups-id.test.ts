import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { schema } from "@/db/schema";
import { database } from "@/test/db-mock";
import { addExercise, addUser } from "@/test/workout-seed";

const fixture = vi.hoisted(() => ({
	getSession: vi.fn(),
}));

vi.mock("@/db", () => import("@/test/db-mock"));

vi.mock("@/lib/auth", () => ({
	auth: { api: { getSession: fixture.getSession } },
}));

import AdminLookupDetailRoute from "@/routes/api/admin/lookups.$id";

type Handler = (args: {
	request: Request;
	params: Record<string, string>;
}) => Promise<Response>;

const handlers = AdminLookupDetailRoute.options.server?.handlers as {
	PATCH: Handler;
	DELETE: Handler;
};

function signIn(userId: string) {
	fixture.getSession.mockResolvedValue({ user: { id: userId } });
}

async function update(id: string, body: unknown) {
	const response = await handlers.PATCH({
		request: new Request(`http://localhost/api/admin/lookups/${id}`, {
			method: "PATCH",
			body: JSON.stringify(body),
			headers: { "Content-Type": "application/json" },
		}),
		params: { id },
	});
	return { status: response.status, body: await response.json() };
}

async function remove(id: string, query: string) {
	const response = await handlers.DELETE({
		request: new Request(`http://localhost/api/admin/lookups/${id}${query}`, {
			method: "DELETE",
		}),
		params: { id },
	});
	return { status: response.status, body: await response.json() };
}

/** The id and name of every equipment and category row. */
async function saved() {
	const { db } = database;
	const columns = { id: true, name: true } as const;
	const [equipment, categories] = await Promise.all([
		db.query.equipment.findMany({ columns }),
		db.query.categories.findMany({ columns }),
	]);
	return { equipment, categories };
}

/** Equipment and a category share each id, so a change to the wrong table shows. */
const SEEDED = [
	{ id: "lookup_1", name: "First" },
	{ id: "lookup_2", name: "Second" },
];

beforeEach(async () => {
	vi.clearAllMocks();
	const { db, reset } = database;
	reset();
	await addUser(db, { id: "admin_123", role: "ADMIN" });
	await addUser(db, { id: "user_123", role: "USER" });
	await db.insert(schema.equipment).values(SEEDED);
	await db.insert(schema.categories).values(SEEDED);
	signIn("admin_123");
});

afterAll(() => database.close());

const unchanged = { equipment: SEEDED, categories: SEEDED };

describe("PATCH /api/admin/lookups/:id", () => {
	it("returns the auth response when admin access fails", async () => {
		signIn("user_123");

		await expect(
			update("lookup_1", { type: "equipment", name: "Cable Machine" }),
		).resolves.toEqual({ status: 403, body: { error: "Forbidden" } });
		await expect(saved()).resolves.toEqual(unchanged);
	});

	it("returns 400 for an invalid update payload", async () => {
		await expect(update("lookup_1", { type: "equipment" })).resolves.toEqual({
			status: 400,
			body: expect.objectContaining({ error: "Invalid request body" }),
		});
		await expect(saved()).resolves.toEqual(unchanged);
	});

	it("updates the lookup and returns success", async () => {
		await expect(
			update("lookup_1", { type: "categories", name: "Strength" }),
		).resolves.toEqual({ status: 200, body: { success: true } });
		await expect(saved()).resolves.toEqual({
			equipment: SEEDED,
			categories: [{ id: "lookup_1", name: "Strength" }, SEEDED[1]],
		});
	});

	it("returns 500 when updating a lookup throws an unexpected error", async () => {
		// Lookup names are unique.
		await expect(
			update("lookup_1", { type: "categories", name: "Second" }),
		).resolves.toEqual({
			status: 500,
			body: { error: "Failed to update lookup" },
		});
		await expect(saved()).resolves.toEqual(unchanged);
	});
});

describe("DELETE /api/admin/lookups/:id", () => {
	it("returns the auth response when admin access fails", async () => {
		signIn("user_123");

		await expect(remove("lookup_1", "?type=equipment")).resolves.toEqual({
			status: 403,
			body: { error: "Forbidden" },
		});
		await expect(saved()).resolves.toEqual(unchanged);
	});

	it("returns 400 for a missing lookup type", async () => {
		await expect(remove("lookup_1", "")).resolves.toEqual({
			status: 400,
			body: expect.objectContaining({ error: "Invalid query parameters" }),
		});
		await expect(saved()).resolves.toEqual(unchanged);
	});

	it("deletes a lookup and returns success", async () => {
		await expect(remove("lookup_1", "?type=equipment")).resolves.toEqual({
			status: 200,
			body: { success: true },
		});
		await expect(saved()).resolves.toEqual({
			equipment: [SEEDED[1]],
			categories: SEEDED,
		});
	});

	it("returns 500 when deleting a lookup throws an unexpected error", async () => {
		// An exercise still uses the equipment.
		await database.db
			.insert(schema.categories)
			.values({ id: "strength", name: "Strength" });
		await addExercise(database.db, {
			id: "curl",
			name: "Curl",
			equipment: "cable",
		});

		await expect(remove("cable", "?type=equipment")).resolves.toEqual({
			status: 500,
			body: { error: "Failed to delete lookup" },
		});
		expect((await saved()).equipment).toContainEqual({
			id: "cable",
			name: "cable",
		});
	});
});

describe.each([
	{ type: "equipment", table: schema.equipment },
	{ type: "categories", table: schema.categories },
	{ type: "muscleGroups", table: schema.muscleGroups },
	{ type: "repetitionUnits", table: schema.repetitionUnits },
	{ type: "weightUnits", table: schema.weightUnits },
])("a built-in lookup in $type", ({ type, table }) => {
	const builtIn = { id: "built_in", name: "kg", catalogKey: "kg" };
	const names = () =>
		database.db.select({ id: table.id, name: table.name }).from(table);

	beforeEach(() => database.db.insert(table).values(builtIn));

	it("can't be renamed", async () => {
		await expect(
			update("built_in", { type, name: "kilograms" }),
		).resolves.toEqual({
			status: 403,
			body: { error: "Built-in entries can't be renamed" },
		});
		await expect(names()).resolves.toContainEqual({
			id: "built_in",
			name: "kg",
		});
	});

	it("can't be deleted, even when nothing uses it", async () => {
		await expect(remove("built_in", `?type=${type}`)).resolves.toEqual({
			status: 403,
			body: { error: "Built-in entries can't be deleted" },
		});
		await expect(names()).resolves.toContainEqual({
			id: "built_in",
			name: "kg",
		});
	});
});
