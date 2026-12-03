import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	getOptionalSession: vi.fn(),
	requireAuth: vi.fn(),
	createId: vi.fn(),
	findManyExercises: vi.fn(),
	findFirstExercise: vi.fn(),
	select: vi.fn(),
	selectFrom: vi.fn(),
	selectWhere: vi.fn(),
	insert: vi.fn(),
	insertValues: vi.fn(),
	update: vi.fn(),
	updateSet: vi.fn(),
	updateWhere: vi.fn(),
	del: vi.fn(),
	deleteWhere: vi.fn(),
	withFirstExerciseImageUrls: vi.fn(),
	eq: vi.fn((left, right) => ({ type: "eq", left, right })),
	and: vi.fn((...conditions) => ({ type: "and", conditions })),
	asc: vi.fn((value) => ({ type: "asc", value })),
	exists: vi.fn((subquery) => ({ type: "exists", subquery })),
	inArray: vi.fn((left, right) => ({ type: "inArray", left, right })),
	isNull: vi.fn((column) => ({ type: "isNull", column })),
	like: vi.fn((left, right) => ({ type: "like", left, right })),
	or: vi.fn((...conditions) => ({ type: "or", conditions })),
	schema: {
		exercises: {
			equipmentId: "exercises.equipment_id",
			level: "exercises.level",
			categoryId: "exercises.category_id",
			createdByUserId: "exercises.created_by_user_id",
			name: "exercises.name",
			id: "exercises.id",
		},
		exercisePrimaryMuscles: {
			id: "exercise_primary_muscles.id",
			exerciseId: "exercise_primary_muscles.exercise_id",
			muscleGroupId: "exercise_primary_muscles.muscle_group_id",
		},
		exerciseSecondaryMuscles: {
			exerciseId: "exercise_secondary_muscles.exercise_id",
		},
		exerciseInstructions: {
			exerciseId: "exercise_instructions.exercise_id",
			order: "exercise_instructions.order",
		},
		exerciseImages: {
			exerciseId: "exercise_images.exercise_id",
			order: "exercise_images.order",
		},
	},
}));

vi.mock("@paralleldrive/cuid2", () => ({
	createId: mocks.createId,
}));

vi.mock("drizzle-orm", () => ({
	and: mocks.and,
	asc: mocks.asc,
	eq: mocks.eq,
	exists: mocks.exists,
	inArray: mocks.inArray,
	isNull: mocks.isNull,
	like: mocks.like,
	or: mocks.or,
}));

vi.mock("@/db", () => ({
	db: {
		select: mocks.select,
		insert: mocks.insert,
		update: mocks.update,
		delete: mocks.del,
		transaction: async <T>(
			callback: (tx: {
				select: typeof mocks.select;
				insert: typeof mocks.insert;
				update: typeof mocks.update;
				delete: typeof mocks.del;
			}) => Promise<T>,
		) =>
			callback({
				select: mocks.select,
				insert: mocks.insert,
				update: mocks.update,
				delete: mocks.del,
			}),
		query: {
			exercises: {
				findMany: mocks.findManyExercises,
				findFirst: mocks.findFirstExercise,
			},
		},
	},
}));

vi.mock("@/db/schema", () => ({
	schema: mocks.schema,
}));

vi.mock("@/lib/auth-middleware", () => ({
	getOptionalSession: mocks.getOptionalSession,
	requireAuth: mocks.requireAuth,
}));

