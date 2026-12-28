import { randomBytes } from "node:crypto";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { schema } from "@/db/schema";
import { applyMigrations, createTestDatabase } from "@/test/test-db";

const CATALOG_KEYS = "0013_catalog_keys.sql";

const database = await createTestDatabase((name) => name < CATALOG_KEYS);

vi.mock("@/db", () => ({ db: database.db }));

const tempDir = mkdtempSync(join(tmpdir(), "openfit-catalog-keys-test-"));

afterAll(() => {
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
	database.close();
	rmSync(tempDir, { recursive: true, force: true });
});

const KEYED_TABLES = [
	"categories",
	"equipment",
	"exercises",
	"muscle_groups",
	"repetition_units",
	"weight_units",
];

type Row = Record<string, unknown>;

/** Every row of every table, by table. */
function readRows(): Record<string, Row[]> {
	const tables = database.sqlite
		.prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
		.all() as Array<{ name: string }>;
	return Object.fromEntries(
		tables.map(({ name }) => [
			name,
			database.sqlite.prepare(`SELECT * FROM "${name}"`).all() as Row[],
		]),
	);
}

/** Migrates as Drizzle's migrator does, inside a transaction. */
function migrate(include: (name: string) => boolean) {
	database.sqlite.exec("BEGIN");
	applyMigrations(database.sqlite, include);
	database.sqlite.exec("COMMIT");
}

/** An instance that has been seeded and used. */
function fillDatabase() {
	database.sqlite.exec(`
		INSERT INTO users (id, name, email, email_verified, created_at, updated_at)
			VALUES ('user', 'User', 'user@example.com', 0, 1, 1);
		INSERT INTO categories (id, name, created_at) VALUES ('strength', 'Strength', 1);
		INSERT INTO equipment (id, name, created_at) VALUES ('barbell', 'Barbell', 1);
		INSERT INTO muscle_groups (id, name, created_at) VALUES ('quads', 'Quadriceps', 1);
		INSERT INTO repetition_units (id, name, created_at) VALUES ('reps', 'Repetitions', 1);
		INSERT INTO weight_units (id, name, created_at) VALUES ('lb', 'lb', 1);
		INSERT INTO seeded_lookups (type, name, lookup_id) VALUES
			('categories', 'Strength', 'strength'),
			('equipment', 'Barbell', 'barbell'),
			('muscleGroups', 'Quadriceps', 'quads'),
			('repetitionUnits', 'Repetitions', 'reps'),
			('weightUnits', 'lb', 'lb');
		INSERT INTO exercises (id, name, equipment_id, category_id, created_at, updated_at)
			VALUES ('squat', 'Barbell Squat', 'barbell', 'strength', 1, 1);
		INSERT INTO exercises (id, name, category_id, created_by_user_id, created_at, updated_at)
			VALUES ('custom', 'My Squat', 'strength', 'user', 1, 1);
		INSERT INTO seeded_exercise_names (name) VALUES ('Barbell Squat');
		INSERT INTO exercise_primary_muscles (id, exercise_id, muscle_group_id)
			VALUES ('primary', 'squat', 'quads');
		INSERT INTO gyms (id, user_id, name, created_at, updated_at)
			VALUES ('gym', 'user', 'Home', 1, 1);
		INSERT INTO gym_equipment (id, gym_id, equipment_id)
			VALUES ('gym-barbell', 'gym', 'barbell');
		INSERT INTO workout_set_groups (id, user_id, "order", created_at, updated_at)
			VALUES ('group', 'user', 0, 1, 1);
		INSERT INTO workout_sets (id, user_id, set_group_id, exercise_id, type, "order", reps,
			repetition_unit_id, weight, weight_unit_id, rest_time, completed, created_at, updated_at)
			VALUES ('set', 'user', 'group', 'squat', 'NORMAL', 0, 5, 'reps', 100, 'lb', 90, 1, 1, 1);
	`);
}

/** Stubs what seeding reads from the environment. */
function stubSeedEnvironment() {
	const secretPath = join(tempDir, "better_auth_secret");
	writeFileSync(secretPath, `${randomBytes(48).toString("base64url")}\n`);
	chmodSync(secretPath, 0o400);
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
}

