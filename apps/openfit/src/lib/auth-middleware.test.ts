import { afterAll, assert, beforeEach, describe, expect, it, vi } from "vitest";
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

import {
	checkSignedIn,
	getOptionalSession,
	getSession,
	requireAdmin,
	requireAuth,
} from "./auth-middleware";

function database() {
	if (!fixture.database) {
		throw new Error("test database was not created");
	}
	return fixture.database;
}

const sessionFor = (userId: string) => ({
	user: { id: userId },
	session: { id: "session_123" },
});

describe("auth-middleware", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		database().reset();
	});

	afterAll(() => database().close());

	it("loads the session from request headers", async () => {
		const request = new Request("http://localhost/api/example", {
			headers: { Cookie: "session=abc" },
		});
		const session = sessionFor("user_123");
		fixture.getSession.mockResolvedValue(session);

		await expect(getSession(request)).resolves.toBe(session);
		expect(fixture.getSession).toHaveBeenCalledWith({
			headers: request.headers,
		});
		await expect(getOptionalSession(request)).resolves.toBe(session);
	});

	it("throws a 401 response when auth is required but no session exists", async () => {
		fixture.getSession.mockResolvedValue(null);

		const thrown = await requireAuth(
			new Request("http://localhost/api/protected"),
		).catch((error: unknown) => error);

		assert(thrown instanceof Response, "expected a thrown Response");
		expect(thrown.status).toBe(401);
		await expect(thrown.json()).resolves.toEqual({ error: "Unauthorized" });
	});

	describe("checkSignedIn", () => {
		const request = new Request("http://localhost/api/protected");

		it("returns the session for a signed-in request", async () => {
			const session = sessionFor("user_123");
			fixture.getSession.mockResolvedValue(session);

			await expect(checkSignedIn(request)).resolves.toEqual({ session });
		});

		it("returns the 401 response when nobody is signed in", async () => {
			fixture.getSession.mockResolvedValue(null);

			const result = await checkSignedIn(request);

			expect(result.session).toBeUndefined();
			expect(result.response?.status).toBe(401);
			await expect(result.response?.json()).resolves.toEqual({
				error: "Unauthorized",
			});
		});

		it("returns a 401 response when the session lookup throws", async () => {
			fixture.getSession.mockRejectedValue(new Error("auth failed"));

			const result = await checkSignedIn(request);

			expect(result.response?.status).toBe(401);
			await expect(result.response?.json()).resolves.toEqual({
				error: "Unauthorized",
			});
		});
	});

	it("returns the session for admin users", async () => {
		await addUser(database().db, { id: "user_123", role: "USER" });
		await addUser(database().db, { id: "admin_123", role: "ADMIN" });
		const session = sessionFor("admin_123");
		fixture.getSession.mockResolvedValue(session);

		await expect(
			requireAdmin(new Request("http://localhost/api/admin")),
		).resolves.toBe(session);
	});

	it.each([
		{ profile: "missing", role: undefined },
		{ profile: "not an admin's", role: "USER" as const },
	])("throws a 403 response when the profile is $profile", async ({ role }) => {
		await addUser(database().db, { id: "admin_123", role: "ADMIN" });
		await addUser(database().db, { id: "user_123", role });
		fixture.getSession.mockResolvedValue(sessionFor("user_123"));

		const thrown = await requireAdmin(
			new Request("http://localhost/api/admin"),
		).catch((error: unknown) => error);

		assert(thrown instanceof Response, "expected a thrown Response");
		expect(thrown.status).toBe(403);
		await expect(thrown.json()).resolves.toEqual({ error: "Forbidden" });
	});
});