vi.mock("@/lib/data-loaders", () => ({
	withFirstExerciseImageUrls: mocks.withFirstExerciseImageUrls,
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

describe("GET /api/exercises", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.getOptionalSession.mockResolvedValue(null);
		mocks.findManyExercises.mockResolvedValue([]);
		mocks.select.mockReturnValue({ from: mocks.selectFrom });
		mocks.selectFrom.mockReturnValue({ where: mocks.selectWhere });
		mocks.selectWhere.mockImplementation((condition) => ({
			type: "subquery",
			where: condition,
		}));
		mocks.withFirstExerciseImageUrls.mockImplementation(async (value) => value);
	});

	it("returns 400 for an invalid query string", async () => {
		const response = await listHandlers.GET({
			request: new Request("http://localhost/api/exercises?limit=0"),
		});

		expect(response.status).toBe(400);
		await expect(response.json()).resolves.toEqual(
			expect.objectContaining({
				error: "Invalid query parameters",
			}),
		);
		expect(mocks.findManyExercises).not.toHaveBeenCalled();
	});

	it("scopes unauthenticated requests to global exercises and applies filters", async () => {
		mocks.findManyExercises.mockResolvedValue([
			{
				id: "exercise_1",
				name: "Bench Press",
				equipmentId: "barbell",
				primaryMuscles: [{ muscleGroupId: "chest" }],
			},
			{
				id: "exercise_2",
				name: "Push Up",
				equipmentId: null,
				primaryMuscles: [{ muscleGroupId: "chest" }],
			},
			{
				id: "exercise_3",
				name: "Incline Press",
				equipmentId: "dumbbell",
				primaryMuscles: [{ muscleGroupId: "chest" }],
			},
		]);
		mocks.withFirstExerciseImageUrls.mockResolvedValue([
			{
				id: "exercise_1",
				name: "Bench Press",
				equipmentId: "barbell",
				primaryMuscles: [{ muscleGroupId: "chest" }],
				imageUrl: "/bench.jpg",
			},
			{
				id: "exercise_2",
				name: "Push Up",
				equipmentId: null,
				primaryMuscles: [{ muscleGroupId: "chest" }],
				imageUrl: null,
			},
		]);

		const response = await listHandlers.GET({
			request: new Request(
				"http://localhost/api/exercises?limit=2&search=Press&primaryMuscleId=chest&equipmentIds=barbell&equipmentIds=dumbbell",
			),
		});

		expect(response.status).toBe(200);
		await expect(response.json()).resolves.toEqual({
			page: [
				expect.objectContaining({
					id: "exercise_1",
					name: "Bench Press",
					imageUrl: "/bench.jpg",
					primaryMuscleIds: ["chest"],
					secondaryMuscleIds: [],
				}),
				expect.objectContaining({
					id: "exercise_2",
					name: "Push Up",
					imageUrl: null,
					primaryMuscleIds: ["chest"],
					secondaryMuscleIds: [],
				}),
			],
			isDone: false,
			continueCursor: "2",
		});
		expect(mocks.findManyExercises).toHaveBeenCalledWith({
			where: {
				type: "and",
				conditions: [
					{
						type: "isNull",
						column: mocks.schema.exercises.createdByUserId,
					},
					{
						type: "or",
						conditions: [
							{
								type: "isNull",
								column: mocks.schema.exercises.equipmentId,
							},
							{
								type: "inArray",
								left: mocks.schema.exercises.equipmentId,
								right: ["barbell", "dumbbell"],
							},
						],
					},
					{
						type: "exists",
						subquery: {
							type: "subquery",
							where: {
								type: "and",
								conditions: [
									{
										type: "eq",
										left: mocks.schema.exercisePrimaryMuscles.exerciseId,
										right: mocks.schema.exercises.id,
									},
									{
										type: "eq",
										left: mocks.schema.exercisePrimaryMuscles.muscleGroupId,
										right: "chest",
									},
								],
							},
						},
					},
					{
						type: "like",
						left: mocks.schema.exercises.name,
						right: "%Press%",
					},
				],
			},
			orderBy: {
				type: "asc",
				value: mocks.schema.exercises.name,
			},
			limit: 3,
			offset: 0,
			with: {
				equipment: true,
				category: true,
				primaryMuscles: {
					with: {
						muscleGroup: true,
					},
				},
			},
		});
	});

	it("includes the authenticated user's custom exercises alongside global exercises", async () => {
		mocks.getOptionalSession.mockResolvedValue({ user: { id: "user_1" } });
		mocks.findManyExercises.mockResolvedValue([
			{
				id: "exercise_10",
				name: "My Custom Squat",
				equipmentId: null,
				createdByUserId: "user_1",
				primaryMuscles: [],
			},
		]);
		mocks.withFirstExerciseImageUrls.mockResolvedValue([
			{
				id: "exercise_10",
				name: "My Custom Squat",
				equipmentId: null,
				createdByUserId: "user_1",
				primaryMuscles: [],
				imageUrl: null,
			},
		]);

		const response = await listHandlers.GET({
			request: new Request("http://localhost/api/exercises"),
		});

		expect(response.status).toBe(200);
		expect(mocks.findManyExercises).toHaveBeenCalledWith(
			expect.objectContaining({
				where: {
					type: "and",
					conditions: [
						{
							type: "or",
							conditions: [
								{
									type: "isNull",
									column: mocks.schema.exercises.createdByUserId,
								},
								{
									type: "eq",
									left: mocks.schema.exercises.createdByUserId,
									right: "user_1",
								},
							],
						},
					],
				},
			}),
		);
	});

	it("includes equipment, level, and category filters in the list query", async () => {
		mocks.findManyExercises.mockResolvedValue([
			{
				id: "exercise_11",
				name: "Cable Fly",
				equipmentId: "cable",
				primaryMuscles: [],
			},
		]);
		mocks.withFirstExerciseImageUrls.mockResolvedValue([
			{
				id: "exercise_11",
				name: "Cable Fly",
				equipmentId: "cable",
				primaryMuscles: [],
				imageUrl: null,
			},
		]);

		const response = await listHandlers.GET({
			request: new Request(
				"http://localhost/api/exercises?equipmentId=cable&level=beginner&categoryId=chest",
			),
		});

		expect(response.status).toBe(200);
		expect(mocks.findManyExercises).toHaveBeenCalledWith(
			expect.objectContaining({
				where: expect.objectContaining({
					type: "and",
					conditions: expect.arrayContaining([
						{
							type: "eq",
							left: mocks.schema.exercises.equipmentId,
							right: "cable",
						},
						{
							type: "eq",
							left: mocks.schema.exercises.level,
							right: "beginner",
						},
						{
							type: "eq",
							left: mocks.schema.exercises.categoryId,
							right: "chest",
						},
					]),
				}),
			}),
		);
	});

	it("returns 500 when post-query exercise hydration fails", async () => {
		mocks.findManyExercises.mockResolvedValue([
			{
				id: "exercise_12",
				name: "Bench Press",
				equipmentId: "barbell",
				primaryMuscles: [],
			},
		]);
		mocks.withFirstExerciseImageUrls.mockRejectedValueOnce(new Error("boom"));

		const response = await listHandlers.GET({
			request: new Request("http://localhost/api/exercises"),
		});

		expect(response.status).toBe(500);
		await expect(response.json()).resolves.toEqual({
			error: "Failed to fetch exercises",
		});
	});
});

