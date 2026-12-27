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

import AdminUsersDetailRoute from "@/routes/api/admin/users.$id";

const handlers = AdminUsersDetailRoute.options.server?.handlers as {
	PATCH: (args: {
		request: Request;
		params: Record<string, string>;
	}) => Promise<Response>;
};

function signIn(userId: string) {
	fixture.getSession.mockResolvedValue({ user: { id: userId } });
}

async function setRole(id: string, role: string) {
	const response = await handlers.PATCH({
		request: new Request(`http://localhost/api/admin/users/${id}`, {
			method: "PATCH",
			body: JSON.stringify({ role }),
			headers: { "Content-Type": "application/json" },
		}),
		params: { id },
	});
	return { status: response.status, body: await response.json() };
}

/** Each user's saved role. */
async function savedRoles() {
	const profiles = await database.db.query.userProfiles.findMany();
	return Object.fromEntries(
		profiles.map((profile) => [profile.userId, profile.role]),
	);
}

const SEEDED_ROLES = { admin_123: "ADMIN", user_1: "USER", user_2: "USER" };

describe("PATCH /api/admin/users/:id", () => {
	beforeEach(async () => {
		vi.clearAllMocks();
		const { db, reset } = database;
		reset();
		await addUser(db, { id: "admin_123", role: "ADMIN" });
		await addUser(db, { id: "user_1", role: "USER" });
		await addUser(db, { id: "user_2", role: "USER" });
		signIn("admin_123");
	});

	afterAll(() => database.close());

	it("returns the auth response when admin access is denied", async () => {
		signIn("user_1");

		await expect(setRole("user_1_profile", "ADMIN")).resolves.toEqual({
			status: 403,
			body: { error: "Forbidden" },
		});
		await expect(savedRoles()).resolves.toEqual(SEEDED_ROLES);
	});

	it("returns 400 for an invalid role payload", async () => {
		await expect(setRole("user_1_profile", "ROOT")).resolves.toEqual({
			status: 400,
			body: expect.objectContaining({ error: "Invalid request body" }),
		});
		await expect(savedRoles()).resolves.toEqual(SEEDED_ROLES);
	});

	it("returns 404 when the user profile is not found", async () => {
		await expect(setRole("profile_missing", "ADMIN")).resolves.toEqual({
			status: 404,
			body: { error: "User not found" },
		});
		await expect(savedRoles()).resolves.toEqual(SEEDED_ROLES);
	});

	it("updates the role and returns the updated profile", async () => {
		await expect(setRole("user_1_profile", "ADMIN")).resolves.toEqual({
			status: 200,
			body: expect.objectContaining({
				id: "user_1_profile",
				userId: "user_1",
				role: "ADMIN",
			}),
		});
		await expect(savedRoles()).resolves.toEqual({
			...SEEDED_ROLES,
			user_1: "ADMIN",
		});
	});

	it("leaves the user's body weight out of the response", async () => {
		database.sqlite.exec(
			"update user_profiles set body_weight = 80, body_weight_unit = 'kg'",
		);

		const { body } = await setRole("user_1_profile", "ADMIN");

		expect(body).not.toHaveProperty("bodyWeight");
		expect(body).not.toHaveProperty("bodyWeightUnit");
	});

	it("returns 500 when an unexpected update error occurs", async () => {
		database.sqlite.exec(
			"create temp trigger fail_profile before update on user_profiles begin select raise(abort, 'boom'); end",
		);
		try {
			await expect(setRole("user_1_profile", "ADMIN")).resolves.toEqual({
				status: 500,
				body: { error: "Failed to update user" },
			});
		} finally {
			database.sqlite.exec("drop trigger fail_profile");
		}
	});
});
