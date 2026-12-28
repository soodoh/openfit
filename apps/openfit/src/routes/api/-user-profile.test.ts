import { eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { schema } from "@/db/schema";
import type { BodyWeight } from "@/lib/body-weight";
import { database } from "@/test/db-mock";
import {
	addGym,
	addProfile,
	addSession,
	seedReferenceData,
} from "@/test/workout-seed";

const fixture = vi.hoisted(() => ({
	getSession: vi.fn(),
}));

vi.mock("@/db", () => import("@/test/db-mock"));

vi.mock("@/lib/auth", () => ({
	auth: { api: { getSession: fixture.getSession } },
}));

import UserProfileRoute from "@/routes/api/user-profile";

const handlers = UserProfileRoute.options.server?.handlers as {
	GET: (args: { request: Request }) => Promise<Response>;
	PATCH: (args: { request: Request }) => Promise<Response>;
};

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
	database.db.query.userProfiles.findFirst({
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
	bodyWeight: null,
	bodyWeightUnit: null,
	createdAt: SEEDED_AT,
	updatedAt: SEEDED_AT,
};

beforeEach(async () => {
	vi.clearAllMocks();
	const { db, reset } = database;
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
	// No response may send these.
	for (const table of [schema.repetitionUnits, schema.weightUnits]) {
		await db.update(table).set({
			catalogKey: sql`lower(${table.name})`,
			retiredAt: SEEDED_AT,
		});
	}
	fixture.getSession.mockResolvedValue({ user: { id: "user_1" } });
});

afterAll(() => database.close());

/** A seeded unit as the route sends it: without what only the sync uses. */
const unit = (name: string) => ({
	id: name,
	name,
	createdAt: expect.any(String),
});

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
				defaultRepetitionUnit: unit("Repetitions"),
				defaultWeightUnit: unit("kg"),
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
			defaultGym: { id: "gym_1" },
		});
		expect(body.defaultRepetitionUnit).toEqual(unit("Seconds"));
		expect(body.defaultWeightUnit).toEqual(unit("lb"));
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

	it("sets, changes and clears the body weight", async () => {
		await expect(
			update({ bodyWeight: 80.5, bodyWeightUnit: "kg" }),
		).resolves.toMatchObject({
			status: 200,
			body: { bodyWeight: 80.5, bodyWeightUnit: "kg" },
		});
		await expect(read()).resolves.toMatchObject({
			body: { bodyWeight: 80.5, bodyWeightUnit: "kg" },
		});

		await update({ bodyWeight: 180, bodyWeightUnit: "lb" });
		await expect(saved()).resolves.toMatchObject({
			bodyWeight: 180,
			bodyWeightUnit: "lb",
		});

		await expect(
			update({ bodyWeight: null, bodyWeightUnit: null }),
		).resolves.toMatchObject({
			status: 200,
			body: { bodyWeight: null, bodyWeightUnit: null },
		});
		await expect(saved()).resolves.toMatchObject({
			bodyWeight: null,
			bodyWeightUnit: null,
		});
	});

	it("keeps the body weight and its unit when the default weight unit changes", async () => {
		await update({ bodyWeight: 80, bodyWeightUnit: "kg" });

		await update({ defaultWeightUnitId: "lb" });

		await expect(saved()).resolves.toMatchObject({
			defaultWeightUnitId: "lb",
			bodyWeight: 80,
			bodyWeightUnit: "kg",
		});
	});

	it.each([
		{ request: "a weight without a unit", body: { bodyWeight: 80 } },
		{ request: "a unit without a weight", body: { bodyWeightUnit: "kg" } },
		{ request: "zero", body: { bodyWeight: 0, bodyWeightUnit: "kg" } },
		{
			request: "a negative weight",
			body: { bodyWeight: -80, bodyWeightUnit: "kg" },
		},
	])("returns 400 for $request, saving nothing", async ({ body }) => {
		await expect(update({ theme: "dark", ...body })).resolves.toMatchObject({
			status: 400,
			body: { error: "Invalid request body" },
		});
		await expect(saved()).resolves.toEqual(SEEDED);
	});

	it("returns 400 for a weight too large to be finite", async () => {
		const response = await handlers.PATCH({
			request: new Request("http://localhost/api/user-profile", {
				method: "PATCH",
				// `JSON.stringify` cannot write an infinite number, but JSON can.
				body: '{"bodyWeight":1e999,"bodyWeightUnit":"kg"}',
				headers: { "Content-Type": "application/json" },
			}),
		});

		expect(response.status).toBe(400);
		await expect(saved()).resolves.toEqual(SEEDED);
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

describe("PATCH /api/user-profile with a workout in progress", () => {
	const START = new Date("2026-04-12T10:00:00.000Z");
	const NONE: BodyWeight = { bodyWeight: null, bodyWeightUnit: null };
	const KG_80: BodyWeight = { bodyWeight: 80, bodyWeightUnit: "kg" };
	const LB_180: BodyWeight = { bodyWeight: 180, bodyWeightUnit: "lb" };

	/** Every session's body weight, by session id. */
	const sessionWeights = () =>
		Object.fromEntries(
			database.db
				.select()
				.from(schema.workoutSessions)
				.all()
				.map(({ id, bodyWeight, bodyWeightUnit }) => [
					id,
					{ bodyWeight, bodyWeightUnit },
				]),
		);
	const addActive = (bodyWeight: BodyWeight, id = "active", at = START) =>
		addSession(database.db, {
			id,
			userId: "user_1",
			startTime: at,
			endTime: null,
			groups: [],
			...bodyWeight,
		});

	beforeEach(async () => {
		await addSession(database.db, {
			id: "finished",
			userId: "user_1",
			startTime: new Date(START.getTime() + 86_400_000),
			groups: [],
		});
		await addSession(database.db, {
			id: "theirs",
			userId: "user_2",
			startTime: START,
			endTime: null,
			groups: [],
		});
	});

	it("fills the active session that has no body weight, and no other", async () => {
		await addActive(NONE);

		await expect(update(LB_180)).resolves.toMatchObject({
			status: 200,
			body: LB_180,
		});

		expect(sessionWeights()).toEqual({
			active: LB_180,
			finished: NONE,
			theirs: NONE,
		});
	});

	it("keeps the active session's own body weight", async () => {
		await addActive(KG_80);

		await update(LB_180);

		expect(sessionWeights()).toMatchObject({ active: KG_80 });
	});

	it("fills one that was cleared, once the profile's value or unit changes", async () => {
		await update(KG_80);
		await addActive(NONE);

		await update({ bodyWeight: 80, bodyWeightUnit: "lb" });

		expect(sessionWeights()).toMatchObject({
			active: { bodyWeight: 80, bodyWeightUnit: "lb" },
		});
	});

	it.each([
		{ request: "another setting is saved", body: { theme: "dark" } },
		{
			request: "the same body weight is sent again",
			body: { theme: "dark", ...KG_80 },
		},
		{ request: "the profile's is cleared", body: NONE },
	])("fills nothing when $request", async ({ body }) => {
		await update(KG_80);
		await addActive(NONE);

		await expect(update(body)).resolves.toMatchObject({ status: 200 });

		expect(sessionWeights()).toMatchObject({ active: NONE });
	});

	it("leaves the active session's value when the profile's is cleared", async () => {
		await update(KG_80);
		await addActive(KG_80);

		await update(NONE);

		expect(sessionWeights()).toMatchObject({ active: KG_80 });
	});

	// Two workouts in progress were possible before a second one was rejected.
	it("fills only the workout shown as the current one", async () => {
		await addActive(NONE, "older");
		await addActive(KG_80, "current", new Date(START.getTime() + 1000));

		await update(LB_180);

		expect(sessionWeights()).toMatchObject({ older: NONE, current: KG_80 });
	});

	it("saves neither the profile nor the session when filling fails", async () => {
		await addActive(NONE);
		database.sqlite.exec(
			"create temp trigger fail_fill before update on workout_sessions begin select raise(abort, 'boom'); end",
		);
		try {
			await expect(update({ theme: "dark", ...KG_80 })).resolves.toEqual({
				status: 500,
				body: { error: "Failed to update profile" },
			});
		} finally {
			database.sqlite.exec("drop trigger fail_fill");
		}

		await expect(saved()).resolves.toEqual(SEEDED);
		expect(sessionWeights()).toMatchObject({ active: NONE });
	});
});
