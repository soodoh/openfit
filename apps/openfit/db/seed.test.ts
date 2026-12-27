import { randomBytes } from "node:crypto";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq, isNull } from "drizzle-orm";
import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import { schema } from "@/db/schema";
import AdminLookupRoute from "@/routes/api/admin/lookups.$id";
import { database } from "@/test/db-mock";
import { seedReferenceData } from "@/test/workout-seed";

vi.mock("@/db", () => import("@/test/db-mock"));

vi.mock("@/lib/auth-middleware", () => ({ requireAdmin: vi.fn() }));

const tempDir = mkdtempSync(join(tmpdir(), "openfit-seed-test-"));
const secretPath = join(tempDir, "better_auth_secret");
writeFileSync(secretPath, `${randomBytes(48).toString("base64url")}\n`);
chmodSync(secretPath, 0o400);

function findExercisesByName(name: string) {
	return database.db
		.select()
		.from(schema.exercises)
		.where(eq(schema.exercises.name, name));
}

async function countSharedExercises(): Promise<number> {
	const rows = await database.db
		.select({ id: schema.exercises.id })
		.from(schema.exercises)
		.where(isNull(schema.exercises.createdByUserId));
	return rows.length;
}

type LookupType = (typeof schema.seededLookups.$inferSelect)["type"];

async function findLookups(type: LookupType) {
	return database.db.select().from(schema[type]);
}

async function lookupNames(type: LookupType): Promise<string[]> {
	return (await findLookups(type)).map((row) => row.name).sort();
}

async function findLookupId(type: LookupType, name: string): Promise<string> {
	const row = (await findLookups(type)).find((lookup) => lookup.name === name);
	if (!row) {
		throw new Error(`${type} ${name} does not exist`);
	}
	return row.id;
}

/** Calls the admin lookup route, as the Admin page does. */
async function changeLookup(
	method: "PATCH" | "DELETE",
	type: LookupType,
	id: string,
	name?: string,
) {
	const { options } = AdminLookupRoute as unknown as {
		options: {
			server: {
				handlers: Record<
					string,
					(args: {
						request: Request;
						params: Record<string, string>;
					}) => Promise<Response>
				>;
			};
		};
	};
	const response = await options.server.handlers[method]({
		request: new Request(
			`http://localhost/api/admin/lookups/${id}?type=${type}`,
			{
				method,
				...(method === "PATCH" ? { body: JSON.stringify({ type, name }) } : {}),
			},
		),
		params: { id },
	});
	expect(response.status).toBe(200);
}

async function renameLookup(type: LookupType, from: string, to: string) {
	const id = await findLookupId(type, from);
	await changeLookup("PATCH", type, id, to);
	return id;
}

/** Deletes a lookup, first removing the exercises that keep it in use. */
async function deleteLookup(type: LookupType, name: string) {
	const { db } = database;
	const id = await findLookupId(type, name);
	if (type === "equipment") {
		await db
			.delete(schema.exercises)
			.where(eq(schema.exercises.equipmentId, id));
	}
	if (type === "categories") {
		await db
			.delete(schema.exercises)
			.where(eq(schema.exercises.categoryId, id));
	}
	await changeLookup("DELETE", type, id);
}

async function findMuscleGroupIds(
	table:
		| typeof schema.exercisePrimaryMuscles
		| typeof schema.exerciseSecondaryMuscles,
	exerciseId: string,
): Promise<string[]> {
	const rows = await database.db
		.select()
		.from(table)
		.where(eq(table.exerciseId, exerciseId));
	return rows.map((row) => row.muscleGroupId);
}

