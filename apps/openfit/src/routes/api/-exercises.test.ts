import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { schema } from "@/db/schema";
import { database } from "@/test/db-mock";

const dataDir = mkdtempSync(join(tmpdir(), "openfit-exercises-route-"));
const uploadsDir = join(dataDir, "uploads");
vi.stubEnv("OPENFIT_DATA_DIR", dataDir);

const fixture = vi.hoisted(() => ({
	getSession: vi.fn(),
}));

vi.mock("@/db", () => import("@/test/db-mock"));

vi.mock("@/lib/auth", () => ({
	auth: { api: { getSession: fixture.getSession } },
}));

import ExercisesRoute from "@/routes/api/exercises";
import ExerciseDetailRoute from "@/routes/api/exercises.$id";

const listHandlers = ExercisesRoute.options.server?.handlers as {
	GET: (args: { request: Request }) => Promise<Response>;
	POST: (args: { request: Request }) => Promise<Response>;
};

const detailHandlers = ExerciseDetailRoute.options.server?.handlers as {
	GET: (args: {
		request: Request;
		params: Record<string, string>;
	}) => Promise<Response>;
	PATCH: (args: {
		request: Request;
		params: Record<string, string>;
	}) => Promise<Response>;
	DELETE: (args: {
		request: Request;
		params: Record<string, string>;
	}) => Promise<Response>;
};

async function seedFixture() {
	const { db } = database;
	await db.insert(schema.users).values([
		{ id: "user_1", name: "User One", email: "u1@example.com" },
		{ id: "user_2", name: "User Two", email: "u2@example.com" },
	]);
	await db.insert(schema.categories).values([
		{ id: "strength", name: "Strength" },
		{ id: "cardio", name: "Cardio" },
	]);
	await db.insert(schema.equipment).values([
		{ id: "barbell", name: "Barbell" },
		{ id: "dumbbell", name: "Dumbbell" },
		{ id: "cable", name: "Cable" },
	]);
	await db.insert(schema.muscleGroups).values([
		{ id: "chest", name: "Chest" },
		{ id: "triceps", name: "Triceps" },
		{ id: "shoulders", name: "Shoulders" },
	]);
}

beforeEach(async () => {
	database.reset();
	rmSync(dataDir, { recursive: true, force: true });
	mkdirSync(uploadsDir, { recursive: true });
	await seedFixture();
	fixture.getSession.mockReset();
	fixture.getSession.mockResolvedValue(null);
});

afterAll(() => {
	database.close();
	rmSync(dataDir, { recursive: true, force: true });
	vi.unstubAllEnvs();
});

