import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";

const MIGRATIONS = new URL("../../db/migrations/", import.meta.url);
const EXERCISE_LOAD_TYPE = "0009_exercise_load_type.sql";

it("migrates existing exercises to an external load, whatever their name", () => {
	const sqlite = new DatabaseSync(":memory:");
	const apply = (name: string) =>
		sqlite.exec(readFileSync(new URL(name, MIGRATIONS), "utf8"));
	for (const name of readdirSync(MIGRATIONS)
		.filter((name) => name.endsWith(".sql") && name < EXERCISE_LOAD_TYPE)
		.sort()) {
		apply(name);
	}
	sqlite.exec(`
		INSERT INTO categories (id, name, created_at) VALUES ('strength', 'Strength', 1);
		INSERT INTO exercises (id, name, category_id, created_at, updated_at)
			VALUES ('pull_up', 'Band Assisted Pull-Up', 'strength', 1, 1);
	`);

	apply(EXERCISE_LOAD_TYPE);

	expect(sqlite.prepare("SELECT id, load_type FROM exercises").all()).toEqual([
		{ id: "pull_up", load_type: "external" },
	]);
	sqlite.close();
});
