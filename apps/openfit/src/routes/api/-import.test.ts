import { asc } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { schema } from "@/db/schema";

const fixture = vi.hoisted(() => ({
	database: undefined as import("@/test/test-db").TestDatabase | undefined,
}));
const mocks = vi.hoisted(() => ({ requireAuth: vi.fn() }));

vi.mock("@/db", async () => {
	const { createTestDatabase } = await import("@/test/test-db");
	fixture.database = await createTestDatabase({
		emulateAsyncTransactions: false,
	});
	return { db: fixture.database.db };
});

vi.mock("@/lib/auth-middleware", () => ({
	requireAuth: mocks.requireAuth,
}));

import ImportRoute from "@/routes/api/import";

const handlers = ImportRoute.options.server?.handlers as {
	POST: (args: { request: Request }) => Promise<Response>;
};

function database() {
	if (!fixture.database) {
		throw new Error("test database was not created");
	}
	return fixture.database;
}

function postImport(body: unknown) {
	return handlers.POST({
		request: new Request("http://localhost/api/import", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(body),
		}),
	});
}

function seedReferenceData() {
	const { db } = database();
	db.insert(schema.users)
		.values({ id: "user_1", name: "User One", email: "one@example.com" })
		.run();
	db.insert(schema.categories)
		.values({ id: "cat_strength", name: "Strength" })
		.run();
	db.insert(schema.equipment)
		.values({ id: "eq_barbell", name: "Barbell" })
		.run();
	db.insert(schema.muscleGroups)
		.values([
			{ id: "mg_chest", name: "Chest" },
			{ id: "mg_triceps", name: "Triceps" },
		])
		.run();
	db.insert(schema.weightUnits)
		.values([
			{ id: "wu_lb", name: "lb" },
			{ id: "wu_kg", name: "kg" },
		])
		.run();
	db.insert(schema.repetitionUnits)
		.values([
			{ id: "ru_reps", name: "Repetitions" },
			{ id: "ru_sec", name: "Seconds" },
		])
		.run();
	db.insert(schema.exercises)
		.values({
			id: "ex_bench",
			name: "Bench Press",
			categoryId: "cat_strength",
		})
		.run();
}

function savedRows() {
	const { db } = database();
	return {
		exercises: db.select().from(schema.exercises).all(),
		primaryMuscles: db.select().from(schema.exercisePrimaryMuscles).all(),
		secondaryMuscles: db.select().from(schema.exerciseSecondaryMuscles).all(),
		instructions: db
			.select()
			.from(schema.exerciseInstructions)
			.orderBy(asc(schema.exerciseInstructions.order))
			.all(),
		routines: db.select().from(schema.routines).all(),
		routineDays: db.select().from(schema.routineDays).all(),
		weekdays: db.select().from(schema.routineDayWeekdays).all(),
		sessions: db.select().from(schema.workoutSessions).all(),
		setGroups: db.select().from(schema.workoutSetGroups).all(),
		sets: db.select().from(schema.workoutSets).all(),
	};
}

