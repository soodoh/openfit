// Compares the Exercise catalog files with what the maintainer approved: the
// metadata tables posted on the issue tracker and the research manifest. See
// "Metadata batches" in docs/catalog-authoring.md.
//
//   bun scripts/check-catalog-approval.ts --manifest <manifest.json> \
//     [--exercises db/catalog/exercises] <approval.md>...
//
// It reports every exercise file, so pass the approval of every batch, oldest
// first: a later row for an exercise replaces an earlier one. Exits 1 on a
// difference or an unreadable table row, and 2 when it can't run.
//
// It imports only Node's own modules, so that a reviewer can run a copy of the
// base branch's version against another branch's JSON files, without installing
// anything.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual, parseArgs } from "node:util";

const USAGE =
	"Usage: bun scripts/check-catalog-approval.ts --manifest <manifest.json> [--exercises <directory>] <approval.md>...";

const COLUMNS = [
	"Exercise",
	"Level",
	"Primary",
	"Secondary",
	"Force",
	"Mechanic",
];
/** A table cell for a value that is empty. */
const EMPTY = "–";
const LEVELS = ["beginner", "intermediate", "expert"];
const FORCES = ["push", "pull", "static"];
const MECHANICS = ["compound", "isolation"];
const MUSCLE = /^[a-z]+(?:-[a-z]+)*$/;

const APPROVED_FIELDS = [
	"level",
	"primaryMuscles",
	"secondaryMuscles",
	"force",
	"mechanic",
] as const;
const MANIFEST_FIELDS = [
	"catalogKey",
	"name",
	"category",
	"equipment",
	"aliases",
	"loadType",
	"trainingTypeOf",
	"watch",
] as const;

/**
 * The full bodyweight candidates that stay `external`, as
 * docs/catalog-authoring.md lists them under "Values from the manifest".
 */
const KEPT_EXTERNAL = new Set([
	"handstand-push-up",
	"kipping-handstand-push-up",
	"deficit-handstand-push-up",
	"rope-climb",
	"legless-rope-climb",
	"scapular-pull-up",
	"front-lever-row",
	"burpee-pull-up",
]);

/**
 * Manifest aliases that the maintainer dropped, by key, because they name
 * another version than the instructions describe:
 * https://github.com/soodoh/openfit/issues/550
 */
const DROPPED_ALIASES = new Map([
	["barbell-pin-squat", "Anderson Squat"],
	["kettlebell-swing", "American Kettlebell Swing"],
]);

type ApprovalRow = {
	exercise: string;
	level: string;
	primaryMuscles: string[];
	secondaryMuscles: string[];
	force: string | null;
	mechanic: string | null;
};

type ManifestEntry = Record<(typeof MANIFEST_FIELDS)[number], unknown> & {
	catalogKey: string;
	name: string;
	aliases: { alias: string }[];
	bodyweightCandidate: "full" | "partial" | null;
};

type ExerciseFile = Record<string, unknown>;

function cells(line: string): string[] {
	return line
		.trim()
		.replace(/^\||\|$/g, "")
		.split("|")
		.map((cell) => cell.trim());
}

function muscles(cell: string): string[] | undefined {
	if (cell === EMPTY) {
		return [];
	}
	const keys = cell.split(",").map((key) => key.trim());
	return keys.every((key) => MUSCLE.test(key)) ? keys : undefined;
}

/** `null` for an empty cell, and `undefined` for one that can't be read. */
function choice(cell: string, values: string[]): string | null | undefined {
	if (cell === EMPTY) {
		return null;
	}
	return values.includes(cell) ? cell : undefined;
}

function readRow(line: string): ApprovalRow | undefined {
	const values = cells(line);
	if (values.length !== COLUMNS.length) {
		return undefined;
	}
	const [exercise, level, primary, secondary, force, mechanic] = values;
	const row = {
		exercise,
		level,
		primaryMuscles: muscles(primary),
		secondaryMuscles: muscles(secondary),
		force: choice(force, FORCES),
		mechanic: choice(mechanic, MECHANICS),
	};
	return exercise &&
		LEVELS.includes(level) &&
		Object.values(row).every((value) => value !== undefined)
		? (row as ApprovalRow)
		: undefined;
}

/** Whether a table that isn't headed as an approval table was meant as one. */
function resemblesApproval(header: string[]): boolean {
	const names = COLUMNS.slice(1).map((column) => column.toLowerCase());
	return (
		header.filter((cell) =>
			names.some((name) => cell.toLowerCase().includes(name)),
		).length > 1
	);
}

/**
 * The rows of every approval table in a Markdown file. A table ends at a blank
 * line. Tables about something else are passed over, but a line that looks like
 * part of an approval table and can't be read is an error, so that no
 * correction is left out unnoticed.
 */
