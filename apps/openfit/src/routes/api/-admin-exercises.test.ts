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

import AdminExercisesRoute from "@/routes/api/admin/exercises";

const handlers = AdminExercisesRoute.options.server?.handlers as {
	GET: (args: { request: Request }) => Promise<Response>;
	POST: (args: { request: Request }) => Promise<Response>;
};

async function seedAdminFixture() {
	const { db } = database;
	await db.insert(schema.users).values([
		{ id: "admin_1", name: "Admin", email: "admin@example.com" },
		{ id: "user_1", name: "Member", email: "member@example.com" },
	]);
	await db.insert(schema.userProfiles).values([
		{ id: "profile_admin", userId: "admin_1", role: "ADMIN" },
		{ id: "profile_user", userId: "user_1", role: "USER" },
	]);
	await db.insert(schema.categories).values({
		id: "strength",
		name: "Strength",
	});
	await db.insert(schema.equipment).values({
		id: "barbell",
		name: "Barbell",
	});
	await db.insert(schema.muscleGroups).values([
		{ id: "chest", name: "Chest" },
		{ id: "triceps", name: "Triceps" },
	]);
}

beforeEach(async () => {
	database.reset();
	await seedAdminFixture();
	fixture.getSession.mockReset();
	fixture.getSession.mockResolvedValue({ user: { id: "admin_1" } });
});

afterAll(() => {
	database.close();
});

describe("GET /api/admin/exercises", () => {
	it("returns 401 when unauthenticated and 403 for non-admin users", async () => {
		fixture.getSession.mockResolvedValueOnce(null);
		const unauth = await handlers.GET({
			request: new Request("http://localhost/api/admin/exercises"),
		});
		expect(unauth.status).toBe(401);

		fixture.getSession.mockResolvedValueOnce({ user: { id: "user_1" } });
		const forbidden = await handlers.GET({
			request: new Request("http://localhost/api/admin/exercises"),
		});
		expect(forbidden.status).toBe(403);
		await expect(forbidden.json()).resolves.toEqual({ error: "Forbidden" });
	});

	it("returns 400 for an invalid query string", async () => {
		const response = await handlers.GET({
			request: new Request("http://localhost/api/admin/exercises?pageSize=0"),
		});

		expect(response.status).toBe(400);
		await expect(response.json()).resolves.toEqual(
			expect.objectContaining({ error: "Invalid query parameters" }),
		);
	});

	it("paginates and formats only shared exercises while excluding custom exercises", async () => {
		const { db } = database;
		await db.insert(schema.exercises).values([
			{
				id: "ex_1",
				name: "Bench Press",
				categoryId: "strength",
				equipmentId: "barbell",
				level: "beginner",
				force: "push",
				mechanic: "compound",
			},
			{
				id: "ex_custom",
				name: "Custom Press",
				categoryId: "strength",
				createdByUserId: "user_1",
			},
		]);
		await db.insert(schema.exercisePrimaryMuscles).values({
			id: "pm_1",
			exerciseId: "ex_1",
			muscleGroupId: "chest",
		});
		await db.insert(schema.exerciseSecondaryMuscles).values({
			id: "sm_1",
			exerciseId: "ex_1",
			muscleGroupId: "triceps",
		});
		await db.insert(schema.exerciseInstructions).values({
			id: "inst_1",
			exerciseId: "ex_1",
			instruction: "Lie back",
			order: 0,
		});
		await db.insert(schema.exerciseImages).values({
			id: "img_1",
			exerciseId: "ex_1",
			path: "/api/uploads/bench.jpg",
			order: 0,
		});

		const response = await handlers.GET({
			request: new Request(
				"http://localhost/api/admin/exercises?page=1&pageSize=10&search=Press",
			),
		});

		expect(response.status).toBe(200);
		await expect(response.json()).resolves.toEqual({
			items: [
				{
					id: "ex_1",
					name: "Bench Press",
					level: "beginner",
					force: "push",
					mechanic: "compound",
					loadType: "external",
					equipmentId: "barbell",
					categoryId: "strength",
					primaryMuscleIds: ["chest"],
					secondaryMuscleIds: ["triceps"],
					instructions: ["Lie back"],
					imageUrls: ["/api/uploads/bench.jpg"],
					builtIn: false,
					removed: false,
					retired: false,
					equipment: { id: "barbell", name: "Barbell" },
					category: { id: "strength", name: "Strength" },
					primaryMuscles: [{ id: "chest", name: "Chest" }],
					secondaryMuscles: [{ id: "triceps", name: "Triceps" }],
					storedUnassistedVersion: null,
				},
			],
			total: 1,
			page: 1,
			pageSize: 10,
		});
	});

	it("returns 500 when fetching exercises throws unexpectedly", async () => {
		const { sqlite } = database;
		sqlite.exec("alter table exercises rename to exercises_away");
		let response: Response;
		try {
			response = await handlers.GET({
				request: new Request("http://localhost/api/admin/exercises"),
			});
		} finally {
			sqlite.exec("alter table exercises_away rename to exercises");
		}

		expect(response.status).toBe(500);
		await expect(response.json()).resolves.toEqual({
			error: "Failed to fetch exercises",
		});
	});
});

