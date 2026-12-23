/**
 * Runs Biome with the repository's own configuration over sample source, so a
 * Biome upgrade or a config change can't silently turn the transaction rules off.
 */
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const repositoryRoot = resolve(import.meta.dirname, "../../..");
const biome = createRequire(import.meta.url).resolve(
	"@biomejs/biome/bin/biome",
);

let sandbox: string;

beforeAll(() => {
	sandbox = mkdtempSync(join(tmpdir(), "transaction-lint-"));
	for (const path of ["biome.json", "scripts/biome"]) {
		cpSync(join(repositoryRoot, path), join(sandbox, path), {
			recursive: true,
		});
	}
});
afterAll(() => rmSync(sandbox, { recursive: true, force: true }));

/** The first line of each statement or call that a plugin reports. */
function reported(...lines: string[]): string[] {
	writeFileSync(join(sandbox, "sample.ts"), lines.join("\n"));
	const { stdout } = spawnSync(
		process.execPath,
		[biome, "lint", "--vcs-enabled=false", "--reporter=json", "sample.ts"],
		{ cwd: sandbox, encoding: "utf8" },
	);
	const { diagnostics } = JSON.parse(stdout) as {
		diagnostics: { category: string; location: { start: { line: number } } }[];
	};
	return diagnostics
		.filter(({ category }) => category === "plugin")
		.map(({ location }) => lines[location.start.line - 1].trim());
}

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
