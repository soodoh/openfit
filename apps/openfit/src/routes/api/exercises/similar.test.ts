import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	getOptionalSession: vi.fn(),
	findManyExercises: vi.fn(),
	withFirstExerciseImageUrls: vi.fn(),
	and: vi.fn((...conditions) => ({ type: "and", conditions })),
	asc: vi.fn((value) => ({ type: "asc", value })),
	eq: vi.fn((left, right) => ({ type: "eq", left, right })),
	isNull: vi.fn((column) => ({ type: "isNull", column })),
	like: vi.fn((left, right) => ({ type: "like", left, right })),
	or: vi.fn((...conditions) => ({ type: "or", conditions })),
	schema: {
		exercises: {
			name: "exercises.name",
			createdByUserId: "exercises.created_by_user_id",
		},
	},
}));

vi.mock("drizzle-orm", () => ({
	and: mocks.and,
	asc: mocks.asc,
	eq: mocks.eq,
	isNull: mocks.isNull,
	like: mocks.like,
	or: mocks.or,
}));

vi.mock("@/db", () => ({
	db: {
		query: {
			exercises: {
				findMany: mocks.findManyExercises,
			},
		},
	},
}));

vi.mock("@/db/schema", () => ({
	schema: mocks.schema,
}));

vi.mock("@/lib/auth-middleware", () => ({
	getOptionalSession: mocks.getOptionalSession,
}));

vi.mock("@/lib/data-loaders", () => ({
	withFirstExerciseImageUrls: mocks.withFirstExerciseImageUrls,
}));

import SimilarExercisesRoute from "@/routes/api/exercises/similar";

const handlers = SimilarExercisesRoute.options.server?.handlers as {
	GET: (args: { request: Request }) => Promise<Response>;
};

describe("GET /api/exercises/similar", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.getOptionalSession.mockResolvedValue(null);
		mocks.findManyExercises.mockResolvedValue([]);
		mocks.withFirstExerciseImageUrls.mockImplementation(
			async (items: Array<{ id: string }>) =>
				items.map((item) => ({
					...item,
					imageUrl: `/images/${item.id}.jpg`,
				})),
		);
	});

	it("returns 400 for an invalid query string", async () => {
		const response = await handlers.GET({
			request: new Request("http://localhost/api/exercises/similar?limit=0"),
		});

		expect(response.status).toBe(400);
		await expect(response.json()).resolves.toEqual(
			expect.objectContaining({
				error: "Invalid query parameters",
			}),
		);
		expect(mocks.findManyExercises).not.toHaveBeenCalled();
	});

	it("returns an empty list before querying when no primary muscles are provided", async () => {
		const response = await handlers.GET({
			request: new Request("http://localhost/api/exercises/similar?q=press"),
		});

		expect(response.status).toBe(200);
		await expect(response.json()).resolves.toEqual([]);
		expect(mocks.findManyExercises).not.toHaveBeenCalled();
	});

	it("filters by search term, equipment, exclusion, and unauthenticated visibility", async () => {
		mocks.findManyExercises.mockResolvedValue([
			{
				id: "exercise_1",
				name: "Excluded Press",
				equipmentId: "barbell",
				primaryMuscles: [{ muscleGroupId: "chest" }],
			},
			{
				id: "exercise_2",
				name: "Bodyweight Press",
				equipmentId: null,
				primaryMuscles: [{ muscleGroupId: "chest" }],
			},
			{
				id: "exercise_3",
				name: "Barbell Press",
				equipmentId: "barbell",
				primaryMuscles: [
					{ muscleGroupId: "chest" },
					{ muscleGroupId: "triceps" },
				],
			},
			{
				id: "exercise_4",
				name: "Dumbbell Press",
				equipmentId: "dumbbell",
				primaryMuscles: [{ muscleGroupId: "chest" }],
			},
		]);

		const response = await handlers.GET({
			request: new Request(
				"http://localhost/api/exercises/similar?q=press&equipmentIds=barbell&primaryMuscleIds=chest&primaryMuscleIds=triceps&exclude=exercise_1&limit=2",
			),
		});

		expect(response.status).toBe(200);
		await expect(response.json()).resolves.toEqual([
			{
				id: "exercise_2",
				name: "Bodyweight Press",
				equipmentId: null,
				primaryMuscles: [{ muscleGroupId: "chest" }],
				imageUrl: "/images/exercise_2.jpg",
				primaryMuscleIds: ["chest"],
			},
			{
				id: "exercise_3",
				name: "Barbell Press",
				equipmentId: "barbell",
				primaryMuscles: [
					{ muscleGroupId: "chest" },
					{ muscleGroupId: "triceps" },
				],
				imageUrl: "/images/exercise_3.jpg",
				primaryMuscleIds: ["chest", "triceps"],
			},
		]);
		expect(mocks.findManyExercises).toHaveBeenCalledWith({
			where: {
				type: "and",
				conditions: [
					{
						type: "isNull",
						column: mocks.schema.exercises.createdByUserId,
					},
					{
						type: "like",
						left: mocks.schema.exercises.name,
						right: "%press%",
					},
				],
			},
			orderBy: {
				type: "asc",
				value: mocks.schema.exercises.name,
			},
			limit: 100,
			with: {
				primaryMuscles: true,
			},
		});
	});

	it("scopes similar exercises to global + own custom exercises when authenticated", async () => {
		mocks.getOptionalSession.mockResolvedValue({ user: { id: "user_1" } });
		mocks.findManyExercises.mockResolvedValue([
			{
				id: "exercise_5",
				name: "Push Up",
				equipmentId: null,
				primaryMuscles: [{ muscleGroupId: "chest" }],
			},
		]);

		const response = await handlers.GET({
			request: new Request(
				"http://localhost/api/exercises/similar?primaryMuscleIds=chest",
			),
		});

		expect(response.status).toBe(200);
		expect(mocks.findManyExercises).toHaveBeenCalledWith({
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
			orderBy: {
				type: "asc",
				value: mocks.schema.exercises.name,
			},
			limit: 100,
			with: {
				primaryMuscles: true,
			},
		});
	});

	it("returns 500 when loading similar exercises fails", async () => {
		mocks.findManyExercises.mockRejectedValueOnce(new Error("boom"));

		const response = await handlers.GET({
			request: new Request(
				"http://localhost/api/exercises/similar?primaryMuscleIds=chest",
			),
		});

		expect(response.status).toBe(500);
		await expect(response.json()).resolves.toEqual({
			error: "Failed to load similar exercises",
		});
	});
});
