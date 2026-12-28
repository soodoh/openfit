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

import SearchExercisesRoute from "@/routes/api/exercises/search";

const handlers = SearchExercisesRoute.options.server?.handlers as {
	GET: (args: { request: Request }) => Promise<Response>;
};

async function seedFixture() {
	const { db } = database;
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
	database.reset();
	await seedFixture();
	fixture.getSession.mockReset();
	fixture.getSession.mockResolvedValue(null);
});

afterAll(() => {
	database.close();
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
		const { db } = database;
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

	it("offers only exercises that can be the unassisted version of another", async () => {
		await database.db.insert(schema.exercises).values(
			[
				{ id: "pullup", name: "Pull-up" },
				{ id: "band", name: "Band pull-up", loadType: "assisted" as const },
				{ id: "old", name: "Old pull-up", archivedAt: new Date() },
				{ id: "mine", name: "My pull-up", createdByUserId: "user_1" },
				{ id: "edited", name: "Edited pull-up", createdByUserId: "user_1" },
				{ id: "theirs", name: "Their pull-up", createdByUserId: "user_2" },
			].map((exercise) => ({ ...exercise, categoryId: "strength" })),
		);
		fixture.getSession.mockResolvedValue({ user: { id: "user_1" } });
		const search = async (query: string) => {
			const response = await handlers.GET({
				request: new Request(
					`http://localhost/api/exercises/search?q=pull-up&${query}`,
				),
			});
			expect(response.status).toBe(200);
			const items = (await response.json()) as Array<{ id: string }>;
			return items.map(({ id }) => id);
		};

		await expect(
			search("unassistedVersionFor=custom&exclude=edited"),
		).resolves.toEqual(["pullup", "mine"]);
		await expect(
			search("unassistedVersionFor=shared&exclude=band"),
		).resolves.toEqual(["pullup"]);
		await expect(search("exclude=edited")).resolves.toEqual([
			"band",
			"mine",
			"pullup",
		]);
	});

	it("offers an unassisted version by its full name, however many longer names match", async () => {
		await database.db.insert(schema.exercises).values(
			["Back Squat", "Box Squat", "Front Squat", "Squat"].map((name) => ({
				id: name,
				name,
				categoryId: "strength",
			})),
		);

		const response = await handlers.GET({
			request: new Request(
				"http://localhost/api/exercises/search?q=squat&unassistedVersionFor=custom&limit=2",
			),
		});

		const items = (await response.json()) as Array<{ id: string }>;
		expect(items.map(({ id }) => id)).toEqual(["Squat", "Back Squat"]);
	});

	it("returns 500 when searching exercises fails unexpectedly", async () => {
		const { sqlite } = database;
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
