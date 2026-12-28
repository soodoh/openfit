import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { schema } from "@/db/schema";
import { database } from "@/test/db-mock";

const fixture = vi.hoisted(() => ({
	getSession: vi.fn(),
}));

vi.mock("@/db", () => import("@/test/db-mock"));

vi.mock("@/lib/auth", () => ({
	auth: { api: { getSession: fixture.getSession } },
}));

import SimilarExercisesRoute from "@/routes/api/exercises/similar";

const handlers = SimilarExercisesRoute.options.server?.handlers as {
	GET: (args: { request: Request }) => Promise<Response>;
};

async function seedFixture() {
	const { db } = database;
	await db
		.insert(schema.users)
		.values([{ id: "user_1", name: "User One", email: "u1@example.com" }]);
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
		{ id: "triceps", name: "Triceps" },
	]);
}

beforeEach(async () => {
	database.reset();
	await seedFixture();
	fixture.getSession.mockReset();
	fixture.getSession.mockResolvedValue(null);
});

afterAll(() => {
	database.close();
});

describe("GET /api/exercises/similar", () => {
	it("returns 400 for an invalid query string", async () => {
		const response = await handlers.GET({
			request: new Request("http://localhost/api/exercises/similar?limit=0"),
		});

		expect(response.status).toBe(400);
		await expect(response.json()).resolves.toEqual(
			expect.objectContaining({ error: "Invalid query parameters" }),
		);
	});

	it("returns an empty array when primaryMuscleIds is omitted", async () => {
		const { db } = database;
		await db.insert(schema.exercises).values({
			id: "ex_1",
			name: "Bench Press",
			categoryId: "strength",
		});

		const response = await handlers.GET({
			request: new Request("http://localhost/api/exercises/similar?q=Press"),
		});

		expect(response.status).toBe(200);
		await expect(response.json()).resolves.toEqual([]);
	});

	it("returns similar exercises filtered by muscles, equipment, exclude, and visibility", async () => {
		const { db } = database;
		await db.insert(schema.exercises).values([
			{
				id: "ex_excluded",
				name: "Barbell Press 1",
				categoryId: "strength",
				equipmentId: "barbell",
			},
			{
				id: "ex_barbell",
				name: "Barbell Press 2",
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
				id: "ex_custom",
				name: "Custom Press",
				categoryId: "strength",
				equipmentId: "barbell",
				createdByUserId: "user_1",
			},
		]);
		await db.insert(schema.exercisePrimaryMuscles).values([
			{ id: "pm_1", exerciseId: "ex_excluded", muscleGroupId: "chest" },
			{ id: "pm_2", exerciseId: "ex_barbell", muscleGroupId: "chest" },
			{ id: "pm_3", exerciseId: "ex_barbell", muscleGroupId: "triceps" },
			{ id: "pm_4", exerciseId: "ex_bodyweight", muscleGroupId: "chest" },
			{ id: "pm_5", exerciseId: "ex_dumbbell", muscleGroupId: "chest" },
			{ id: "pm_6", exerciseId: "ex_custom", muscleGroupId: "chest" },
		]);

		fixture.getSession.mockResolvedValue({ user: { id: "user_1" } });
		const response = await handlers.GET({
			request: new Request(
				"http://localhost/api/exercises/similar?q=Press&equipmentIds=barbell&primaryMuscleIds=chest&primaryMuscleIds=triceps&exclude=ex_excluded&limit=5",
			),
		});

		expect(response.status).toBe(200);
		const items = (await response.json()) as Array<{
			id: string;
			primaryMuscleIds: string[];
		}>;
		expect(items.map((item) => item.id)).toEqual([
			"ex_barbell",
			"ex_bodyweight",
			"ex_custom",
		]);
		expect(items[0]?.primaryMuscleIds).toEqual(["chest", "triceps"]);
	});

	it("finds built-in exercises by alias and unbroken-or-not name, within the other filters", async () => {
		const { db } = database;
		await db.insert(schema.exercises).values(
			[
				{ id: "barbell_rdl", name: "Barbell Romanian Deadlift" },
				{ id: "dumbbell_rdl", name: "Dumbbell Romanian Deadlift" },
				{ id: "pullup", name: "Pull-Up", equipmentId: null },
			].map((exercise) => ({
				equipmentId: "barbell",
				...exercise,
				catalogKey: exercise.id.replace("_", "-"),
				categoryId: "strength",
			})),
		);
		await db.insert(schema.exercisePrimaryMuscles).values(
			["barbell_rdl", "dumbbell_rdl", "pullup"].map((exerciseId) => ({
				id: `pm_${exerciseId}`,
				exerciseId,
				muscleGroupId: "chest",
			})),
		);
		await db.insert(schema.exerciseAliases).values(
			["barbell_rdl", "dumbbell_rdl"].map((exerciseId) => ({
				id: `alias_${exerciseId}`,
				exerciseId,
				alias: "RDL",
				normalizedAlias: "rdl",
			})),
		);
		const search = async (q: string) => {
			const response = await handlers.GET({
				request: new Request(
					`http://localhost/api/exercises/similar?q=${q}&primaryMuscleIds=chest&equipmentIds=barbell&exclude=dumbbell_rdl`,
				),
			});
			expect(response.status).toBe(200);
			const items = (await response.json()) as Array<{ id: string }>;
			return items.map(({ id }) => id);
		};

		await expect(search("RDL")).resolves.toEqual(["barbell_rdl"]);
		await expect(search("pullup")).resolves.toEqual(["pullup"]);
	});

	it("returns 500 when loading similar exercises fails unexpectedly", async () => {
		const { sqlite } = database;
		sqlite.exec("alter table exercises rename to exercises_away");
		let response: Response;
		try {
			response = await handlers.GET({
				request: new Request(
					"http://localhost/api/exercises/similar?primaryMuscleIds=chest",
				),
			});
		} finally {
			sqlite.exec("alter table exercises_away rename to exercises");
		}

		expect(response.status).toBe(500);
		await expect(response.json()).resolves.toEqual({
			error: "Failed to load similar exercises",
		});
	});
});
