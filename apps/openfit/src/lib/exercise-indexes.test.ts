import { getTableConfig, type SQLiteTable } from "drizzle-orm/sqlite-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { schema } from "@/db/schema";
import { createTestDatabase, type TestDatabase } from "@/test/test-db";

function explainQueryPlan(
	database: TestDatabase,
	sql: string,
	...params: Array<string | number | null>
): string[] {
	const rows = database.sqlite
		.prepare(`EXPLAIN QUERY PLAN ${sql}`)
		.all(...params) as Array<{ detail: string }>;
	return rows.map((row) => row.detail);
}

function getDeclaredSingleColumnIndexes(table: SQLiteTable): string[] {
	return getTableConfig(table)
		.indexes.filter(
			(idx) => !idx.config.unique && idx.config.columns.length === 1,
		)
		.flatMap((idx) =>
			idx.config.columns.map((col) => ("name" in col ? col.name : "")),
		)
		.sort();
}

describe("exercise schema indexes", () => {
	let database: TestDatabase;

	beforeAll(async () => {
		database = await createTestDatabase();
	});

	afterAll(() => {
		database.close();
	});

	it("indexes exercises.created_by_user_id and exercises.name in schema and SQLite query plans", () => {
		expect(getDeclaredSingleColumnIndexes(schema.exercises)).toEqual([
			"created_by_user_id",
			"name",
			"unassisted_version_id",
		]);

		const visibilityPlan = explainQueryPlan(
			database,
			"SELECT id FROM exercises WHERE created_by_user_id IS NULL OR created_by_user_id = ?",
			"user_1",
		);
		expect(visibilityPlan.join("\n")).toMatch(/USING (COVERING )?INDEX/);

		const nameOrderPlan = explainQueryPlan(
			database,
			"SELECT id, name FROM exercises ORDER BY name ASC LIMIT 20",
		);
		expect(nameOrderPlan.join("\n")).toMatch(/USING (COVERING )?INDEX/);
	});

	it("indexes exercise_id on exercise_images, exercise_primary_muscles, exercise_secondary_muscles, and exercise_instructions", () => {
		expect(getDeclaredSingleColumnIndexes(schema.exerciseImages)).toEqual([
			"exercise_id",
		]);
		expect(
			getDeclaredSingleColumnIndexes(schema.exercisePrimaryMuscles),
		).toEqual(["exercise_id"]);
		expect(
			getDeclaredSingleColumnIndexes(schema.exerciseSecondaryMuscles),
		).toEqual(["exercise_id"]);
		expect(getDeclaredSingleColumnIndexes(schema.exerciseInstructions)).toEqual(
			["exercise_id"],
		);

		const batchImagesPlan = explainQueryPlan(
			database,
			'SELECT exercise_id, MIN("order") FROM exercise_images WHERE exercise_id IN (?, ?) GROUP BY exercise_id',
			"ex_1",
			"ex_2",
		);
		expect(batchImagesPlan.join("\n")).toMatch(/USING (COVERING )?INDEX/);

		const primaryMusclesPlan = explainQueryPlan(
			database,
			"SELECT id, muscle_group_id FROM exercise_primary_muscles WHERE exercise_id = ?",
			"ex_1",
		);
		expect(primaryMusclesPlan.join("\n")).toMatch(/USING (COVERING )?INDEX/);

		const secondaryMusclesPlan = explainQueryPlan(
			database,
			"SELECT id, muscle_group_id FROM exercise_secondary_muscles WHERE exercise_id = ?",
			"ex_1",
		);
		expect(secondaryMusclesPlan.join("\n")).toMatch(/USING (COVERING )?INDEX/);

		const instructionsPlan = explainQueryPlan(
			database,
			'SELECT id, instruction FROM exercise_instructions WHERE exercise_id = ? ORDER BY "order" ASC',
			"ex_1",
		);
		expect(instructionsPlan.join("\n")).toMatch(/USING (COVERING )?INDEX/);
	});
});
