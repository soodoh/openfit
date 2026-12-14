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
import type { TestDatabase } from "@/test/test-db";
import { seedReferenceData } from "@/test/workout-seed";

const fixture = vi.hoisted(() => ({
	database: undefined as TestDatabase | undefined,
}));

vi.mock("@/db", async () => {
	const { createTestDatabase } = await import("@/test/test-db");
	fixture.database = await createTestDatabase();
	return { db: fixture.database.db };
});

import "@/db";

const tempDir = mkdtempSync(join(tmpdir(), "openfit-seed-test-"));
const secretPath = join(tempDir, "better_auth_secret");
writeFileSync(secretPath, `${randomBytes(48).toString("base64url")}\n`);
chmodSync(secretPath, 0o400);

function database(): TestDatabase {
	if (!fixture.database) {
		throw new Error("test database was not created");
	}
	return fixture.database;
}

function findExercisesByName(name: string) {
	return database()
		.db.select()
		.from(schema.exercises)
		.where(eq(schema.exercises.name, name));
}

async function countSharedExercises(): Promise<number> {
	const rows = await database()
		.db.select({ id: schema.exercises.id })
		.from(schema.exercises)
		.where(isNull(schema.exercises.createdByUserId));
	return rows.length;
}

describe("seedDatabase", () => {
	let seedDatabase: () => Promise<void>;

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
	});

	beforeEach(() => {
		database().reset();
		vi.spyOn(console, "log").mockImplementation(() => {});
	});

	afterAll(() => {
		vi.restoreAllMocks();
		vi.unstubAllEnvs();
		database().close();
		rmSync(tempDir, { recursive: true, force: true });
	});

	it("seeds a built-in exercise even when a user already has a custom exercise with the same name", async () => {
		const { db } = database();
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
		const { db } = database();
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

	it("seeds the same weight and repetition units in default order as the shared test seed", async () => {
		const { db } = database();

		await seedDatabase();
		const seededWeightUnits = (await db.select().from(schema.weightUnits)).map(
			(unit) => unit.name,
		);
		const seededRepetitionUnits = (
			await db.select().from(schema.repetitionUnits)
		).map((unit) => unit.name);

		database().reset();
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