describe("seedDatabase", () => {
	let seedDatabase: () => Promise<void>;
	let catalog: typeof import("@/lib/exercise-catalog");

	beforeAll(async () => {
		for (const key of [
			"OPENFIT_ADMIN_USER",
			"OPENFIT_ADMIN_PASSWORD_FILE",
			"ADMIN_USER",
			"ADMIN_PASSWORD",
			"DATABASE_URL",
		]) {
			vi.stubEnv(key, "");
		}
		vi.stubEnv("OPENFIT_ORIGIN", "http://localhost:3000");
		vi.stubEnv("OPENFIT_DATA_DIR", tempDir);
		vi.stubEnv("OPENFIT_BETTER_AUTH_SECRET_FILE", secretPath);
		vi.stubEnv("OPENFIT_SKIP_EXERCISE_IMAGE_DOWNLOADS", "true");

		({ seedDatabase } = await import("@/db/seed"));
		catalog = await import("@/lib/exercise-catalog");
	});

	beforeEach(() => {
		database.reset();
		vi.spyOn(console, "log").mockImplementation(() => {});
	});

	afterAll(() => {
		vi.restoreAllMocks();
		vi.unstubAllEnvs();
		database.close();
		rmSync(tempDir, { recursive: true, force: true });
	});

	it("seeds a built-in exercise even when a user already has a custom exercise with the same name", async () => {
		const { db } = database;
		await db.insert(schema.users).values({
			id: "user_1",
			name: "Alice",
			email: "alice@example.com",
		});
		await db.insert(schema.categories).values({
			id: "cat_cardio",
			name: "Cardio",
		});
		await db.insert(schema.exercises).values({
			id: "custom_squat",
			name: "Barbell Squat",
			categoryId: "cat_cardio",
			level: "expert",
			createdByUserId: "user_1",
		});

		await seedDatabase();

		const matchingExercises = await findExercisesByName("Barbell Squat");

		expect(matchingExercises).toHaveLength(2);
		expect(matchingExercises).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					id: "custom_squat",
					name: "Barbell Squat",
					categoryId: "cat_cardio",
					level: "expert",
					createdByUserId: "user_1",
				}),
				expect.objectContaining({
					name: "Barbell Squat",
					level: "beginner",
					force: "push",
					mechanic: "compound",
					createdByUserId: null,
				}),
			]),
		);
	});

	it("skips already-present shared exercises across repeated seed runs", async () => {
		const { db } = database;
		await db.insert(schema.categories).values({
			id: "cat_strength",
			name: "Strength",
		});
		await db.insert(schema.exercises).values({
			id: "instance_squat",
			name: "Barbell Squat",
			categoryId: "cat_strength",
			level: "expert",
			createdByUserId: null,
		});

		await seedDatabase();
		const sharedAfterFirstRun = await countSharedExercises();

		await seedDatabase();
		const sharedAfterSecondRun = await countSharedExercises();

		expect(sharedAfterFirstRun).toBeGreaterThan(800);
		expect(sharedAfterSecondRun).toBe(sharedAfterFirstRun);

		await expect(findExercisesByName("Barbell Squat")).resolves.toEqual([
			expect.objectContaining({
				id: "instance_squat",
				name: "Barbell Squat",
				level: "expert",
				createdByUserId: null,
			}),
		]);

		await expect(findExercisesByName("3/4 Sit-Up")).resolves.toEqual([
			expect.objectContaining({
				name: "3/4 Sit-Up",
				level: "beginner",
				createdByUserId: null,
			}),
		]);
	});

	it("marks Band Assisted Pull-Up as assisted on a fresh seed, and leaves one the instance has as it is", async () => {
		const name = "Band Assisted Pull-Up";
		await seedDatabase();

		await expect(findExercisesByName(name)).resolves.toMatchObject([
			{ loadType: "assisted" },
		]);
		await expect(findExercisesByName("Barbell Squat")).resolves.toMatchObject([
			{ loadType: "external" },
		]);

		await database.db
			.update(schema.exercises)
			.set({ loadType: "external" })
			.where(eq(schema.exercises.name, name));
		await seedDatabase();

		await expect(findExercisesByName(name)).resolves.toMatchObject([
			{ loadType: "external" },
		]);
	});

	it("gives exactly the pull-ups, chin-ups, dips and muscle-ups the bodyweight load type, and leaves one the instance has as it is", async () => {
		await seedDatabase();

		const bodyweight = await database.db
			.select({ name: schema.exercises.name })
			.from(schema.exercises)
			.where(eq(schema.exercises.loadType, "bodyweight"));
		expect(bodyweight.map(({ name }) => name).sort()).toEqual([
			"Chin-Up",
			"Dips - Chest Version",
			"Dips - Triceps Version",
			"Gironda Sternum Chins",
			"Gorilla Chin/Crunch",
			"Kipping Muscle Up",
			"Mixed Grip Chin",
			"Muscle Up",
			"One Arm Chin-Up",
			"Parallel Bar Dip",
			"Pullups",
			"Ring Dips",
			"Rocky Pull-Ups/Pulldowns",
			"Side To Side Chins",
			"V-Bar Pullup",
			"Weighted Pull Ups",
			"Wide-Grip Rear Pull-Up",
		]);

		await database.db
			.update(schema.exercises)
			.set({ loadType: "external" })
			.where(eq(schema.exercises.name, "Pullups"));
		await seedDatabase();

		await expect(findExercisesByName("Pullups")).resolves.toMatchObject([
			{ loadType: "external" },
		]);
	});

	async function findSharedExerciseId(name: string): Promise<string> {
		const [exercise] = await findExercisesByName(name);
		if (!exercise) {
			throw new Error(`${name} was not seeded`);
		}
		return exercise.id;
	}

	it("keeps a built-in exercise an administrator deleted out of later seed runs", async () => {
		await seedDatabase();
		const sharedAfterFirstRun = await countSharedExercises();
		await catalog.deleteExercise(
			{ role: "admin" },
			await findSharedExerciseId("3/4 Sit-Up"),
		);

		await seedDatabase();
		await seedDatabase();

		await expect(findExercisesByName("3/4 Sit-Up")).resolves.toEqual([]);
		expect(await countSharedExercises()).toBe(sharedAfterFirstRun - 1);
	});

	it("does not seed a renamed built-in exercise again under its original name", async () => {
		await seedDatabase();
		const sharedAfterFirstRun = await countSharedExercises();
		const id = await findSharedExerciseId("3/4 Sit-Up");
		await catalog.updateExercise({ role: "admin" }, id, {
			name: "Three-Quarter Sit-Up",
		});

		await seedDatabase();

		await expect(findExercisesByName("3/4 Sit-Up")).resolves.toEqual([]);
		await expect(
			findExercisesByName("Three-Quarter Sit-Up"),
		).resolves.toMatchObject([{ id }]);
		expect(await countSharedExercises()).toBe(sharedAfterFirstRun);
	});

	it("keeps a built-in exercise deleted on an install that was seeded before this record existed", async () => {
		const { db } = database;
		await db.insert(schema.categories).values({
			id: "cat_strength",
			name: "Strength",
		});
		await db.insert(schema.exercises).values({
			id: "old_sit_up",
			name: "3/4 Sit-Up",
			categoryId: "cat_strength",
		});
		await seedDatabase();
		await catalog.deleteExercise({ role: "admin" }, "old_sit_up");

		await seedDatabase();

		await expect(findExercisesByName("3/4 Sit-Up")).resolves.toEqual([]);
	});

	it("seeds an exercise added by a later release, even after a custom exercise of that name was renamed", async () => {
		const { db } = database;
		const { exercises: catalogEntries } = await import(
			"@/db/seedData/exercises"
		);
		await seedDatabase();
		await db.insert(schema.users).values({
			id: "user_1",
			name: "Alice",
			email: "alice@example.com",
		});
		const [category] = await db.select().from(schema.categories);
		const user = { role: "user", userId: "user_1" } as const;
		const renamed = await catalog.createExercise(user, {
			name: "Later Release Press",
			categoryId: category.id,
		});
		const deleted = await catalog.createExercise(user, {
			name: "Later Release Row",
			categoryId: category.id,
		});
		await seedDatabase();
		await catalog.updateExercise(user, renamed.id, { name: "My Press" });
		await catalog.deleteExercise(user, deleted.id);
		const added = ["Later Release Press", "Later Release Row"];

		catalogEntries.push(
			...added.map((name) => ({ ...catalogEntries[0], name })),
		);
		try {
			await seedDatabase();
		} finally {
			catalogEntries.splice(-added.length);
		}

		for (const name of added) {
			await expect(findExercisesByName(name)).resolves.toMatchObject([
				{ createdByUserId: null },
			]);
		}
	});

	it.each([
		{ type: "equipment", from: "Body Only", to: "Bodyweight" },
		{ type: "categories", from: "Cardio", to: "Conditioning" },
		{ type: "muscleGroups", from: "Abdominals", to: "Abs" },
		{ type: "repetitionUnits", from: "Seconds", to: "Secs" },
		{ type: "weightUnits", from: "Body Weight", to: "Bodyweight" },
	] as const)(
		"does not create a renamed built-in of $type again under its old name",
		async ({ type, from, to }) => {
			await seedDatabase();
			const namesAfterFirstRun = await lookupNames(type);
			const id = await renameLookup(type, from, to);

			await seedDatabase();
			await seedDatabase();

			expect(await lookupNames(type)).toEqual(
				namesAfterFirstRun.map((name) => (name === from ? to : name)).sort(),
			);
			expect(await findLookupId(type, to)).toBe(id);
		},
	);

	it.each([
		{ type: "equipment", name: "Foam Roll" },
		{ type: "categories", name: "Strongman" },
		{ type: "muscleGroups", name: "Neck" },
		{ type: "repetitionUnits", name: "Kilometers" },
		{ type: "weightUnits", name: "Body Weight" },
	] as const)(
		"keeps a deleted built-in of $type out of later seed runs",
		async ({ type, name }) => {
			await seedDatabase();
			const namesAfterFirstRun = await lookupNames(type);
			await deleteLookup(type, name);

			await seedDatabase();
			await seedDatabase();

			expect(await lookupNames(type)).toEqual(
				namesAfterFirstRun.filter((existing) => existing !== name),
			);
		},
	);

	it("does not duplicate the lookups of an install seeded before they were recorded, and keeps later renames", async () => {
		const { db } = database;
		await db
			.insert(schema.equipment)
			.values({ id: "old_body_only", name: "Body Only" });
		await seedDatabase();
		await expect(findLookupId("equipment", "Body Only")).resolves.toBe(
			"old_body_only",
		);
		await renameLookup("equipment", "Body Only", "Bodyweight");

		await seedDatabase();

		expect(await lookupNames("equipment")).not.toContain("Body Only");
	});

	it("adds a lookup from a later release to an existing install", async () => {
		const { WEIGHT_UNITS } = await import("@/lib/units");
		const releaseUnits = WEIGHT_UNITS as unknown as string[];
		await seedDatabase();

		releaseUnits.push("stone");
		try {
			await seedDatabase();
		} finally {
			releaseUnits.pop();
		}

		expect(await lookupNames("weightUnits")).toEqual([
			"Body Weight",
			"kg",
			"lb",
			"stone",
		]);
	});

	/** Runs the seed as a release whose catalog has one more exercise would. */
	async function seedLaterRelease(name: string) {
		const { exercises: catalogEntries } = await import(
			"@/db/seedData/exercises"
		);
		catalogEntries.push({
			...catalogEntries[0],
			name,
			equipment: "body only",
			category: "cardio",
			primaryMuscles: ["abdominals", "chest"],
			secondaryMuscles: ["neck"],
		});
		try {
			await seedDatabase();
		} finally {
			catalogEntries.pop();
		}
		return findExercisesByName(name);
	}

	it("links an exercise from a later release to renamed lookups", async () => {
		await seedDatabase();
		const equipmentId = await renameLookup(
			"equipment",
			"Body Only",
			"Bodyweight",
		);
		const categoryId = await renameLookup(
			"categories",
			"Cardio",
			"Conditioning",
		);
		const absId = await renameLookup("muscleGroups", "Abdominals", "Abs");
		const chestId = await findLookupId("muscleGroups", "Chest");
		const neckId = await renameLookup("muscleGroups", "Neck", "Cervical");

		const [exercise] = await seedLaterRelease("Later Release Crunch");

		expect(exercise).toMatchObject({ equipmentId, categoryId });
		await expect(
			findMuscleGroupIds(schema.exercisePrimaryMuscles, exercise.id),
		).resolves.toEqual([absId, chestId]);
		await expect(
			findMuscleGroupIds(schema.exerciseSecondaryMuscles, exercise.id),
		).resolves.toEqual([neckId]);
	});

	it("leaves deleted equipment and muscles off an exercise from a later release", async () => {
		await seedDatabase();
		const chestId = await findLookupId("muscleGroups", "Chest");
		await deleteLookup("equipment", "Body Only");
		await deleteLookup("muscleGroups", "Abdominals");
		await deleteLookup("muscleGroups", "Neck");

		const [exercise] = await seedLaterRelease("Later Release Crunch");

		expect(exercise).toMatchObject({ equipmentId: null });
		await expect(
			findMuscleGroupIds(schema.exercisePrimaryMuscles, exercise.id),
		).resolves.toEqual([chestId]);
		await expect(
			findMuscleGroupIds(schema.exerciseSecondaryMuscles, exercise.id),
		).resolves.toEqual([]);
	});

	it("does not treat another built-in renamed to a deleted lookup's name as that lookup", async () => {
		await seedDatabase();
		await deleteLookup("muscleGroups", "Chest");
		await deleteLookup("muscleGroups", "Abdominals");
		const neckId = await renameLookup("muscleGroups", "Neck", "Chest");

		const [exercise] = await seedLaterRelease("Later Release Crunch");

		await expect(
			findMuscleGroupIds(schema.exercisePrimaryMuscles, exercise.id),
		).resolves.toEqual([]);
		await expect(
			findMuscleGroupIds(schema.exerciseSecondaryMuscles, exercise.id),
		).resolves.toEqual([neckId]);
	});

	it("skips an exercise from a later release whose category was deleted, until the category is added again", async () => {
		const { db } = database;
		await seedDatabase();
		await deleteLookup("categories", "Cardio");

		await expect(seedLaterRelease("Later Release Run")).resolves.toEqual([]);
		await db
			.insert(schema.categories)
			.values({ id: "new_cardio", name: "Cardio" });

		await expect(seedLaterRelease("Later Release Run")).resolves.toMatchObject([
			{ categoryId: "new_cardio" },
		]);
	});

	it("seeds the same weight and repetition units in default order as the shared test seed", async () => {
		const { db } = database;

		await seedDatabase();
		const seededWeightUnits = (await db.select().from(schema.weightUnits)).map(
			(unit) => unit.name,
		);
		const seededRepetitionUnits = (
			await db.select().from(schema.repetitionUnits)
		).map((unit) => unit.name);

		database.reset();
		await seedReferenceData(db);
		const testWeightUnits = (await db.select().from(schema.weightUnits)).map(
			(unit) => unit.name,
		);
		const testRepetitionUnits = (
			await db.select().from(schema.repetitionUnits)
		).map((unit) => unit.name);

		expect(seededWeightUnits).toEqual(["lb", "kg", "Body Weight"]);
		expect(seededRepetitionUnits).toEqual([
			"Repetitions",
			"Seconds",
			"Minutes",
			"Miles",
			"Kilometers",
		]);
		expect(testWeightUnits).toEqual(seededWeightUnits);
		expect(testRepetitionUnits).toEqual(seededRepetitionUnits);
	});
});
