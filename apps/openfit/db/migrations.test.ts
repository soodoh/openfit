import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { getTableName, is } from "drizzle-orm";
import {
	type AnySQLiteColumn,
	getTableConfig,
	index,
	integer,
	primaryKey,
	SQLiteTable,
	sqliteTable,
	text,
	unique,
} from "drizzle-orm/sqlite-core";
import { describe, expect, it } from "vitest";
import { createTestDatabase } from "@/test/test-db";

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

type ColumnRow = { name: string; type: string; notnull: number };

type ForeignKeyRow = {
	id: number;
	from: string;
	table: string;
	to: string;
	on_delete: string;
	on_update: string;
};

/** A column, foreign key, index or table: its name and its details. */
type Part = [name: string, details: string];

/** What a table should look like, or does. */
type TableParts = Map<string, string>;

/** Keeps every part of a name, so a second foreign key on a column shows. */
function tableParts(parts: Part[]): TableParts {
	return new Map(
		[...Map.groupBy(parts, ([name]) => name)].map(([name, same]) => [
			name,
			same
				.map(([, details]) => details)
				.sort()
				.join(" and "),
		]),
	);
}

/** For parts that have no details to compare. */
function presentParts(names: string[]): Part[] {
	return names.map((name) => [name, "present"]);
}

function columnPart(name: string, type: string, notNull: boolean): Part {
	return [
		`column ${name}`,
		`${type.toLowerCase()}${notNull ? " not null" : ""}`,
	];
}

function foreignKeyPart(
	columns: string[],
	target: string,
	targetColumns: string[],
	onDelete = "no action",
	onUpdate = "no action",
): Part {
	return [
		`foreign key (${columns.join(", ")})`,
		`references ${target}(${targetColumns.join(", ")}) on delete ${onDelete.toLowerCase()} on update ${onUpdate.toLowerCase()}`,
	];
}

function schemaParts(table: SQLiteTable): TableParts {
	const { columns, foreignKeys, indexes, uniqueConstraints } =
		getTableConfig(table);
	// `.unique()` on a column and `unique()` on a table become indexes too.
	const indexNames = [
		...indexes.map((each) => each.config.name),
		...columns.map((each) => (each.isUnique ? each.uniqueName : undefined)),
		...uniqueConstraints.map((each) => each.getName()),
	].filter((name) => name !== undefined);
	return tableParts([
		...columns.map((each) =>
			columnPart(each.name, each.getSQLType(), each.notNull),
		),
		...foreignKeys.map((key) => {
			const { columns, foreignTable, foreignColumns } = key.reference();
			return foreignKeyPart(
				columns.map((each) => each.name),
				getTableName(foreignTable),
				foreignColumns.map((each) => each.name),
				key.onDelete,
				key.onUpdate,
			);
		}),
		...presentParts(indexNames.map((name) => `index ${name}`)),
	]);
}

function databaseParts(sqlite: DatabaseSync, table: string): TableParts {
	const columns = sqlite
		.prepare("select * from pragma_table_info(?)")
		.all(table) as ColumnRow[];
	const keys = sqlite
		.prepare("select * from pragma_foreign_key_list(?) order by id, seq")
		.all(table) as ForeignKeyRow[];
	// A primary key's own index has no name in the schema.
	const indexes = sqlite
		.prepare("select name from pragma_index_list(?) where origin != 'pk'")
		.all(table) as { name: string }[];
	return tableParts([
		...columns.map((row) => columnPart(row.name, row.type, row.notnull === 1)),
		...[...Map.groupBy(keys, (row) => row.id).values()].map((key) =>
			foreignKeyPart(
				key.map((row) => row.from),
				key[0].table,
				key.map((row) => row.to),
				key[0].on_delete,
				key[0].on_update,
			),
		),
		...presentParts(indexes.map((row) => `index ${row.name}`)),
	]);
}

function differences(
	owner: string,
	expected: TableParts,
	actual: TableParts,
): string[] {
	return [...new Set([...expected.keys(), ...actual.keys()])]
		.filter((part) => expected.get(part) !== actual.get(part))
		.map(
			(part) =>
				`${owner} ${part}: expected ${expected.get(part) ?? "none"}, got ${actual.get(part) ?? "none"}`,
		);
}

/**
 * How the database differs from the Drizzle tables in table names, column names,
 * types and NOT NULL, foreign keys and index names. Nothing else is compared.
 */
