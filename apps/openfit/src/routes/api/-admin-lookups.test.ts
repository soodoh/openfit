import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { schema } from "@/db/schema";
import { whileTableIsMissing } from "@/test/test-db";
import { addUser } from "@/test/workout-seed";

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

import AdminLookupsRoute from "@/routes/api/admin/lookups";

const handlers = AdminLookupsRoute.options.server?.handlers as {
	GET: (args: { request: Request }) => Promise<Response>;
	POST: (args: { request: Request }) => Promise<Response>;
};

function database() {
	if (!fixture.database) {
		throw new Error("test database was not created");
	}
	return fixture.database;
}

function signIn(userId: string) {
	fixture.getSession.mockResolvedValue({ user: { id: userId } });
}

const CREATED_AT = new Date("2026-01-01T00:00:00.000Z");

/**
 * Lookup rows for `names`, given in name order. Their ids sort the other way, so
 * ordering by the wrong column shows.
 */
const lookupRows = (names: string[]) =>
	names.map((name, index) => ({
		id: `lookup_${99 - index}`,
		name,
		createdAt: CREATED_AT,
	}));
/** A row as the route sends it. */
const sent = (row: ReturnType<typeof lookupRows>[number]) => ({
	...row,
	createdAt: row.createdAt.toISOString(),
});

async function list(query: string) {
	const response = await handlers.GET({
		request: new Request(`http://localhost/api/admin/lookups${query}`),
	});
	return { status: response.status, body: await response.json() };
}

async function create(body: unknown) {
	const response = await handlers.POST({
		request: new Request("http://localhost/api/admin/lookups", {
			method: "POST",
			body: JSON.stringify(body),
			headers: { "Content-Type": "application/json" },
		}),
	});
	return { status: response.status, body: await response.json() };
}

const savedEquipment = () => database().db.select().from(schema.equipment);

beforeEach(async () => {
	vi.clearAllMocks();
	database().reset();
	await addUser(database().db, { id: "admin_123", role: "ADMIN" });
	await addUser(database().db, { id: "user_123", role: "USER" });
	signIn("admin_123");
});

afterAll(() => database().close());

describe("GET /api/admin/lookups", () => {
	it("returns the auth response when admin access fails", async () => {
		signIn("user_123");

		await expect(list("?type=equipment")).resolves.toEqual({
			status: 403,
			body: { error: "Forbidden" },
		});
	});

	it("returns 400 for an invalid query string", async () => {
		await expect(list("?page=2")).resolves.toEqual({
			status: 400,
			body: expect.objectContaining({ error: "Invalid query parameters" }),
		});
	});

	it("returns a paginated filtered lookup list", async () => {
		const cables = lookupRows(
			[1, 2, 3, 4, 5, 6, 7].map((number) => `Low Cable ${number}`),
		);
		// The search matches anywhere in the name, but not this id.
		const bench = { id: "cable_bench", name: "Bench", createdAt: CREATED_AT };
		// Inserted out of name order.
		await database()
			.db.insert(schema.equipment)
			.values([bench, ...cables.toReversed()]);

		await expect(
			list("?type=equipment&page=2&pageSize=3&search=cable"),
		).resolves.toEqual({
			status: 200,
			body: {
				items: cables.slice(3, 6).map(sent),
				total: 7,
				page: 2,
				pageSize: 3,
			},
		});
	});

	it("returns 500 when fetching lookups throws an unexpected error", async () => {
		await whileTableIsMissing(database().sqlite, "equipment", async () => {
			await expect(list("?type=equipment")).resolves.toEqual({
				status: 500,
				body: { error: "Failed to fetch lookups" },
			});
		});
	});

	it("uses default pagination without search filtering", async () => {
		const names = Array.from(
			{ length: 11 },
			(_, index) => `Category ${String(index + 1).padStart(2, "0")}`,
		);
		const rows = lookupRows(names);
		await database().db.insert(schema.categories).values(rows.toReversed());

		await expect(list("?type=categories")).resolves.toEqual({
			status: 200,
			body: {
				items: rows.slice(0, 10).map(sent),
				total: 11,
				page: 1,
				pageSize: 10,
			},
		});
	});
});

describe("POST /api/admin/lookups", () => {
	it("returns the auth response when admin access fails", async () => {
		signIn("user_123");

		await expect(
			create({ type: "equipment", name: "Cable Machine" }),
		).resolves.toEqual({ status: 403, body: { error: "Forbidden" } });
		await expect(savedEquipment()).resolves.toEqual([]);
	});

	it("returns 400 for an invalid create payload", async () => {
		await expect(create({ type: "equipment" })).resolves.toEqual({
			status: 400,
			body: expect.objectContaining({ error: "Invalid request body" }),
		});
		await expect(savedEquipment()).resolves.toEqual([]);
	});

	it("creates a lookup and returns the generated id", async () => {
		const response = await create({
			type: "equipment",
			name: "Cable Machine",
		});

		expect(response).toEqual({
			status: 200,
			body: { id: expect.any(String) },
		});
		await expect(savedEquipment()).resolves.toEqual([
			{
				id: response.body.id,
				name: "Cable Machine",
				createdAt: expect.any(Date),
			},
		]);
	});

	it("returns 500 when creating a lookup throws an unexpected error", async () => {
		await database()
			.db.insert(schema.equipment)
			.values(lookupRows(["Cable Machine"]));

		// Lookup names are unique.
		await expect(
			create({ type: "equipment", name: "Cable Machine" }),
		).resolves.toEqual({
			status: 500,
			body: { error: "Failed to create lookup" },
		});
	});
});
