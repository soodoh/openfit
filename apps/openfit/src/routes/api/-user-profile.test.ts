import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { schema } from "@/db/schema";
import { addGym, addProfile, seedReferenceData } from "@/test/workout-seed";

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

import UserProfileRoute from "@/routes/api/user-profile";

const handlers = UserProfileRoute.options.server?.handlers as {
	GET: (args: { request: Request }) => Promise<Response>;
	PATCH: (args: { request: Request }) => Promise<Response>;
};

function database() {
	if (!fixture.database) {
		throw new Error("test database was not created");
	}
	return fixture.database;
}

async function read() {
	const response = await handlers.GET({
		request: new Request("http://localhost/api/user-profile"),
	});
	return { status: response.status, body: await response.json() };
}

async function update(body: unknown) {
	const response = await handlers.PATCH({
		request: new Request("http://localhost/api/user-profile", {
			method: "PATCH",
			body: JSON.stringify(body),
			headers: { "Content-Type": "application/json" },
		}),
	});
	return { status: response.status, body: await response.json() };
}

const saved = (userId = "user_1") =>
	database().db.query.userProfiles.findFirst({
		where: eq(schema.userProfiles.userId, userId),
	});

const SEEDED_AT = new Date("2026-01-01T00:00:00.000Z");

/** The seeded profile of `user_1`, as saved. */
const SEEDED = {
	id: "user_1_profile",
	userId: "user_1",
	role: "USER" as const,
	theme: "system" as const,
	defaultRepetitionUnitId: "Repetitions",
	defaultWeightUnitId: "kg",
	defaultGymId: "gym_1",
	createdAt: SEEDED_AT,
	updatedAt: SEEDED_AT,
};

beforeEach(async () => {
	vi.clearAllMocks();
	const { db, reset } = database();
	reset();
	await seedReferenceData(db);
	await addGym(db, { id: "gym_1", userId: "user_1", name: "Home Gym" });
	await addGym(db, { id: "gym_2", userId: "user_1", name: "Garage" });
	await addGym(db, { id: "their_gym", userId: "user_2", name: "Elsewhere" });
	await addProfile(db, "user_1", "kg", "Repetitions");
	await addProfile(db, "user_2", "kg", "Repetitions");
	await db
		.update(schema.userProfiles)
		.set({
			defaultGymId: "gym_1",
			createdAt: SEEDED_AT,
			updatedAt: SEEDED_AT,
		})
		.where(eq(schema.userProfiles.userId, "user_1"));
	fixture.getSession.mockResolvedValue({ user: { id: "user_1" } });
});

afterAll(() => database().close());

describe("GET /api/user-profile", () => {
	it("returns null when there is no session", async () => {
		fixture.getSession.mockResolvedValue(null);

		await expect(read()).resolves.toEqual({ status: 200, body: null });
	});

	it("returns null when the user profile is missing", async () => {
		fixture.getSession.mockResolvedValue({ user: { id: "no_profile" } });

		await expect(read()).resolves.toEqual({ status: 200, body: null });
	});

	it("returns the populated profile when it exists", async () => {
		await expect(read()).resolves.toEqual({
			status: 200,
			body: {
				...SEEDED,
				createdAt: SEEDED_AT.toISOString(),
				updatedAt: SEEDED_AT.toISOString(),
				defaultRepetitionUnit: expect.objectContaining({
					name: "Repetitions",
				}),
				defaultWeightUnit: expect.objectContaining({ name: "kg" }),
				defaultGym: expect.objectContaining({
					id: "gym_1",
					name: "Home Gym",
				}),
			},
		});
	});
});

describe("PATCH /api/user-profile", () => {
	it("returns the auth response when nobody is signed in", async () => {
		fixture.getSession.mockResolvedValue(null);

		await expect(update({ theme: "dark" })).resolves.toEqual({
			status: 401,
			body: { error: "Unauthorized" },
		});
		await expect(saved()).resolves.toEqual(SEEDED);
	});

	it("returns 401 when authentication fails unexpectedly", async () => {
		fixture.getSession.mockRejectedValue(new Error("boom"));

		await expect(update({ theme: "dark" })).resolves.toEqual({
			status: 401,
			body: { error: "Unauthorized" },
		});
		await expect(saved()).resolves.toEqual(SEEDED);
	});

	it("returns 404 when the profile is missing", async () => {
		fixture.getSession.mockResolvedValue({ user: { id: "no_profile" } });

		await expect(update({ theme: "dark" })).resolves.toEqual({
			status: 404,
			body: { error: "Profile not found" },
		});
		await expect(saved("no_profile")).resolves.toBeUndefined();
		await expect(saved()).resolves.toEqual(SEEDED);
	});

	it.each([
		{ gym: "does not exist", defaultGymId: "gym_missing" },
		{ gym: "is another user's", defaultGymId: "their_gym" },
	])("returns 400 when the default gym $gym", async ({ defaultGymId }) => {
		await expect(update({ defaultGymId })).resolves.toEqual({
			status: 400,
			body: { error: "Default gym not found" },
		});
		await expect(saved()).resolves.toEqual(SEEDED);
	});

	it("updates only the fields that were provided", async () => {
		const changes = {
			theme: "dark",
			defaultRepetitionUnitId: "Seconds",
			defaultWeightUnitId: "lb",
		};

		const theirs = await saved("user_2");

		const { status, body } = await update(changes);

		expect(status).toBe(200);
		expect(body).toMatchObject({
			...changes,
			defaultGymId: "gym_1",
			defaultRepetitionUnit: { name: "Seconds" },
			defaultWeightUnit: { name: "lb" },
			defaultGym: { id: "gym_1" },
		});
		const profile = await saved();
		expect(profile).toEqual({
			...SEEDED,
			...changes,
			updatedAt: expect.any(Date),
		});
		expect(profile?.updatedAt.getTime()).toBeGreaterThan(SEEDED_AT.getTime());
		await expect(saved("user_2")).resolves.toEqual(theirs);
	});

	it("saves another of the user's gyms as the default", async () => {
		await expect(update({ defaultGymId: "gym_2" })).resolves.toMatchObject({
			status: 200,
			body: { defaultGym: { id: "gym_2" } },
		});
		await expect(saved()).resolves.toMatchObject({ defaultGymId: "gym_2" });
	});

	it("allows clearing the default gym with null", async () => {
		await expect(update({ defaultGymId: null })).resolves.toMatchObject({
			status: 200,
			body: { defaultGymId: null, defaultGym: null },
		});
		await expect(saved()).resolves.toMatchObject({ defaultGymId: null });
	});

	it("returns 500 when updating the profile throws an unexpected error", async () => {
		// No such unit, so the foreign key rejects the update.
		await expect(update({ defaultWeightUnitId: "stone" })).resolves.toEqual({
			status: 500,
			body: { error: "Failed to update profile" },
		});
		await expect(saved()).resolves.toEqual(SEEDED);
	});

	it("returns the error response thrown for an invalid body", async () => {
		await expect(update({})).resolves.toMatchObject({
			status: 400,
			body: { error: "Invalid request body" },
		});
		await expect(saved()).resolves.toEqual(SEEDED);
	});
});
