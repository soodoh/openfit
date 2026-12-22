import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";

const MIGRATIONS = new URL("../../db/migrations/", import.meta.url);
const ARCHIVE_EXERCISES = "0006_archive_exercises.sql";

it("migrates existing sets unchanged and stops exercise deletion from cascading to them", () => {
	const sqlite = new DatabaseSync(":memory:");
	const apply = (name: string) =>
		sqlite.exec(readFileSync(new URL(name, MIGRATIONS), "utf8"));
	for (const name of readdirSync(MIGRATIONS)
		.filter((name) => name.endsWith(".sql") && name < ARCHIVE_EXERCISES)
		.sort()) {
		apply(name);
	}
	sqlite.exec(`
		PRAGMA foreign_keys=ON;
		INSERT INTO users (id, name, email, email_verified, created_at, updated_at)
			VALUES ('user', 'User', 'user@example.com', 0, 1, 1);
		INSERT INTO categories (id, name, created_at) VALUES ('strength', 'Strength', 1);
		INSERT INTO repetition_units (id, name, created_at) VALUES ('reps', 'Repetitions', 1);
		INSERT INTO weight_units (id, name, created_at) VALUES ('kg', 'kg', 1);
		INSERT INTO exercises (id, name, category_id, created_at, updated_at)
			VALUES ('bench', 'Bench Press', 'strength', 1, 1);
		INSERT INTO workout_set_groups (id, user_id, "order", created_at, updated_at)
			VALUES ('group', 'user', 0, 1, 1);
		INSERT INTO workout_sets (id, user_id, set_group_id, exercise_id, type, "order", reps,
			repetition_unit_id, weight, weight_unit_id, rest_time, rpe, completed, created_at, updated_at)
			VALUES ('set', 'user', 'group', 'bench', 'WARMUP', 2, 8, 'reps', 62.5, 'kg', 90, 8.5, 1, 3, 4);
	`);
	const readSets = () => sqlite.prepare("SELECT * FROM workout_sets").all();
	const before = readSets();
	expect(before).toHaveLength(1);

	// Drizzle's migrator runs inside a transaction, where the migration's
	// `PRAGMA foreign_keys=OFF` has no effect.
	sqlite.exec("BEGIN");
	apply(ARCHIVE_EXERCISES);
	sqlite.exec("COMMIT");

	expect(readSets()).toEqual(before);
	expect(sqlite.prepare("SELECT archived_at FROM exercises").all()).toEqual([
		{ archived_at: null },
	]);
	expect(sqlite.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
	expect(() => sqlite.exec("DELETE FROM exercises")).toThrow(
		/FOREIGN KEY constraint failed/,
	);
	sqlite.close();
});
