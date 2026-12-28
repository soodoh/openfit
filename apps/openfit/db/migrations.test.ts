import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

type JournalEntry = { tag: string; when: number };

// Drizzle applies a migration only when its `when` is later than that of the
// newest one an instance has applied, and silently skips it otherwise.
function migrationProblems(entries: JournalEntry[], files: string[]): string[] {
	const problems: string[] = [];
	let newest: JournalEntry | undefined;
	for (const entry of entries) {
		if (newest && entry.when <= newest.when) {
			problems.push(`${entry.tag} is not dated after ${newest.tag}`);
		} else {
			newest = entry;
		}
	}
	const tags = new Set(entries.map((entry) => entry.tag));
	for (const file of files) {
		if (!tags.has(path.basename(file, ".sql"))) {
			problems.push(`${file} has no journal entry`);
		}
	}
	for (const tag of tags) {
		if (!files.includes(`${tag}.sql`)) {
			problems.push(`${tag} has no migration file`);
		}
	}
	return problems;
}

describe("migrationProblems", () => {
	it("names both migrations when one is dated before the one ahead of it", () => {
		expect(
			migrationProblems(
				[
					{ tag: "0000_first", when: 2000 },
					{ tag: "0001_second", when: 1000 },
				],
				["0000_first.sql", "0001_second.sql"],
			),
		).toEqual(["0001_second is not dated after 0000_first"]);
	});

	it("reports two migrations with the same date", () => {
		expect(
			migrationProblems(
				[
					{ tag: "0000_first", when: 1000 },
					{ tag: "0001_second", when: 1000 },
				],
				["0000_first.sql", "0001_second.sql"],
			),
		).toEqual(["0001_second is not dated after 0000_first"]);
	});

	it("compares each migration with all before it, not only the previous one", () => {
		expect(
			migrationProblems(
				[
					{ tag: "0000_first", when: 3000 },
					{ tag: "0001_second", when: 1000 },
					{ tag: "0002_third", when: 2000 },
				],
				["0000_first.sql", "0001_second.sql", "0002_third.sql"],
			),
		).toEqual([
			"0001_second is not dated after 0000_first",
			"0002_third is not dated after 0000_first",
		]);
	});

	it("reports a migration file that has no journal entry", () => {
		expect(
			migrationProblems(
				[{ tag: "0000_first", when: 1000 }],
				["0000_first.sql", "0001_second.sql"],
			),
		).toEqual(["0001_second.sql has no journal entry"]);
	});

	it("reports a journal entry that has no migration file", () => {
		expect(
			migrationProblems(
				[
					{ tag: "0000_first", when: 1000 },
					{ tag: "0001_second", when: 2000 },
				],
				["0000_first.sql"],
			),
		).toEqual(["0001_second has no migration file"]);
	});
});

describe("database migrations", () => {
	it("are all journalled and dated in order", () => {
		const folder = fileURLToPath(new URL("./migrations", import.meta.url));
		const journal: { entries: JournalEntry[] } = JSON.parse(
			readFileSync(path.join(folder, "meta", "_journal.json"), "utf8"),
		);
		const files = readdirSync(folder).filter((file) => file.endsWith(".sql"));

		expect(migrationProblems(journal.entries, files)).toEqual([]);
	});
});