function readApproval(path: string): {
	rows: ApprovalRow[];
	errors: string[];
} {
	const lines = readFileSync(path, "utf8").split(/\r?\n/);
	const rows: ApprovalRow[] = [];
	const errors: string[] = [];
	const fail = (index: number, problem = "unreadable table row") =>
		errors.push(`${path}:${index + 1}: ${problem}: ${lines[index].trim()}`);

	for (let start = 0; start < lines.length; start++) {
		if (!lines[start].trim().startsWith("|")) {
			// A row written without its outer pipes, or quoted.
			if (lines[start].split("|").length >= COLUMNS.length) {
				fail(start);
			}
			continue;
		}
		let end = start;
		while (end < lines.length && lines[end].trim() !== "") {
			end++;
		}
		const header = cells(lines[start]);
		const hasDelimiter =
			end - start > 1 &&
			cells(lines[start + 1]).every((cell) => /^:?-+:?$/.test(cell));

		if (hasDelimiter && isDeepStrictEqual(header, COLUMNS)) {
			const exercises = new Set<string>();
			if (end - start === 2) {
				fail(start, "approval table with no rows");
			}
			for (let index = start + 2; index < end; index++) {
				const row = readRow(lines[index]);
				if (!row) {
					fail(index);
				} else if (exercises.has(row.exercise)) {
					fail(index, `second row for ${row.exercise}`);
				} else {
					exercises.add(row.exercise);
					rows.push(row);
				}
			}
		} else if (!hasDelimiter || resemblesApproval(header)) {
			fail(start);
		}
		start = end;
	}

	if (rows.length === 0 && errors.length === 0) {
		errors.push(`${path}: no approval table rows`);
	}
	return { rows, errors };
}

function readJson<T>(path: string): T {
	try {
		return JSON.parse(readFileSync(path, "utf8")) as T;
	} catch (error) {
		throw new Error(`${path}: ${(error as Error).message}`);
	}
}

function compare(
	rows: ApprovalRow[],
	manifest: ManifestEntry[],
	files: Map<string, ExerciseFile>,
): string[] {
	const differences: string[] = [];
	const differ = (
		exercise: string,
		field: string,
		approved: unknown,
		actual: unknown,
	) => {
		if (!isDeepStrictEqual(approved, actual)) {
			differences.push(
				`${exercise}: ${field}: approved ${JSON.stringify(approved)}, actual ${JSON.stringify(actual)}`,
			);
		}
	};
	const byName = new Map(manifest.map((entry) => [entry.name, entry]));
	const byKey = new Map(manifest.map((entry) => [entry.catalogKey, entry]));

	const approved = new Set<string>();
	const latest = new Map(rows.map((row) => [row.exercise, row]));
	for (const row of latest.values()) {
		const key = byName.get(row.exercise)?.catalogKey;
		if (key === undefined) {
			differences.push(`${row.exercise}: approved, but not in the manifest`);
			continue;
		}
		approved.add(key);
		const file = files.get(key);
		if (!file) {
			differences.push(
				`${row.exercise}: approved, but there is no file ${key}.json`,
			);
			continue;
		}
		for (const field of APPROVED_FIELDS) {
			differ(row.exercise, field, row[field], file[field]);
		}
	}

	for (const [key, file] of files) {
		const entry = byKey.get(key);
		const exercise = entry?.name ?? String(file.name);
		if (!approved.has(key)) {
			differences.push(`${exercise}: ${key}.json has no approval row`);
		}
		if (!entry) {
			differences.push(`${exercise}: ${key}.json is not in the manifest`);
			continue;
		}
		const expected = {
			...entry,
			aliases: entry.aliases.filter(
				({ alias }) => alias !== DROPPED_ALIASES.get(key),
			),
			loadType:
				entry.bodyweightCandidate === "full" && !KEPT_EXTERNAL.has(key)
					? "bodyweight"
					: entry.loadType,
		};
		for (const field of MANIFEST_FIELDS) {
			differ(exercise, field, expected[field], file[field]);
		}
	}
	return differences;
}

/** Returns the exit status. */
function main(): number {
	const { values, positionals } = parseArgs({
		options: {
			manifest: { type: "string" },
			exercises: { type: "string", default: "db/catalog/exercises" },
		},
		allowPositionals: true,
	});
	if (!values.manifest || positionals.length === 0) {
		console.error(USAGE);
		return 2;
	}

	const approvals = positionals.map(readApproval);
	const errors = approvals.flatMap((approval) => approval.errors);
	if (errors.length > 0) {
		console.error(errors.join("\n"));
		return 1;
	}
	const rows = approvals.flatMap((approval) => approval.rows);
	const files = new Map(
		readdirSync(values.exercises)
			.filter((name) => name.endsWith(".json"))
			.sort()
			.map((name) => [
				name.slice(0, -".json".length),
				readJson<ExerciseFile>(join(values.exercises, name)),
			]),
	);

	const differences = compare(
		rows,
		readJson<ManifestEntry[]>(values.manifest),
		files,
	);
	if (differences.length > 0) {
		console.error(differences.join("\n"));
		console.error(`Differences: ${differences.length}`);
		return 1;
	}
	console.log(
		`${files.size} exercise files match the approval tables (${rows.length} rows) and the manifest.`,
	);
	return 0;
}

try {
	process.exitCode = main();
} catch (error) {
	console.error(error instanceof Error ? error.message : error);
	process.exitCode = 2;
}
