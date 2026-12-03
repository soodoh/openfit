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

import SearchExercisesRoute from "@/routes/api/exercises/search";

const handlers = SearchExercisesRoute.options.server?.handlers as {
	GET: (args: { request: Request }) => Promise<Response>;
};

describe("GET /api/exercises/search", () => {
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
			request: new Request("http://localhost/api/exercises/search?limit=0"),
		});

		expect(response.status).toBe(400);
		await expect(response.json()).resolves.toEqual(
			expect.objectContaining({
				error: "Invalid query parameters",
			}),
		);
		expect(mocks.findManyExercises).not.toHaveBeenCalled();
		expect(mocks.withFirstExerciseImageUrls).not.toHaveBeenCalled();
	});

	it("filters by search term, equipment, and unauthenticated visibility", async () => {
		mocks.findManyExercises.mockResolvedValue([
			{
				id: "exercise_1",
				name: "Barbell Bench Press",
				equipmentId: "barbell",
				primaryMuscles: [{ muscleGroupId: "chest" }],
			},
			{
				id: "exercise_2",
				name: "Bodyweight Press",
				equipmentId: null,
				primaryMuscles: [{ muscleGroupId: "core" }],
			},
			{
				id: "exercise_3",
				name: "Dumbbell Press",
				equipmentId: "dumbbell",
				primaryMuscles: [{ muscleGroupId: "shoulders" }],
			},
		]);

		const response = await handlers.GET({
			request: new Request(
				"http://localhost/api/exercises/search?q=press&equipmentIds=barbell&limit=2",
			),
		});

		expect(response.status).toBe(200);
		await expect(response.json()).resolves.toEqual([
			{
				id: "exercise_1",
				name: "Barbell Bench Press",
				equipmentId: "barbell",
				primaryMuscles: [{ muscleGroupId: "chest" }],
				imageUrl: "/images/exercise_1.jpg",
				primaryMuscleIds: ["chest"],
			},
			{
				id: "exercise_2",
				name: "Bodyweight Press",
				equipmentId: null,
				primaryMuscles: [{ muscleGroupId: "core" }],
				imageUrl: "/images/exercise_2.jpg",
				primaryMuscleIds: ["core"],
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
			limit: 50,
			with: {
				primaryMuscles: true,
			},
		});
	});

	it("includes custom exercises for authenticated users when searching without text filters", async () => {
		mocks.getOptionalSession.mockResolvedValue({ user: { id: "user_1" } });
		mocks.findManyExercises.mockResolvedValue([
			{
				id: "exercise_4",
				name: "Air Squat",
				equipmentId: null,
				primaryMuscles: [],
			},
		]);

		const response = await handlers.GET({
			request: new Request("http://localhost/api/exercises/search"),
		});

		expect(response.status).toBe(200);
		expect(mocks.like).not.toHaveBeenCalled();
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
			limit: 50,
			with: {
				primaryMuscles: true,
			},
		});
	});

	it("returns 500 when loading exercises throws an unexpected error", async () => {
		mocks.findManyExercises.mockRejectedValueOnce(new Error("boom"));

		const response = await handlers.GET({
			request: new Request("http://localhost/api/exercises/search?q=press"),
		});

		expect(response.status).toBe(500);
		await expect(response.json()).resolves.toEqual({
			error: "Failed to search exercises",
		});
		expect(mocks.withFirstExerciseImageUrls).not.toHaveBeenCalled();
	});
});