describe("POST /api/exercises", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.requireAuth.mockResolvedValue({ user: { id: "user_1" } });
		let seq = 0;
		mocks.createId.mockImplementation(() => `id_${++seq}`);
		mocks.insert.mockReturnValue({ values: mocks.insertValues });
		mocks.insertValues.mockResolvedValue(undefined);
	});

	it("returns 401 when unauthenticated", async () => {
		mocks.requireAuth.mockRejectedValueOnce(
			Response.json({ error: "Unauthorized" }, { status: 401 }),
		);

		const response = await listHandlers.POST({
			request: new Request("http://localhost/api/exercises", {
				method: "POST",
				body: JSON.stringify({}),
			}),
		});

		expect(response.status).toBe(401);
		expect(mocks.insert).not.toHaveBeenCalled();
	});

	it("returns 400 when primaryMuscleIds is empty or body is invalid", async () => {
		const response = await listHandlers.POST({
			request: new Request("http://localhost/api/exercises", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					name: "Landmine Press",
					categoryId: "cat_1",
					level: "beginner",
					primaryMuscleIds: [],
				}),
			}),
		});

		expect(response.status).toBe(400);
		expect(mocks.insert).not.toHaveBeenCalled();
	});

	it("creates a user-owned exercise with junction rows and returns 201", async () => {
		const response = await listHandlers.POST({
			request: new Request("http://localhost/api/exercises", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					name: "Landmine Press",
					categoryId: "cat_1",
					level: "intermediate",
					equipmentId: "eq_barbell",
					force: "push",
					mechanic: "compound",
					primaryMuscleIds: ["shoulders"],
					secondaryMuscleIds: ["triceps"],
					instructions: ["Stand tall", "Press upward"],
				}),
			}),
		});

		expect(response.status).toBe(201);
		await expect(response.json()).resolves.toEqual({
			id: "id_1",
			name: "Landmine Press",
			createdByUserId: "user_1",
		});
		expect(mocks.insert).toHaveBeenCalledTimes(4);
		expect(mocks.insertValues).toHaveBeenNthCalledWith(1, {
			id: "id_1",
			name: "Landmine Press",
			level: "intermediate",
			force: "push",
			mechanic: "compound",
			equipmentId: "eq_barbell",
			categoryId: "cat_1",
			createdByUserId: "user_1",
		});
		expect(mocks.insertValues).toHaveBeenNthCalledWith(2, [
			{ id: "id_2", exerciseId: "id_1", muscleGroupId: "shoulders" },
		]);
		expect(mocks.insertValues).toHaveBeenNthCalledWith(3, [
			{ id: "id_3", exerciseId: "id_1", muscleGroupId: "triceps" },
		]);
		expect(mocks.insertValues).toHaveBeenNthCalledWith(4, [
			{ id: "id_4", exerciseId: "id_1", instruction: "Stand tall", order: 0 },
			{ id: "id_5", exerciseId: "id_1", instruction: "Press upward", order: 1 },
		]);
	});

	it("returns 500 when insertion fails unexpectedly", async () => {
		mocks.insertValues.mockRejectedValueOnce(new Error("db error"));

		const response = await listHandlers.POST({
			request: new Request("http://localhost/api/exercises", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					name: "Landmine Press",
					categoryId: "cat_1",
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

describe("GET /api/exercises/:id", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.getOptionalSession.mockResolvedValue(null);
	});

	it("returns 404 when the exercise does not exist", async () => {
		mocks.findFirstExercise.mockResolvedValue(null);

		const response = await detailHandlers.GET({
			request: new Request("http://localhost/api/exercises/exercise_missing"),
			params: { id: "exercise_missing" },
		});

		expect(response.status).toBe(404);
		await expect(response.json()).resolves.toEqual({
			error: "Exercise not found",
		});
	});

	it("returns 404 when a custom exercise belongs to another user", async () => {
		mocks.getOptionalSession.mockResolvedValue({ user: { id: "user_2" } });
		mocks.findFirstExercise.mockResolvedValue({
			id: "exercise_private",
			name: "Secret Lift",
			createdByUserId: "user_1",
			primaryMuscles: [],
			secondaryMuscles: [],
			instructions: [],
			images: [],
		});

		const response = await detailHandlers.GET({
			request: new Request("http://localhost/api/exercises/exercise_private"),
			params: { id: "exercise_private" },
		});

		expect(response.status).toBe(404);
		await expect(response.json()).resolves.toEqual({
			error: "Exercise not found",
		});
	});

	it("returns the normalized exercise detail payload for global or own custom exercise", async () => {
		mocks.getOptionalSession.mockResolvedValue({ user: { id: "user_1" } });
		mocks.findFirstExercise.mockResolvedValue({
			id: "exercise_1",
			name: "Bench Press",
			createdByUserId: "user_1",
			primaryMuscles: [{ muscleGroupId: "chest" }],
			secondaryMuscles: [{ muscleGroupId: "triceps" }],
			instructions: [
				{ instruction: "Lie back" },
				{ instruction: "Press the bar" },
			],
			images: [{ path: "/bench-1.jpg" }, { path: "/bench-2.jpg" }],
		});

		const response = await detailHandlers.GET({
			request: new Request("http://localhost/api/exercises/exercise_1"),
			params: { id: "exercise_1" },
		});

		expect(response.status).toBe(200);
		await expect(response.json()).resolves.toEqual({
			id: "exercise_1",
			name: "Bench Press",
			createdByUserId: "user_1",
			primaryMuscles: [{ muscleGroupId: "chest" }],
			secondaryMuscles: [{ muscleGroupId: "triceps" }],
			instructions: ["Lie back", "Press the bar"],
			images: [{ path: "/bench-1.jpg" }, { path: "/bench-2.jpg" }],
			primaryMuscleIds: ["chest"],
			secondaryMuscleIds: ["triceps"],
			imageUrls: ["/bench-1.jpg", "/bench-2.jpg"],
		});
	});
});

describe("PATCH /api/exercises/:id", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.requireAuth.mockResolvedValue({ user: { id: "user_1" } });
		let seq = 0;
		mocks.createId.mockImplementation(() => `id_${++seq}`);
		mocks.update.mockReturnValue({ set: mocks.updateSet });
		mocks.updateSet.mockReturnValue({ where: mocks.updateWhere });
		mocks.updateWhere.mockResolvedValue(undefined);
		mocks.del.mockReturnValue({ where: mocks.deleteWhere });
		mocks.deleteWhere.mockResolvedValue(undefined);
		mocks.insert.mockReturnValue({ values: mocks.insertValues });
		mocks.insertValues.mockResolvedValue(undefined);
	});

	it("returns 401 when unauthenticated", async () => {
		mocks.requireAuth.mockRejectedValueOnce(
			Response.json({ error: "Unauthorized" }, { status: 401 }),
		);

		const response = await detailHandlers.PATCH({
			request: new Request("http://localhost/api/exercises/ex_1", {
				method: "PATCH",
				body: JSON.stringify({ name: "Updated" }),
			}),
			params: { id: "ex_1" },
		});

		expect(response.status).toBe(401);
	});

	it("returns 404 when exercise is not found", async () => {
		mocks.findFirstExercise.mockResolvedValue(null);

		const response = await detailHandlers.PATCH({
			request: new Request("http://localhost/api/exercises/ex_missing", {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ name: "Updated" }),
			}),
			params: { id: "ex_missing" },
		});

		expect(response.status).toBe(404);
	});

	it("returns 403 for a global exercise or another user's custom exercise", async () => {
		mocks.findFirstExercise.mockResolvedValueOnce({
			id: "ex_global",
			createdByUserId: null,
		});
		const globalRes = await detailHandlers.PATCH({
			request: new Request("http://localhost/api/exercises/ex_global", {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ name: "Hacked" }),
			}),
			params: { id: "ex_global" },
		});
		expect(globalRes.status).toBe(403);

		mocks.findFirstExercise.mockResolvedValueOnce({
			id: "ex_other",
			createdByUserId: "user_2",
		});
		const otherRes = await detailHandlers.PATCH({
			request: new Request("http://localhost/api/exercises/ex_other", {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ name: "Hacked" }),
			}),
			params: { id: "ex_other" },
		});
		expect(otherRes.status).toBe(403);
	});

	it("updates user-owned custom exercise and replaces junction rows", async () => {
		mocks.findFirstExercise.mockResolvedValue({
			id: "ex_1",
			createdByUserId: "user_1",
		});

		const response = await detailHandlers.PATCH({
			request: new Request("http://localhost/api/exercises/ex_1", {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					name: "Updated Press",
					categoryId: "cat_2",
					level: "expert",
					equipmentId: null,
					force: "push",
					mechanic: "isolation",
					primaryMuscleIds: ["chest"],
					secondaryMuscleIds: ["triceps"],
					instructions: ["Step 1"],
				}),
			}),
			params: { id: "ex_1" },
		});

		expect(response.status).toBe(200);
		await expect(response.json()).resolves.toEqual({ success: true });
		expect(mocks.updateSet).toHaveBeenCalledWith(
			expect.objectContaining({
				name: "Updated Press",
				categoryId: "cat_2",
				level: "expert",
				equipmentId: null,
				force: "push",
				mechanic: "isolation",
			}),
		);
		expect(mocks.del).toHaveBeenCalledTimes(3);
		expect(mocks.insert).toHaveBeenCalledTimes(3);
	});

	it("returns 500 when update throws unexpectedly", async () => {
		mocks.findFirstExercise.mockResolvedValue({
			id: "ex_1",
			createdByUserId: "user_1",
		});
		mocks.updateWhere.mockRejectedValueOnce(new Error("db failure"));

		const response = await detailHandlers.PATCH({
			request: new Request("http://localhost/api/exercises/ex_1", {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ name: "Updated Press" }),
			}),
			params: { id: "ex_1" },
		});

		expect(response.status).toBe(500);
	});
});

