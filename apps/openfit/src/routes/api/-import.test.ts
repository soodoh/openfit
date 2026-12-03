import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	requireAuth: vi.fn(),
	createId: vi.fn(),
	nanoid: vi.fn(),
	transaction: vi.fn(),
	insert: vi.fn(),
	insertValues: vi.fn(),
	findManyExercises: vi.fn(),
	findManyCategories: vi.fn(),
	findManyEquipment: vi.fn(),
	findManyMuscleGroups: vi.fn(),
	findManyWeightUnits: vi.fn(),
	findManyRepUnits: vi.fn(),
	findFirstProfile: vi.fn(),
	asc: vi.fn((col) => ({ type: "asc", col })),
	eq: vi.fn((left, right) => ({ type: "eq", left, right })),
	isNull: vi.fn((col) => ({ type: "isNull", col })),
	or: vi.fn((...conds) => ({ type: "or", conds })),
	schema: {
		exercises: { createdByUserId: "ex.created_by_user_id", name: "ex.name" },
		exercisePrimaryMuscles: { table: "epm" },
		exerciseSecondaryMuscles: { table: "esm" },
		exerciseInstructions: { table: "ei" },
		categories: { name: "cat.name" },
		equipment: { name: "eq.name" },
		muscleGroups: { name: "mg.name" },
		weightUnits: { name: "wu.name" },
		repetitionUnits: { name: "ru.name" },
		userProfiles: { userId: "up.user_id" },
		routines: { table: "routines" },
		routineDays: { table: "routine_days" },
		routineDayWeekdays: { table: "routine_day_weekdays" },
		workoutSessions: { table: "workout_sessions" },
		workoutSetGroups: { table: "workout_set_groups" },
		workoutSets: { table: "workout_sets" },
	},
}));

vi.mock("@paralleldrive/cuid2", () => ({
	createId: mocks.createId,
}));

vi.mock("nanoid", () => ({
	nanoid: mocks.nanoid,
}));

vi.mock("drizzle-orm", () => ({
	asc: mocks.asc,
	eq: mocks.eq,
	isNull: mocks.isNull,
	or: mocks.or,
}));

vi.mock("@/db", () => ({
	db: {
		transaction: mocks.transaction,
	},
}));

vi.mock("@/db/schema", () => ({
	schema: mocks.schema,
}));

vi.mock("@/lib/auth-middleware", () => ({
	requireAuth: mocks.requireAuth,
}));

import ImportRoute from "@/routes/api/import";

const handlers = ImportRoute.options.server?.handlers as {
	POST: (args: { request: Request }) => Promise<Response>;
};