describe("POST /api/admin/exercises", () => {
	it("returns 403 for non-admin users", async () => {
		fixture.getSession.mockResolvedValueOnce({ user: { id: "user_1" } });
		const response = await handlers.POST({
			request: new Request("http://localhost/api/admin/exercises", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ name: "Bench Press", categoryId: "strength" }),
			}),
		});

		expect(response.status).toBe(403);
	});

	it("returns 400 for an invalid payload", async () => {
		const response = await handlers.POST({
			request: new Request("http://localhost/api/admin/exercises", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ name: "Bench Press" }),
			}),
		});

		expect(response.status).toBe(400);
		await expect(response.json()).resolves.toEqual(
			expect.objectContaining({ error: "Invalid request body" }),
		);
	});

	it("returns 400 for a catalog illustration's address as an image", async () => {
		const response = await handlers.POST({
			request: new Request("http://localhost/api/admin/exercises", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					name: "Bench Press",
					categoryId: "strength",
					imageUrls: ["/catalog-images/bench-press/1.webp?v=aa"],
				}),
			}),
		});

		expect(response.status).toBe(400);
		await expect(response.json()).resolves.toEqual({
			error: "Catalog illustrations can't be saved as an exercise's images",
		});
	});

	it("creates a shared instance exercise and returns 200 with its id", async () => {
		const response = await handlers.POST({
			request: new Request("http://localhost/api/admin/exercises", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					name: "Instance Press",
					categoryId: "strength",
					equipmentId: "barbell",
					loadType: "assisted",
					primaryMuscleIds: ["chest"],
					secondaryMuscleIds: ["triceps"],
					instructions: ["Lie back"],
					imageUrls: ["/api/uploads/bench.jpg"],
				}),
			}),
		});

		expect(response.status).toBe(200);
		const created = (await response.json()) as { id: string };
		expect(created.id).toBeTypeOf("string");

		const listed = await handlers.GET({
			request: new Request("http://localhost/api/admin/exercises"),
		});
		await expect(listed.json()).resolves.toMatchObject({
			total: 1,
			items: [
				expect.objectContaining({
					id: created.id,
					name: "Instance Press",
					loadType: "assisted",
					imageUrls: ["/api/uploads/bench.jpg"],
				}),
			],
		});
	});

	it("creates an instance exercise with null equipmentId, force, and mechanic", async () => {
		const response = await handlers.POST({
			request: new Request("http://localhost/api/admin/exercises", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					name: "Bodyweight Plank",
					categoryId: "strength",
					equipmentId: null,
					force: null,
					mechanic: null,
					primaryMuscleIds: ["chest"],
				}),
			}),
		});

		expect(response.status).toBe(200);
		const created = (await response.json()) as { id: string };

		const listed = await handlers.GET({
			request: new Request("http://localhost/api/admin/exercises"),
		});
		await expect(listed.json()).resolves.toMatchObject({
			total: 1,
			items: [
				expect.objectContaining({
					id: created.id,
					name: "Bodyweight Plank",
					equipmentId: null,
					equipment: null,
					force: null,
					mechanic: null,
				}),
			],
		});
	});

	it("returns 500 when creating an exercise fails unexpectedly", async () => {
		const response = await handlers.POST({
			request: new Request("http://localhost/api/admin/exercises", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					name: "Broken Press",
					categoryId: "missing_category",
				}),
			}),
		});

		expect(response.status).toBe(500);
		await expect(response.json()).resolves.toEqual({
			error: "Failed to create exercise",
		});
	});
});
