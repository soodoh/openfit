import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";

const MIGRATIONS = new URL("../../db/migrations/", import.meta.url);
const SESSION_BODY_WEIGHT = "0011_session_body_weight.sql";

it("migrates existing sessions with no body weight, even when the profile has one", () => {
	const sqlite = new DatabaseSync(":memory:");
	const apply = (name: string) =>
		sqlite.exec(readFileSync(new URL(name, MIGRATIONS), "utf8"));
	for (const name of readdirSync(MIGRATIONS)
		.filter((name) => name.endsWith(".sql") && name < SESSION_BODY_WEIGHT)
		.sort()) {
		apply(name);
	}
	sqlite.exec(`
		INSERT INTO users (id, name, email, created_at, updated_at)
			VALUES ('user_1', 'User', 'user@example.com', 1, 1);
		INSERT INTO user_profiles
			(id, user_id, body_weight, body_weight_unit, created_at, updated_at)
			VALUES ('profile_1', 'user_1', 80, 'kg', 1, 1);
		INSERT INTO workout_sessions
			(id, user_id, name, start_time, end_time, created_at, updated_at)
			VALUES
				('finished', 'user_1', 'Finished', 1, 2, 1, 1),
				('active', 'user_1', 'Active', 3, NULL, 3, 3);
	`);

	apply(SESSION_BODY_WEIGHT);

	expect(
		sqlite
			.prepare(
				"SELECT id, body_weight, body_weight_unit FROM workout_sessions ORDER BY id",
			)
			.all(),
	).toEqual([
		{ id: "active", body_weight: null, body_weight_unit: null },
		{ id: "finished", body_weight: null, body_weight_unit: null },
	]);
	sqlite.close();
});