const jsonBackup = JSON.stringify({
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

describe("POST /api/import", () => {
	beforeEach(() => {
		database().reset();
		seedReferenceData();
		mocks.requireAuth.mockReset();
		mocks.requireAuth.mockResolvedValue({ user: { id: "user_1" } });
	});

	afterAll(() => database().close());

	it("returns 401 when unauthenticated", async () => {
		mocks.requireAuth.mockRejectedValueOnce(
			Response.json({ error: "Unauthorized" }, { status: 401 }),
		);

		const response = await postImport({ format: "csv", content: "a" });

		expect(response.status).toBe(401);
	});

	it("returns 400 for invalid request body or unparseable CSV/JSON", async () => {
		const invalidBodyRes = await postImport({ format: "xml", content: "hi" });
		expect(invalidBodyRes.status).toBe(400);

		const badJsonRes = await postImport({ format: "json", content: "{bad" });
		expect(badJsonRes.status).toBe(400);
		await expect(badJsonRes.json()).resolves.toEqual({
			error: "Invalid JSON file",
		});
	});

	it("returns 400 when reference categories or units are not seeded", async () => {
		database().reset();

		const response = await postImport({
			format: "csv",
			content:
				"Date,Workout Name,Exercise,Weight,Reps\n2026-04-01,Push,Bench Press,135,10",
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

		const response = await postImport({ format: "csv", content: csv });

		expect(response.status).toBe(200);
		await expect(response.json()).resolves.toEqual({
			importedSessions: 1,
			importedRoutines: 0,
			createdExercises: 1,
		});

		const rows = savedRows();
		expect(rows.exercises).toHaveLength(2);
		const landmine = rows.exercises.find(
			(exercise) => exercise.name === "Landmine Press",
		);
		expect(landmine).toMatchObject({
			categoryId: "cat_strength",
			createdByUserId: "user_1",
		});
		expect(rows.sessions).toEqual([
			expect.objectContaining({ name: "Push Day", userId: "user_1" }),
		]);
		expect(rows.sets).toHaveLength(2);
		expect(rows.sets).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					exerciseId: "ex_bench",
					weightUnitId: "wu_lb",
					repetitionUnitId: "ru_reps",
				}),
				expect.objectContaining({
					exerciseId: landmine?.id,
					weightUnitId: "wu_kg",
					repetitionUnitId: "ru_sec",
				}),
			]),
		);
	});

	it("imports OpenFit JSON backup including custom exercises, routines, and sessions", async () => {
		// Neither default is the first unit by name, which is the fallback without one.
		database()
			.db.insert(schema.userProfiles)
			.values({
				id: "profile_1",
				userId: "user_1",
				defaultWeightUnitId: "wu_lb",
				defaultRepetitionUnitId: "ru_sec",
			})
			.run();

		const response = await postImport({
			format: "json",
			content: jsonBackup,
		});

		expect(response.status).toBe(200);
		await expect(response.json()).resolves.toEqual({
			importedSessions: 1,
			importedRoutines: 1,
			createdExercises: 1,
		});

		const rows = savedRows();
		expect(rows.exercises).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					name: "Custom Dip",
					equipmentId: "eq_barbell",
					level: "intermediate",
					force: "push",
					mechanic: "compound",
				}),
			]),
		);
		expect(rows.primaryMuscles).toEqual([
			expect.objectContaining({ muscleGroupId: "mg_chest" }),
		]);
		expect(rows.secondaryMuscles).toEqual([
			expect.objectContaining({ muscleGroupId: "mg_triceps" }),
		]);
		expect(rows.instructions.map((row) => row.instruction)).toEqual([
			"Lower slowly",
			"Press back up",
		]);
		expect(rows.routines).toEqual([
			expect.objectContaining({ name: "Upper Lower", userId: "user_1" }),
		]);
		expect(rows.routineDays).toEqual([
			expect.objectContaining({ description: "Upper A" }),
		]);
		expect(rows.weekdays.map((row) => row.weekday).sort()).toEqual([1, 4]);
		expect(rows.sessions).toEqual([
			expect.objectContaining({ name: "Upper A", impression: 4 }),
		]);
		expect(rows.setGroups).toHaveLength(2);
		expect(rows.sets).toHaveLength(2);
		// The session's units are unknown, so its set takes the profile's defaults.
		expect(rows.sets).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					exerciseId: "ex_bench",
					weightUnitId: "wu_lb",
					repetitionUnitId: "ru_sec",
				}),
			]),
		);
	});

	it.each([
		{
			source: "a CSV file",
			format: "csv",
			content: "Exercise,Reps\nLandmine Press,10",
		},
		{ source: "a JSON backup", format: "json", content: jsonBackup },
	])(
		"saves nothing when importing $source fails partway",
		async ({ format, content }) => {
			const before = savedRows();
			// Sets are the last rows written, after the exercises, routines and sessions.
			database().sqlite.exec(
				"create temp trigger fail_session_set before insert on workout_sets when (select session_id from workout_set_groups where id = new.set_group_id) is not null begin select raise(abort, 'insert blocked'); end",
			);

			try {
				const response = await postImport({
					format,
					content,
				});

				expect(response.status).toBe(500);
				await expect(response.json()).resolves.toEqual({
					error: "Failed to import data",
				});
			} finally {
				database().sqlite.exec("drop trigger fail_session_set");
			}

			expect(savedRows()).toEqual(before);
		},
	);
});
