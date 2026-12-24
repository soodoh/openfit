import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { database } from "@/test/db-mock";
import { addUser } from "@/test/workout-seed";

const fixture = vi.hoisted(() => ({
	getSession: vi.fn(),
}));

vi.mock("@/db", () => import("@/test/db-mock"));

vi.mock("@/lib/auth", () => ({
	auth: { api: { getSession: fixture.getSession } },
}));

import AdminCheckRoute from "@/routes/api/admin/check";

const handlers = AdminCheckRoute.options.server?.handlers as {
	GET: (args: { request: Request }) => Promise<Response>;
};

function signIn(userId: string) {
	fixture.getSession.mockResolvedValue({ user: { id: userId } });
}

async function check() {
	const response = await handlers.GET({
		request: new Request("http://localhost/api/admin/check"),
	});
	return { status: response.status, body: await response.json() };
}

describe("GET /api/admin/check", () => {
	beforeEach(async () => {
		vi.clearAllMocks();
		database.reset();
		// Another admin's profile must not make the caller one.
		await addUser(database.db, { id: "other_admin", role: "ADMIN" });
		signIn("user_123");
	});

	afterAll(() => database.close());

	it("returns the auth response when nobody is signed in", async () => {
		fixture.getSession.mockResolvedValue(null);

		await expect(check()).resolves.toEqual({
			status: 401,
			body: { error: "Unauthorized" },
		});
	});

	it("returns isAdmin false when auth throws a non-response error", async () => {
		fixture.getSession.mockRejectedValue(new Error("boom"));

		await expect(check()).resolves.toEqual({
			status: 401,
			body: { isAdmin: false },
		});
	});

	it("returns true when the current profile is an admin", async () => {
		await addUser(database.db, { id: "user_123", role: "ADMIN" });

		await expect(check()).resolves.toEqual({
			status: 200,
			body: { isAdmin: true },
		});
	});

	it("returns false when the current profile is missing", async () => {
		await addUser(database.db, { id: "user_123" });

		await expect(check()).resolves.toEqual({
			status: 200,
			body: { isAdmin: false },
		});
	});

	it("returns false when the current profile is not an admin", async () => {
		await addUser(database.db, { id: "user_123", role: "USER" });

		await expect(check()).resolves.toEqual({
			status: 200,
			body: { isAdmin: false },
		});
	});
});
