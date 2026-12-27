import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";

const MIGRATIONS = new URL("../../db/migrations/", import.meta.url);
const PROFILE_BODY_WEIGHT = "0010_profile_body_weight.sql";

it("migrates existing profiles with no body weight", () => {
	const sqlite = new DatabaseSync(":memory:");
	const apply = (name: string) =>
		sqlite.exec(readFileSync(new URL(name, MIGRATIONS), "utf8"));
	for (const name of readdirSync(MIGRATIONS)
		.filter((name) => name.endsWith(".sql") && name < PROFILE_BODY_WEIGHT)
		.sort()) {
		apply(name);
	}
	sqlite.exec(`
		INSERT INTO users (id, name, email, created_at, updated_at)
			VALUES ('user_1', 'User', 'user@example.com', 1, 1);
		INSERT INTO user_profiles (id, user_id, created_at, updated_at)
			VALUES ('profile_1', 'user_1', 1, 1);
	`);

	apply(PROFILE_BODY_WEIGHT);

	expect(
		sqlite
			.prepare("SELECT id, body_weight, body_weight_unit FROM user_profiles")
			.all(),
	).toEqual([{ id: "profile_1", body_weight: null, body_weight_unit: null }]);
	sqlite.close();
});