describe("POST /api/import", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.requireAuth.mockResolvedValue({ user: { id: "user_1" } });
		let cuidSeq = 0;
		mocks.createId.mockImplementation(() => `cuid_${++cuidSeq}`);
		let nanoSeq = 0;
		mocks.nanoid.mockImplementation(() => `nano_${++nanoSeq}`);
		mocks.insert.mockReturnValue({ values: mocks.insertValues });
		mocks.insertValues.mockResolvedValue(undefined);

		mocks.findManyExercises.mockResolvedValue([
			{ id: "ex_bench", name: "Bench Press" },
		]);
		mocks.findManyCategories.mockResolvedValue([
			{ id: "cat_strength", name: "Strength" },
		]);
		mocks.findManyEquipment.mockResolvedValue([
			{ id: "eq_barbell", name: "Barbell" },
		]);
		mocks.findManyMuscleGroups.mockResolvedValue([
			{ id: "mg_chest", name: "Chest" },
			{ id: "mg_triceps", name: "Triceps" },
		]);
		mocks.findManyWeightUnits.mockResolvedValue([
			{ id: "wu_lb", name: "lb" },
			{ id: "wu_kg", name: "kg" },
		]);
		mocks.findManyRepUnits.mockResolvedValue([
			{ id: "ru_reps", name: "Repetitions" },
			{ id: "ru_sec", name: "Seconds" },
		]);
		mocks.findFirstProfile.mockResolvedValue({
			defaultWeightUnitId: "wu_lb",
			defaultRepetitionUnitId: "ru_reps",
		});

		const tx = {
			insert: mocks.insert,
			query: {
				exercises: { findMany: mocks.findManyExercises },
				categories: { findMany: mocks.findManyCategories },
				equipment: { findMany: mocks.findManyEquipment },
				muscleGroups: { findMany: mocks.findManyMuscleGroups },
				weightUnits: { findMany: mocks.findManyWeightUnits },
				repetitionUnits: { findMany: mocks.findManyRepUnits },
				userProfiles: { findFirst: mocks.findFirstProfile },
			},
		};
		mocks.transaction.mockImplementation(
			async (callback: (txArg: typeof tx) => Promise<unknown>) => callback(tx),
		);
	});

	it("returns 401 when unauthenticated", async () => {
		mocks.requireAuth.mockRejectedValueOnce(
			Response.json({ error: "Unauthorized" }, { status: 401 }),
		);

		const response = await handlers.POST({
			request: new Request("http://localhost/api/import", {
				method: "POST",
				body: JSON.stringify({ format: "csv", content: "a" }),
			}),
		});

		expect(response.status).toBe(401);
	});

	it("returns 400 for invalid request body or unparseable CSV/JSON", async () => {
		const invalidBodyRes = await handlers.POST({
			request: new Request("http://localhost/api/import", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ format: "xml", content: "hi" }),
			}),
		});
		expect(invalidBodyRes.status).toBe(400);

		const badJsonRes = await handlers.POST({
			request: new Request("http://localhost/api/import", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ format: "json", content: "{bad" }),
			}),
		});
		expect(badJsonRes.status).toBe(400);
		await expect(badJsonRes.json()).resolves.toEqual({
			error: "Invalid JSON file",
		});
	});

	it("returns 400 when reference categories or units are not seeded", async () => {
		mocks.findManyCategories.mockResolvedValue([]);

		const response = await handlers.POST({
			request: new Request("http://localhost/api/import", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					format: "csv",
					content:
						"Date,Workout Name,Exercise,Weight,Reps\n2026-04-01,Push,Bench Press,135,10",
				}),
			}),
		});

		expect(response.status).toBe(400);
		await expect(response.json()).resolves.toEqual({
			error:
				"Reference data (categories and units) must be seeded before importing",
		});
	});

	it("imports CSV sessions, matches exercises case-insensitively, creates unmatched custom exercises, and maps unit aliases", async () => {
		const csv = [
			"Date,Workout Name,Exercise,Weight,Weight Unit,Reps,Rep Unit,RPE",
			"2026-04-01T10:00:00.000Z,Push Day,bench press,185,lbs,5,reps,8.5",
			"2026-04-01T10:00:00.000Z,Push Day,Landmine Press,40,kilograms,30,sec,8",
		].join("\n");

		const response = await handlers.POST({
			request: new Request("http://localhost/api/import", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ format: "csv", content: csv }),
			}),
		});

		expect(response.status).toBe(200);
		await expect(response.json()).resolves.toEqual({
			importedSessions: 1,
			importedRoutines: 0,
			createdExercises: 1,
		});

		// Verify custom exercise creation for unmatched "Landmine Press"
		expect(mocks.insert).toHaveBeenCalledWith(mocks.schema.exercises);
		expect(mocks.insertValues).toHaveBeenCalledWith(
			expect.objectContaining({
				name: "Landmine Press",
				categoryId: "cat_strength",
				createdByUserId: "user_1",
			}),
		);
		// Verify existing "Bench Press" matched without duplicating, and unit aliases resolved
		expect(mocks.insertValues).toHaveBeenCalledWith(
			expect.objectContaining({
				exerciseId: "ex_bench",
				weightUnitId: "wu_lb",
				repetitionUnitId: "ru_reps",
			}),
		);
		expect(mocks.insertValues).toHaveBeenCalledWith(
			expect.objectContaining({
				weightUnitId: "wu_kg",
				repetitionUnitId: "ru_sec",
			}),
		);
	});

	it("imports OpenFit JSON backup including custom exercises, routines, and sessions", async () => {
		const json = JSON.stringify({
			version: 1,
			customExercises: [
				{
					name: "Custom Dip",
					category: "Strength",
					level: "intermediate",
					equipment: "Barbell",
					force: "push",
					mechanic: "compound",
					primaryMuscles: ["Chest"],
					secondaryMuscles: ["Triceps"],
					instructions: ["Lower slowly", "Press back up"],
				},
			],
			routines: [
				{
					name: "Upper Lower",
					description: "4-day split",
					days: [
						{
							description: "Upper A",
							weekdays: [1, 4],
							setGroups: [
								{
									type: "NORMAL",
									comment: "Main lift",
									sets: [
										{
											exerciseName: "Custom Dip",
											type: "NORMAL",
											reps: 8,
											repetitionUnit: "Repetitions",
											weight: 25,
											weightUnit: "lb",
											restTime: 90,
											rpe: 8,
										},
									],
								},
							],
						},
					],
				},
			],
			sessions: [
				{
					name: "Upper A",
					notes: "Solid",
					impression: 4,
					startTime: "2026-04-01T10:00:00.000Z",
					endTime: "2026-04-01T10:50:00.000Z",
					setGroups: [
						{
							type: "NORMAL",
							sets: [
								{
									exerciseName: "Bench Press",
									reps: 5,
									weight: 205,
									weightUnit: "unknown-unit",
									repetitionUnit: "unknown-rep",
								},
							],
						},
					],
				},
			],
		});

		const response = await handlers.POST({
			request: new Request("http://localhost/api/import", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ format: "json", content: json }),
			}),
		});

		expect(response.status).toBe(200);
		await expect(response.json()).resolves.toEqual({
			importedSessions: 1,
			importedRoutines: 1,
			createdExercises: 1,
		});
		expect(mocks.insert).toHaveBeenCalledWith(mocks.schema.routines);
		expect(mocks.insert).toHaveBeenCalledWith(mocks.schema.routineDays);
		expect(mocks.insert).toHaveBeenCalledWith(mocks.schema.routineDayWeekdays);
		expect(mocks.insert).toHaveBeenCalledWith(mocks.schema.workoutSessions);
		expect(mocks.insert).toHaveBeenCalledWith(
			mocks.schema.exercisePrimaryMuscles,
		);
		expect(mocks.insert).toHaveBeenCalledWith(
			mocks.schema.exerciseSecondaryMuscles,
		);
		expect(mocks.insert).toHaveBeenCalledWith(
			mocks.schema.exerciseInstructions,
		);
	});

	it("returns 500 when transaction fails unexpectedly", async () => {
		mocks.transaction.mockRejectedValueOnce(new Error("tx error"));

		const response = await handlers.POST({
			request: new Request("http://localhost/api/import", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					format: "csv",
					content: "Exercise,Reps\nBench Press,10",
				}),
			}),
		});

		expect(response.status).toBe(500);
		await expect(response.json()).resolves.toEqual({
			error: "Failed to import data",
		});
	});
});
