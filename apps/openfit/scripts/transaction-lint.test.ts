import { describe, expect, it } from "vitest";
import { createLintSandbox } from "./lint-sandbox";

const reported = createLintSandbox("sample.ts");

describe("transaction lint rules", () => {
	it("reports a direct db.transaction call", () => {
		expect(
			reported(
				"await db.transaction(async () => {});",
				"const saved = db.transaction<number>(() => 1);",
				"runTransaction(() => 1);",
			),
		).toEqual([
			"await db.transaction(async () => {});",
			"const saved = db.transaction<number>(() => 1);",
		]);
	});

	it("reports a transaction query that never runs", () => {
		const unterminated = [
			"tx.insert(table).values(row);",
			"await tx.update(table).set(row);",
			"tx.delete(table).where(filter);",
			"tx.select().from(table);",
			"tx.selectDistinct().from(table);",
			"tx.query.exercises.findMany();",
			"tx.with(recent).delete(table);",
			"void tx.delete(table);",
		];

		expect(reported(...unterminated)).toEqual(unterminated);
	});

	it("reports an unrun query split over several lines", () => {
		expect(
			reported(
				"tx",
				"	.insert(table)",
				"	.values(row)",
				"	.onConflictDoNothing();",
			),
		).toEqual(["tx"]);
	});

	it("reports an unrun query with comments before its first method", () => {
		expect(
			reported("tx // why", "	.delete(table);", "tx /* why */.delete(table);"),
		).toEqual(["tx // why", "tx /* why */.delete(table);"]);
	});

	it("accepts a query that ends by running", () => {
		expect(
			reported(
				"tx.insert(table).values(row).run();",
				"tx.update(table).set(row).returning().get();",
				"tx.select().from(table).all();",
				"tx.select().from(table).values();",
				"tx.query.exercises.findMany().sync();",
				"tx",
				"	.delete(table)",
				"	.run();",
				"tx.run(statement);",
			),
		).toEqual([]);
	});
});