describe("GET /api/exercises", () => {
	it("returns 400 for an invalid query string", async () => {
		const response = await listHandlers.GET({
			request: new Request("http://localhost/api/exercises?limit=0"),
		});

		expect(response.status).toBe(400);
		await expect(response.json()).resolves.toEqual(
			expect.objectContaining({ error: "Invalid query parameters" }),
		);
	});

	it("paginates filtered shared exercises and includes the authenticated user's custom exercises", async () => {
		const { db } = database;
		await db.insert(schema.exercises).values([
			{
				id: "ex_bench",
				name: "Bench Press",
				categoryId: "strength",
				equipmentId: "barbell",
				level: "beginner",
				createdAt: new Date("2026-04-12T09:59:00.000Z"),
				updatedAt: new Date("2026-04-12T11:01:00.000Z"),
			},
			{
				id: "ex_pushup",
				name: "Push Up",
				categoryId: "strength",
				equipmentId: null,
				level: "beginner",
			},
			{
				id: "ex_custom_u1",
				name: "My Press",
				categoryId: "strength",
				equipmentId: "dumbbell",
				level: "beginner",
				createdByUserId: "user_1",
			},
			{
				id: "ex_custom_u2",
				name: "Other Press",
				categoryId: "strength",
				equipmentId: "barbell",
				level: "beginner",
				createdByUserId: "user_2",
			},
		]);
		await db.insert(schema.exercisePrimaryMuscles).values([
			{ id: "pm_1", exerciseId: "ex_bench", muscleGroupId: "chest" },
			{ id: "pm_2", exerciseId: "ex_pushup", muscleGroupId: "chest" },
			{ id: "pm_3", exerciseId: "ex_custom_u1", muscleGroupId: "chest" },
			{ id: "pm_4", exerciseId: "ex_custom_u2", muscleGroupId: "chest" },
		]);
		await db.insert(schema.exerciseImages).values({
			id: "img_1",
			exerciseId: "ex_bench",
			path: "/api/uploads/bench.jpg",
			order: 0,
		});

		fixture.getSession.mockResolvedValue({ user: { id: "user_1" } });
		const response = await listHandlers.GET({
			request: new Request(
				"http://localhost/api/exercises?limit=2&primaryMuscleId=chest&equipmentIds=barbell&equipmentIds=dumbbell",
			),
		});

		expect(response.status).toBe(200);
		await expect(response.json()).resolves.toStrictEqual({
			page: [
				{
					id: "ex_bench",
					name: "Bench Press",
					equipmentId: "barbell",
					force: null,
					level: "beginner",
					mechanic: null,
					loadType: "external",
					categoryId: "strength",
					createdByUserId: null,
					builtIn: false,
					archivedAt: null,
					createdAt: "2026-04-12T09:59:00.000Z",
					updatedAt: "2026-04-12T11:01:00.000Z",
					primaryMuscleIds: ["chest"],
					imageUrl: "/api/uploads/bench.jpg",
				},
				expect.objectContaining({
					id: "ex_custom_u1",
					name: "My Press",
					primaryMuscleIds: ["chest"],
					imageUrl: null,
				}),
			],
			isDone: false,
			continueCursor: "2",
		});
	});

	it("returns 500 when the catalog query fails unexpectedly", async () => {
		const { sqlite } = database;
		sqlite.exec("alter table exercises rename to exercises_away");
		let response: Response;
		try {
			response = await listHandlers.GET({
				request: new Request("http://localhost/api/exercises"),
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

describe("POST /api/exercises", () => {
	it("returns 401 when unauthenticated", async () => {
		const response = await listHandlers.POST({
			request: new Request("http://localhost/api/exercises", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({}),
			}),
		});

		expect(response.status).toBe(401);
	});

	it("returns 400 when body is invalid", async () => {
		fixture.getSession.mockResolvedValue({ user: { id: "user_1" } });
		const response = await listHandlers.POST({
			request: new Request("http://localhost/api/exercises", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					name: "Landmine Press",
					categoryId: "strength",
					level: "beginner",
					primaryMuscleIds: [],
				}),
			}),
		});

		expect(response.status).toBe(400);
	});

	it("creates a custom exercise and returns 201", async () => {
		fixture.getSession.mockResolvedValue({ user: { id: "user_1" } });
		const response = await listHandlers.POST({
			request: new Request("http://localhost/api/exercises", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					name: "Landmine Press",
					categoryId: "strength",
					level: "intermediate",
					equipmentId: "barbell",
					force: "push",
					mechanic: "compound",
					loadType: "assisted",
					primaryMuscleIds: ["shoulders"],
					secondaryMuscleIds: ["triceps"],
					instructions: ["Stand tall", "Press upward"],
				}),
			}),
		});

		expect(response.status).toBe(201);
		const created = (await response.json()) as {
			id: string;
			name: string;
			createdByUserId: string;
		};
		expect(created).toEqual({
			id: expect.any(String),
			name: "Landmine Press",
			createdByUserId: "user_1",
		});

		const detailRes = await detailHandlers.GET({
			request: new Request(`http://localhost/api/exercises/${created.id}`),
			params: { id: created.id },
		});
		expect(detailRes.status).toBe(200);
		await expect(detailRes.json()).resolves.toMatchObject({
			id: created.id,
			name: "Landmine Press",
			loadType: "assisted",
			primaryMuscleIds: ["shoulders"],
			secondaryMuscleIds: ["triceps"],
			instructions: ["Stand tall", "Press upward"],
		});
	});

	it("returns 500 when persistence fails unexpectedly", async () => {
		fixture.getSession.mockResolvedValue({ user: { id: "user_1" } });
		const response = await listHandlers.POST({
			request: new Request("http://localhost/api/exercises", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					name: "Broken Press",
					categoryId: "missing_category",
					level: "beginner",
					primaryMuscleIds: ["shoulders"],
				}),
			}),
		});

		expect(response.status).toBe(500);
		await expect(response.json()).resolves.toEqual({
			error: "Failed to create exercise",
		});
	});
});