it("keeps every row of a filled database, without catalog keys, and seeds it as before", async () => {
	fillDatabase();
	const before = readRows();

	migrate((name) => name === CATALOG_KEYS);

	const migrated = readRows();
	expect(migrated).toEqual({
		...Object.fromEntries(
			Object.entries(before).map(([table, rows]) => [
				table,
				KEYED_TABLES.includes(table)
					? rows.map((row) => ({ ...row, catalog_key: null }))
					: rows,
			]),
		),
		exercise_aliases: [],
	});
	expect(database.sqlite.prepare("PRAGMA foreign_key_check").all()).toEqual([]);

	// Seeding writes with today's schema, so it needs the later migrations too.
	migrate((name) => name > CATALOG_KEYS);
	// Those may add columns, so compare what seeding leaves with the rows as they are now.
	const upToDate = readRows();
	stubSeedEnvironment();
	vi.spyOn(console, "log").mockImplementation(() => {});
	const { seedDatabase } = await import("@/db/seed");

	await seedDatabase();

	const seeded = readRows();
	for (const table of KEYED_TABLES) {
		expect(seeded[table]).toEqual(expect.arrayContaining(upToDate[table]));
		expect(seeded[table].filter((row) => row.catalog_key !== null)).toEqual([]);
	}
	expect(seeded.exercises.length).toBeGreaterThan(upToDate.exercises.length);
	expect(
		seeded.exercises.filter((row) => row.name === "Barbell Squat"),
	).toHaveLength(1);
});

const migratedSchema = await createTestDatabase();

describe("the migrated schema", () => {
	const { db, reset, close } = migratedSchema;

	beforeEach(async () => {
		reset();
		await db.insert(schema.categories).values({ id: "c", name: "Strength" });
		await db.insert(schema.exercises).values(
			["hinge", "deadlift"].map((id) => ({
				id,
				name: id,
				categoryId: "c",
			})),
		);
	});

	afterAll(close);

	const lookup = (id: string) => ({ id, name: id, catalogKey: "shipped" });

	it.each([
		{ type: "categories", table: schema.categories },
		{ type: "equipment", table: schema.equipment },
		{ type: "muscle groups", table: schema.muscleGroups },
		{ type: "repetition units", table: schema.repetitionUnits },
		{ type: "weight units", table: schema.weightUnits },
	])("gives no two $type the same catalog key", async ({ table }) => {
		await db.insert(table).values(lookup("first"));

		expect(() => db.insert(table).values(lookup("second")).run()).toThrow(
			/UNIQUE constraint failed/,
		);
	});

	it("gives no two exercises the same catalog key", () => {
		const setKey = (id: string) =>
			db
				.update(schema.exercises)
				.set({ catalogKey: "deadlift" })
				.where(eq(schema.exercises.id, id))
				.run();
		setKey("deadlift");

		expect(() => setKey("hinge")).toThrow(/UNIQUE constraint failed/);
	});

	/** Gives an exercise the alias "RDL". */
	const addAlias = (
		id: string,
		exerciseId: string,
		isImportDefault?: boolean,
	) =>
		db
			.insert(schema.exerciseAliases)
			.values({
				id,
				exerciseId,
				alias: "RDL",
				normalizedAlias: "rdl",
				isImportDefault,
			})
			.run();

	it("gives an exercise a normalized alias only once", () => {
		addAlias("first", "hinge");

		expect(() => addAlias("second", "hinge")).toThrow(
			/UNIQUE constraint failed/,
		);
	});

	it("lets exercises share an alias, with at most one import default", async () => {
		await db.insert(schema.exercises).values({
			id: "romanian",
			name: "romanian",
			categoryId: "c",
		});
		addAlias("first", "hinge");
		addAlias("second", "deadlift");
		addAlias("third", "romanian", true);

		expect(() =>
			db
				.update(schema.exerciseAliases)
				.set({ isImportDefault: true })
				.where(eq(schema.exerciseAliases.id, "first"))
				.run(),
		).toThrow(/UNIQUE constraint failed/);
	});

	it("deletes an exercise's aliases with it", async () => {
		addAlias("first", "hinge", true);
		addAlias("second", "deadlift");

		await db.delete(schema.exercises).where(eq(schema.exercises.id, "hinge"));

		await expect(
			db.query.exercises.findMany({ with: { aliases: true } }),
		).resolves.toMatchObject([
			{
				id: "deadlift",
				aliases: [
					{
						id: "second",
						exerciseId: "deadlift",
						alias: "RDL",
						normalizedAlias: "rdl",
						isImportDefault: false,
					},
				],
			},
		]);
	});
});
