import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { schema } from "@/db/schema";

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

import SearchExercisesRoute from "@/routes/api/exercises/search";

const handlers = SearchExercisesRoute.options.server?.handlers as {
	GET: (args: { request: Request }) => Promise<Response>;
};

function database() {
	if (!fixture.database) {
		throw new Error("test database was not created");
	}
	return fixture.database;
}

async function seedFixture() {
	const { db } = database();
	await db.insert(schema.users).values([
		{ id: "user_1", name: "User One", email: "u1@example.com" },
		{ id: "user_2", name: "User Two", email: "u2@example.com" },
	]);
	await db.insert(schema.categories).values({
		id: "strength",
		name: "Strength",
	});
	await db.insert(schema.equipment).values([
		{ id: "barbell", name: "Barbell" },
		{ id: "dumbbell", name: "Dumbbell" },
	]);
	await db.insert(schema.muscleGroups).values([
		{ id: "chest", name: "Chest" },
		{ id: "core", name: "Core" },
	]);
}

beforeEach(async () => {
	database().reset();
	await seedFixture();
	fixture.getSession.mockReset();
	fixture.getSession.mockResolvedValue(null);
});

afterAll(() => {
	database().close();
});

describe("GET /api/exercises/search", () => {
	it("returns 400 for an invalid query string", async () => {
		const response = await handlers.GET({
			request: new Request("http://localhost/api/exercises/search?limit=0"),
		});

		expect(response.status).toBe(400);
		await expect(response.json()).resolves.toEqual(
			expect.objectContaining({ error: "Invalid query parameters" }),
		);
	});

	it("returns matching exercises filtered by term, equipment (plus bodyweight), and viewer visibility", async () => {
		const { db } = database();
		await db.insert(schema.exercises).values([
			{
				id: "ex_barbell",
				name: "Barbell Bench Press",
				categoryId: "strength",
				equipmentId: "barbell",
			},
			{
				id: "ex_bodyweight",
				name: "Bodyweight Press",
				categoryId: "strength",
				equipmentId: null,
			},
			{
				id: "ex_dumbbell",
				name: "Dumbbell Press",
				categoryId: "strength",
				equipmentId: "dumbbell",
			},
			{
				id: "ex_custom_u1",
				name: "Custom Press",
				categoryId: "strength",
				equipmentId: "barbell",
				createdByUserId: "user_1",
			},
			{
				id: "ex_custom_u2",
				name: "Private Press",
				categoryId: "strength",
				equipmentId: "barbell",
				createdByUserId: "user_2",
			},
		]);
		await db.insert(schema.exercisePrimaryMuscles).values([
			{ id: "pm_1", exerciseId: "ex_barbell", muscleGroupId: "chest" },
			{ id: "pm_2", exerciseId: "ex_bodyweight", muscleGroupId: "core" },
		]);
		await db.insert(schema.exerciseImages).values({
			id: "img_1",
			exerciseId: "ex_barbell",
			path: "/api/uploads/barbell.jpg",
			order: 0,
		});

		const anonRes = await handlers.GET({
			request: new Request(
				"http://localhost/api/exercises/search?q=Press&equipmentIds=barbell&limit=5",
			),
		});
		expect(anonRes.status).toBe(200);
		await expect(anonRes.json()).resolves.toEqual([
			expect.objectContaining({
				id: "ex_barbell",
				imageUrl: "/api/uploads/barbell.jpg",
				primaryMuscleIds: ["chest"],
			}),
			expect.objectContaining({
				id: "ex_bodyweight",
				primaryMuscleIds: ["core"],
			}),
		]);

		fixture.getSession.mockResolvedValue({ user: { id: "user_1" } });
		const userRes = await handlers.GET({
			request: new Request(
				"http://localhost/api/exercises/search?q=Press&equipmentIds=barbell&limit=5",
			),
		});
		expect(userRes.status).toBe(200);
		const userItems = (await userRes.json()) as Array<{ id: string }>;
		expect(userItems.map((item) => item.id)).toEqual([
			"ex_barbell",
			"ex_bodyweight",
			"ex_custom_u1",
		]);
	});

	it("returns 500 when searching exercises fails unexpectedly", async () => {
		const { sqlite } = database();
		sqlite.exec("alter table exercises rename to exercises_away");
		let response: Response;
		try {
			response = await handlers.GET({
				request: new Request("http://localhost/api/exercises/search?q=press"),
			});
		} finally {
			sqlite.exec("alter table exercises_away rename to exercises");
		}

		expect(response.status).toBe(500);
		await expect(response.json()).resolves.toEqual({
			error: "Failed to search exercises",
		});
	});
});