describe("GET / PATCH / DELETE /api/exercises/:id", () => {
	it("returns 404 for missing or another user's private exercise and 200 for visible detail", async () => {
		const { db } = database;
		await db.insert(schema.exercises).values({
			id: "ex_private",
			name: "Secret Lift",
			categoryId: "strength",
			createdByUserId: "user_1",
		});

		const missingRes = await detailHandlers.GET({
			request: new Request("http://localhost/api/exercises/missing"),
			params: { id: "missing" },
		});
		expect(missingRes.status).toBe(404);
		await expect(missingRes.json()).resolves.toEqual({
			error: "Exercise not found",
		});

		fixture.getSession.mockResolvedValue({ user: { id: "user_2" } });
		const otherUserRes = await detailHandlers.GET({
			request: new Request("http://localhost/api/exercises/ex_private"),
			params: { id: "ex_private" },
		});
		expect(otherUserRes.status).toBe(404);

		fixture.getSession.mockResolvedValue({ user: { id: "user_1" } });
		const ownRes = await detailHandlers.GET({
			request: new Request("http://localhost/api/exercises/ex_private"),
			params: { id: "ex_private" },
		});
		expect(ownRes.status).toBe(200);
		await expect(ownRes.json()).resolves.toMatchObject({
			id: "ex_private",
			name: "Secret Lift",
			primaryMuscleIds: [],
			secondaryMuscleIds: [],
			instructions: [],
			imageUrls: [],
		});
	});

	it("enforces auth, 404, 403, and 200 on PATCH", async () => {
		const { db } = database;
		await db.insert(schema.exercises).values([
			{ id: "ex_shared", name: "Shared Lift", categoryId: "strength" },
			{
				id: "ex_mine",
				name: "My Lift",
				categoryId: "strength",
				createdByUserId: "user_1",
			},
		]);

		const unauth = await detailHandlers.PATCH({
			request: new Request("http://localhost/api/exercises/ex_mine", {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ name: "Updated" }),
			}),
			params: { id: "ex_mine" },
		});
		expect(unauth.status).toBe(401);

		fixture.getSession.mockResolvedValue({ user: { id: "user_1" } });
		const notFound = await detailHandlers.PATCH({
			request: new Request("http://localhost/api/exercises/missing", {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ name: "Updated" }),
			}),
			params: { id: "missing" },
		});
		expect(notFound.status).toBe(404);

		const forbidden = await detailHandlers.PATCH({
			request: new Request("http://localhost/api/exercises/ex_shared", {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ name: "Hacked" }),
			}),
			params: { id: "ex_shared" },
		});
		expect(forbidden.status).toBe(403);
		await expect(forbidden.json()).resolves.toEqual({
			error: "You can only edit your own custom exercises",
		});

		const updated = await detailHandlers.PATCH({
			request: new Request("http://localhost/api/exercises/ex_mine", {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					name: "Updated Lift",
					loadType: "assisted",
					primaryMuscleIds: ["chest"],
				}),
			}),
			params: { id: "ex_mine" },
		});
		expect(updated.status).toBe(200);
		await expect(updated.json()).resolves.toEqual({ success: true });
		const detail = await detailHandlers.GET({
			request: new Request("http://localhost/api/exercises/ex_mine"),
			params: { id: "ex_mine" },
		});
		await expect(detail.json()).resolves.toMatchObject({
			name: "Updated Lift",
			loadType: "assisted",
		});
	});

	it("answers a rejected unassisted version the same way on POST and PATCH", async () => {
		await database.db.insert(schema.exercises).values([
			{
				id: "ex_mine",
				name: "My Lift",
				categoryId: "strength",
				loadType: "assisted",
				createdByUserId: "user_1",
			},
			{
				id: "ex_theirs",
				name: "Secret Lift",
				categoryId: "strength",
				createdByUserId: "user_2",
			},
		]);
		fixture.getSession.mockResolvedValue({ user: { id: "user_1" } });
		const request = (method: string, body: unknown) =>
			new Request("http://localhost/api/exercises", {
				method,
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(body),
			});
		const answers = async (unassistedVersionId: string) => {
			const responses = await Promise.all([
				listHandlers.POST({
					request: request("POST", {
						name: "New Lift",
						level: "beginner",
						categoryId: "strength",
						loadType: "assisted",
						primaryMuscleIds: ["chest"],
						unassistedVersionId,
					}),
				}),
				detailHandlers.PATCH({
					request: request("PATCH", { unassistedVersionId }),
					params: { id: "ex_mine" },
				}),
			]);
			return Promise.all(
				responses.map(async (response) => ({
					status: response.status,
					body: await response.json(),
				})),
			);
		};

		const notFound = {
			status: 404,
			body: { error: "Unassisted version not found" },
		};
		await expect(answers("missing")).resolves.toEqual([notFound, notFound]);
		await expect(answers("ex_theirs")).resolves.toEqual([notFound, notFound]);
		const assisted = {
			status: 400,
			body: { error: "The unassisted version can't be an assisted exercise" },
		};
		const [created] = await answers("ex_mine");
		expect(created).toEqual(assisted);
	});

	it("enforces auth, 404, 403, and deletes own custom exercise with orphan upload cleanup", async () => {
		const { db } = database;
		const orphanPath = join(uploadsDir, "custom-orphan.png");
		writeFileSync(orphanPath, "bytes");
		await db.insert(schema.exercises).values([
			{ id: "ex_shared", name: "Shared Lift", categoryId: "strength" },
			{
				id: "ex_mine",
				name: "My Lift",
				categoryId: "strength",
				createdByUserId: "user_1",
			},
		]);
		await db.insert(schema.exerciseImages).values({
			id: "img_custom",
			exerciseId: "ex_mine",
			path: "/api/uploads/custom-orphan.png",
			order: 0,
		});

		const unauth = await detailHandlers.DELETE({
			request: new Request("http://localhost/api/exercises/ex_mine", {
				method: "DELETE",
			}),
			params: { id: "ex_mine" },
		});
		expect(unauth.status).toBe(401);

		fixture.getSession.mockResolvedValue({ user: { id: "user_1" } });
		const notFound = await detailHandlers.DELETE({
			request: new Request("http://localhost/api/exercises/missing", {
				method: "DELETE",
			}),
			params: { id: "missing" },
		});
		expect(notFound.status).toBe(404);

		const forbidden = await detailHandlers.DELETE({
			request: new Request("http://localhost/api/exercises/ex_shared", {
				method: "DELETE",
			}),
			params: { id: "ex_shared" },
		});
		expect(forbidden.status).toBe(403);
		await expect(forbidden.json()).resolves.toEqual({
			error: "You can only delete your own custom exercises",
		});

		const deleted = await detailHandlers.DELETE({
			request: new Request("http://localhost/api/exercises/ex_mine", {
				method: "DELETE",
			}),
			params: { id: "ex_mine" },
		});
		expect(deleted.status).toBe(200);
		await expect(deleted.json()).resolves.toEqual({ success: true });
		expect(existsSync(orphanPath)).toBe(false);
	});
});