function schemaDrift(sqlite: DatabaseSync, tables: SQLiteTable[]): string[] {
	const expected = new Map(tables.map((each) => [getTableName(each), each]));
	const actual = sqlite
		.prepare(
			"select name from sqlite_master where type = 'table' and name not like 'sqlite_%'",
		)
		.all()
		.map((row) => String(row.name));
	return [
		...differences(
			"table",
			tableParts(presentParts([...expected.keys()])),
			tableParts(presentParts(actual)),
		),
		...[...expected]
			.filter(([name]) => actual.includes(name))
			.flatMap(([name, table]) =>
				differences(name, schemaParts(table), databaseParts(sqlite, name)),
			),
	];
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

	it("build the tables of the Drizzle schema", async () => {
		// The files drizzle-kit reads, so a table counts even if nothing exports it.
		const modules = import.meta.glob<Record<string, unknown>>("./schema/*.ts", {
			eager: true,
		});
		const tables = Object.values(modules)
			.flatMap((module) => Object.values(module))
			.filter((value) => is(value, SQLiteTable));
		const database = await createTestDatabase();

		expect(schemaDrift(database.sqlite, tables)).toEqual([]);
		database.close();
	});
});

describe("schemaDrift", () => {
	it("reports a migration that lacks its ON DELETE clause", () => {
		const lifts = sqliteTable("lifts", {
			id: text("id").primaryKey(),
			easierId: text("easier_id").references((): AnySQLiteColumn => lifts.id, {
				onDelete: "set null",
			}),
		});
		const sqlite = new DatabaseSync(":memory:");
		sqlite.exec(`
			CREATE TABLE lifts (id text PRIMARY KEY NOT NULL);
			ALTER TABLE lifts ADD easier_id text REFERENCES lifts(id);
		`);

		expect(schemaDrift(sqlite, [lifts])).toEqual([
			"lifts foreign key (easier_id): expected references lifts(id) on delete set null on update no action, got references lifts(id) on delete no action on update no action",
		]);
	});

	it("reports a second foreign key on the same column", () => {
		const gyms = sqliteTable("gyms", { id: text("id").primaryKey() });
		const lifts = sqliteTable("lifts", {
			gymId: text("gym_id").references(() => gyms.id, { onDelete: "cascade" }),
		});
		const sqlite = new DatabaseSync(":memory:");
		sqlite.exec(`
			CREATE TABLE gyms (id text PRIMARY KEY NOT NULL);
			CREATE TABLE lifts (
				gym_id text REFERENCES gyms(id),
				FOREIGN KEY (gym_id) REFERENCES gyms(id) ON DELETE cascade
			);
		`);

		expect(schemaDrift(sqlite, [gyms, lifts])).toEqual([
			"lifts foreign key (gym_id): expected references gyms(id) on delete cascade on update no action, got references gyms(id) on delete cascade on update no action and references gyms(id) on delete no action on update no action",
		]);
	});

	it("reports columns whose name, type or NOT NULL differ", () => {
		const lifts = sqliteTable("lifts", {
			name: text("name").notNull(),
			reps: integer("reps"),
			notes: text("notes"),
		});
		const sqlite = new DatabaseSync(":memory:");
		sqlite.exec("CREATE TABLE lifts (name text, reps real, comment text)");

		expect(schemaDrift(sqlite, [lifts])).toEqual([
			"lifts column name: expected text not null, got text",
			"lifts column reps: expected integer, got real",
			"lifts column notes: expected text, got none",
			"lifts column comment: expected none, got text",
		]);
	});

	it("reports indexes by name, those of unique constraints included", () => {
		const lifts = sqliteTable(
			"lifts",
			{
				gym: text("gym").notNull(),
				name: text("name").notNull().unique(),
				slug: text("slug"),
			},
			(table) => [
				primaryKey({ columns: [table.gym, table.name] }),
				unique("lifts_slug_key").on(table.slug),
				index("lifts_gym_idx").on(table.gym),
			],
		);
		const sqlite = new DatabaseSync(":memory:");
		sqlite.exec(`
			CREATE TABLE lifts (gym text NOT NULL, name text NOT NULL, slug text, PRIMARY KEY (gym, name));
			CREATE INDEX lifts_name_idx ON lifts (name);
		`);

		expect(schemaDrift(sqlite, [lifts])).toEqual([
			"lifts index lifts_gym_idx: expected present, got none",
			"lifts index lifts_name_unique: expected present, got none",
			"lifts index lifts_slug_key: expected present, got none",
			"lifts index lifts_name_idx: expected none, got present",
		]);
	});

	it("reports a table that only one side has", () => {
		const lifts = sqliteTable("lifts", { name: text("name") });
		const sqlite = new DatabaseSync(":memory:");
		sqlite.exec("CREATE TABLE gyms (name text)");

		expect(schemaDrift(sqlite, [lifts])).toEqual([
			"table lifts: expected present, got none",
			"table gyms: expected none, got present",
		]);
	});
});