describe("DELETE /api/exercises/:id", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.requireAuth.mockResolvedValue({ user: { id: "user_1" } });
		mocks.del.mockReturnValue({ where: mocks.deleteWhere });
		mocks.deleteWhere.mockResolvedValue(undefined);
	});

	it("returns 401 when unauthenticated", async () => {
		mocks.requireAuth.mockRejectedValueOnce(
			Response.json({ error: "Unauthorized" }, { status: 401 }),
		);

		const response = await detailHandlers.DELETE({
			request: new Request("http://localhost/api/exercises/ex_1", {
				method: "DELETE",
			}),
			params: { id: "ex_1" },
		});

		expect(response.status).toBe(401);
	});

	it("returns 404 when exercise does not exist", async () => {
		mocks.findFirstExercise.mockResolvedValue(null);

		const response = await detailHandlers.DELETE({
			request: new Request("http://localhost/api/exercises/ex_missing", {
				method: "DELETE",
			}),
			params: { id: "ex_missing" },
		});

		expect(response.status).toBe(404);
	});

	it("returns 403 when attempting to delete a global or another user's exercise", async () => {
		mocks.findFirstExercise.mockResolvedValue({
			id: "ex_global",
			createdByUserId: null,
		});

		const response = await detailHandlers.DELETE({
			request: new Request("http://localhost/api/exercises/ex_global", {
				method: "DELETE",
			}),
			params: { id: "ex_global" },
		});

		expect(response.status).toBe(403);
	});

	it("deletes user-owned custom exercise and related records", async () => {
		mocks.findFirstExercise.mockResolvedValue({
			id: "ex_1",
			createdByUserId: "user_1",
		});

		const response = await detailHandlers.DELETE({
			request: new Request("http://localhost/api/exercises/ex_1", {
				method: "DELETE",
			}),
			params: { id: "ex_1" },
		});

		expect(response.status).toBe(200);
		await expect(response.json()).resolves.toEqual({ success: true });
		expect(mocks.del).toHaveBeenCalledTimes(5);
	});

	it("returns 500 when delete fails unexpectedly", async () => {
		mocks.findFirstExercise.mockResolvedValue({
			id: "ex_1",
			createdByUserId: "user_1",
		});
		mocks.deleteWhere.mockRejectedValueOnce(new Error("db failure"));

		const response = await detailHandlers.DELETE({
			request: new Request("http://localhost/api/exercises/ex_1", {
				method: "DELETE",
			}),
			params: { id: "ex_1" },
		});

		expect(response.status).toBe(500);
	});
});
