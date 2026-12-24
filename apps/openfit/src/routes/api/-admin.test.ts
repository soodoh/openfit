import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Role } from "@/db/schema/user-data";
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

import AdminUsersRoute from "@/routes/api/admin/users";

const handlers = AdminUsersRoute.options.server?.handlers as {
	GET: (args: { request: Request }) => Promise<Response>;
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

async function list(query = "") {
	const response = await handlers.GET({
		request: new Request(`http://localhost/api/admin/users${query}`),
	});
	return { status: response.status, body: await response.json() };
}

/** A user's profile as the list sends it. */
const item = (userId: string, email: string, role: Role = "USER") => ({
	id: `${userId}_profile`,
	userId,
	email,
	role,
});

/** The search term sits mid-email, so a search anchored to the start finds none. */
const ATHLETES = Array.from({ length: 9 }, (_, index) =>
	item(`user_${index + 1}`, `team.athlete${index + 1}@example.com`),
);
const ADMIN = item("admin_123", "admin_123@example.com", "ADMIN");
const COACH = item("coach", "coach@example.com");
/** Every user with a profile. */
const EVERYONE = [ADMIN, COACH, ...ATHLETES];

/** The items in a stable order, since the route doesn't order them. */
const sorted = (items: { id: string }[]) =>
	items.toSorted((a, b) => a.id.localeCompare(b.id));

describe("GET /api/admin/users", () => {
	beforeEach(async () => {
		vi.clearAllMocks();
		const { db, reset } = database();
		reset();
		for (const { userId, email, role } of EVERYONE) {
			await addUser(db, { id: userId, email, role });
		}
		await addUser(db, {
			id: "no_profile",
			email: "athlete.no.profile@example.com",
		});
		signIn("admin_123");
	});

	afterAll(() => database().close());

	it("returns the auth response when admin access fails", async () => {
		signIn("coach");

		await expect(list()).resolves.toEqual({
			status: 403,
			body: { error: "Forbidden" },
		});
	});

	it("returns 500 when admin access throws unexpectedly", async () => {
		fixture.getSession.mockRejectedValueOnce(new Error("boom"));

		await expect(list()).resolves.toEqual({
			status: 500,
			body: { error: "Failed to fetch users" },
		});
	});

	it("returns a paginated user list", async () => {
		const pages = await Promise.all(
			[1, 2, 3].map((page) => list(`?page=${page}&pageSize=3&search=athlete`)),
		);

		expect(pages[1]).toEqual({
			status: 200,
			body: {
				items: expect.any(Array),
				total: 9,
				page: 2,
				pageSize: 3,
			},
		});
		expect(pages.map((page) => page.body.items.length)).toEqual([3, 3, 3]);
		expect(sorted(pages.flatMap((page) => page.body.items))).toEqual(ATHLETES);
	});

	it("returns 400 for invalid pagination query parameters", async () => {
		await expect(list("?page=0")).resolves.toEqual({
			status: 400,
			body: expect.objectContaining({ error: "Invalid query parameters" }),
		});
	});

	it("returns 500 when fetching users throws an unexpected error", async () => {
		await whileTableIsMissing(database().sqlite, "users", async () => {
			await expect(list()).resolves.toEqual({
				status: 500,
				body: { error: "Failed to fetch users" },
			});
		});
	});

	it("uses default pagination and leaves the query unfiltered when search is blank", async () => {
		const first = await list("?search=");
		const second = await list("?page=2");

		expect(first).toEqual({
			status: 200,
			body: { items: expect.any(Array), total: 11, page: 1, pageSize: 10 },
		});
		expect(first.body.items).toHaveLength(10);
		expect(sorted([...first.body.items, ...second.body.items])).toEqual(
			sorted(EVERYONE),
		);
	});
});
